import express, { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { getApps, getApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { z } from 'zod';

dotenv.config();

const PORT = 3000;
const EPHEMERAL_SIGNING_SECRET = crypto.randomBytes(32).toString('hex');
const SIGNING_SECRET = process.env.PAYMENT_SIGNING_SECRET || EPHEMERAL_SIGNING_SECRET;

// Load Firebase projectId safely for verifyIdToken (requires no IAM)
let firebaseProjectId = '';
try {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    if (raw.projectId && raw.projectId !== 'remixed-project-id') {
      firebaseProjectId = raw.projectId;
    }
  }
} catch (err) {
  console.warn('Could not read firebase-applet-config.json:', err);
}

const adminApp = firebaseProjectId
  ? getApps().length
    ? getApp()
    : initializeApp({ projectId: firebaseProjectId })
  : null;

const processedWebhookRefs = new Set<string>();
const verifiedPaymentsStore = new Map<
  string,
  {
    reference: string;
    orderId: string;
    customerId: string;
    amountKobo: number;
    currency: string;
    provider: 'paystack' | 'flutterwave';
    status: 'initialized' | 'verified' | 'failed';
    verifiedAt?: string;
  }
>();

interface AuthedRequest extends Request {
  uid?: string;
  email?: string;
  emailVerified?: boolean;
}

async function requireFirebaseAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Authorization Bearer token.' });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token || !adminApp) {
    res.status(401).json({ error: 'Authentication service unavailable.' });
    return;
  }

  try {
    const decoded = await getAuth(adminApp).verifyIdToken(token);
    req.uid = decoded.uid;
    req.email = decoded.email;
    req.emailVerified = Boolean(decoded.email_verified);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired Firebase ID token.' });
  }
}

function signPaymentPayload(data: {
  reference: string;
  orderId: string;
  customerId: string;
  amountKobo: number;
  currency: string;
}): string {
  const msg = `${data.reference}:${data.orderId}:${data.customerId}:${data.amountKobo}:${data.currency}`;
  return crypto.createHmac('sha256', SIGNING_SECRET).update(msg).digest('hex');
}

const InitializePaymentSchema = z.object({
  orderId: z.string().min(1).max(128),
  email: z.string().email().max(200),
  amountKobo: z.number().int().positive(),
  currency: z.string().min(3).max(8).default('NGN'),
  provider: z.enum(['paystack', 'flutterwave']),
  callbackUrl: z.string().url().optional()
});

const VerifyPaymentSchema = z.object({
  reference: z.string().min(4).max(128),
  orderId: z.string().min(1).max(128),
  provider: z.enum(['paystack', 'flutterwave']),
  expectedAmountKobo: z.number().int().positive(),
  expectedCurrency: z.string().min(3).max(8).default('NGN'),
  sandboxConfirm: z.boolean().optional(),
  gatewaySignature: z.string().max(200).optional()
});

const ShippingRateSchema = z.object({
  countryCode: z.string().min(2).max(4).default('NG'),
  state: z.string().min(1).max(80).default('Lagos'),
  sellerCount: z.number().int().min(1).max(50).default(1),
  subtotalKobo: z.number().int().min(0)
});

async function startServer() {
  const app = express();

  // Raw body capture for Paystack / Flutterwave webhook signature checks
  app.use(
    '/api/webhooks',
    express.json({
      verify: (req: express.Request & { rawBody?: Buffer }, _res, buf) => {
        req.rawBody = buf;
      }
    })
  );

  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // Public gateway configuration status (no secrets exposed)
  app.get('/api/payments/config', (_req, res) => {
    const paystackConfigured = Boolean(process.env.PAYSTACK_SECRET_KEY);
    const flutterwaveConfigured = Boolean(process.env.FLUTTERWAVE_SECRET_KEY);
    res.json({
      paystackConfigured,
      flutterwaveConfigured,
      paystackPublicKey: process.env.PAYSTACK_PUBLIC_KEY || null,
      flutterwavePublicKey: process.env.FLUTTERWAVE_PUBLIC_KEY || null,
      mode: paystackConfigured || flutterwaveConfigured ? 'live_or_configured' : 'test_sandbox'
    });
  });

  // Replaceable Shipping Adapter Endpoint
  app.post('/api/shipping/rates', (req, res) => {
    const parsed = ShippingRateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid shipping rate request.', details: parsed.error.flatten() });
      return;
    }

    const { countryCode, state, sellerCount, subtotalKobo } = parsed.data;
    const normalizedState = state.trim().toLowerCase();

    let basePerVendorKobo = 250000; // NGN 2,500 standard per vendor
    let etaDays = '3-5 business days';

    if (countryCode === 'NG') {
      if (normalizedState === 'lagos' || normalizedState === 'ogun') {
        basePerVendorKobo = 200000; // NGN 2,000
        etaDays = '1-3 business days';
      } else if (normalizedState.includes('abuja') || normalizedState === 'fct' || normalizedState === 'rivers' || normalizedState === 'oyo') {
        basePerVendorKobo = 320000; // NGN 3,200
        etaDays = '2-4 business days';
      } else {
        basePerVendorKobo = 420000; // NGN 4,200
        etaDays = '4-7 business days';
      }
    } else {
      basePerVendorKobo = 1850000; // International express base
      etaDays = '5-10 business days';
    }

    const standardFeeKobo =
      subtotalKobo >= 25000000 && countryCode === 'NG' ? 0 : basePerVendorKobo * sellerCount;
    const expressFeeKobo = Math.round(basePerVendorKobo * 1.75) * sellerCount;

    res.json({
      adapter: 'meridian-manual-logistics-v1',
      currency: 'NGN',
      options: [
        {
          id: 'standard',
          label: 'Standard Marketplace Dispatch',
          eta: etaDays,
          feeKobo: standardFeeKobo
        },
        {
          id: 'express',
          label: 'Priority Express Courier',
          eta: countryCode === 'NG' ? '24-48 hours' : '3-5 business days',
          feeKobo: expressFeeKobo
        }
      ]
    });
  });

  // Payment Initialization (Authenticated)
  app.post('/api/payments/initialize', requireFirebaseAuth, async (req: AuthedRequest, res) => {
    const parsed = InitializePaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payment payload.', details: parsed.error.flatten() });
      return;
    }

    const { orderId, email, amountKobo, currency, provider, callbackUrl } = parsed.data;
    const customerId = req.uid!;
    const reference = `MRD-${provider.slice(0, 3).toUpperCase()}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const gatewaySignature = signPaymentPayload({
      reference,
      orderId,
      customerId,
      amountKobo,
      currency
    });

    if (provider === 'paystack' && process.env.PAYSTACK_SECRET_KEY) {
      try {
        const resp = await fetch('https://api.paystack.co/transaction/initialize', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            email,
            amount: amountKobo,
            currency,
            reference,
            callback_url: callbackUrl,
            metadata: { orderId, customerId }
          })
        });
        const json = (await resp.json()) as {
          status?: boolean;
          message?: string;
          data?: { authorization_url?: string; access_code?: string; reference?: string };
        };
        if (!resp.ok || !json.status || !json.data?.authorization_url) {
          res.status(502).json({ error: json.message || 'Paystack initialization failed.' });
          return;
        }
        verifiedPaymentsStore.set(reference, {
          reference,
          orderId,
          customerId,
          amountKobo,
          currency,
          provider,
          status: 'initialized'
        });
        res.json({
          mode: 'paystack_live',
          reference,
          authorizationUrl: json.data.authorization_url,
          accessCode: json.data.access_code,
          gatewaySignature
        });
        return;
      } catch (err) {
        res.status(502).json({ error: err instanceof Error ? err.message : 'Paystack request error.' });
        return;
      }
    }

    if (provider === 'flutterwave' && process.env.FLUTTERWAVE_SECRET_KEY) {
      try {
        const resp = await fetch('https://api.flutterwave.com/v3/payments', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${process.env.FLUTTERWAVE_SECRET_KEY}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            tx_ref: reference,
            amount: amountKobo / 100,
            currency,
            redirect_url: callbackUrl || `${req.protocol}://${req.get('host')}/`,
            customer: { email },
            meta: { orderId, customerId }
          })
        });
        const json = (await resp.json()) as {
          status?: string;
          message?: string;
          data?: { link?: string };
        };
        if (!resp.ok || json.status !== 'success' || !json.data?.link) {
          res.status(502).json({ error: json.message || 'Flutterwave initialization failed.' });
          return;
        }
        verifiedPaymentsStore.set(reference, {
          reference,
          orderId,
          customerId,
          amountKobo,
          currency,
          provider,
          status: 'initialized'
        });
        res.json({
          mode: 'flutterwave_live',
          reference,
          authorizationUrl: json.data.link,
          gatewaySignature
        });
        return;
      } catch (err) {
        res.status(502).json({ error: err instanceof Error ? err.message : 'Flutterwave request error.' });
        return;
      }
    }

    // Test-mode sandbox fallback when merchant secret keys are not configured yet
    verifiedPaymentsStore.set(reference, {
      reference,
      orderId,
      customerId,
      amountKobo,
      currency,
      provider,
      status: 'initialized'
    });

    res.json({
      mode: 'test_sandbox',
      requiresGatewayKeys: false,
      reference,
      authorizationUrl: null,
      gatewaySignature,
      notice: `${provider.toUpperCase()} Test Sandbox Mode is active. Live merchant keys are optional until you are ready to process real card settlements.`
    });
  });

  // Payment Verification (Idempotent & Authenticated)
  app.post('/api/payments/verify', requireFirebaseAuth, async (req: AuthedRequest, res) => {
    const parsed = VerifyPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid verification payload.', details: parsed.error.flatten() });
      return;
    }

    const { reference, orderId, provider, expectedAmountKobo, expectedCurrency, sandboxConfirm, gatewaySignature } =
      parsed.data;
    const customerId = req.uid!;

    const existingRecord = verifiedPaymentsStore.get(reference);
    if (existingRecord && existingRecord.status === 'verified') {
      if (existingRecord.customerId !== customerId || existingRecord.orderId !== orderId) {
        res.status(403).json({ error: 'Reference ownership mismatch.' });
        return;
      }
      res.json({
        verified: true,
        idempotentReplay: true,
        reference,
        amountKobo: existingRecord.amountKobo,
        currency: existingRecord.currency,
        verifiedAt: existingRecord.verifiedAt
      });
      return;
    }

    if (provider === 'paystack' && process.env.PAYSTACK_SECRET_KEY) {
      try {
        const resp = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
          headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` }
        });
        const json = (await resp.json()) as {
          status?: boolean;
          data?: { status?: string; amount?: number; currency?: string };
        };
        if (
          !resp.ok ||
          !json.status ||
          json.data?.status !== 'success' ||
          json.data?.amount !== expectedAmountKobo ||
          json.data?.currency !== expectedCurrency
        ) {
          res.status(400).json({ error: 'Paystack payment verification failed or amount mismatch.' });
          return;
        }
      } catch (err) {
        res.status(502).json({ error: err instanceof Error ? err.message : 'Paystack verify failed.' });
        return;
      }
    } else if (provider === 'flutterwave' && process.env.FLUTTERWAVE_SECRET_KEY) {
      try {
        const resp = await fetch(
          `https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(reference)}`,
          { headers: { Authorization: `Bearer ${process.env.FLUTTERWAVE_SECRET_KEY}` } }
        );
        const json = (await resp.json()) as {
          status?: string;
          data?: { status?: string; amount?: number; currency?: string };
        };
        if (
          !resp.ok ||
          json.status !== 'success' ||
          json.data?.status !== 'successful' ||
          Math.round((json.data?.amount || 0) * 100) !== expectedAmountKobo ||
          json.data?.currency !== expectedCurrency
        ) {
          res.status(400).json({ error: 'Flutterwave payment verification failed or amount mismatch.' });
          return;
        }
      } catch (err) {
        res.status(502).json({ error: err instanceof Error ? err.message : 'Flutterwave verify failed.' });
        return;
      }
    } else {
      // Verify server-issued HMAC signature in Test Sandbox mode
      if (!sandboxConfirm || !gatewaySignature) {
        res.status(400).json({ error: 'Missing sandbox confirmation or server signature.' });
        return;
      }
      const expectedSig = signPaymentPayload({
        reference,
        orderId,
        customerId,
        amountKobo: expectedAmountKobo,
        currency: expectedCurrency
      });
      const sigBuf = Buffer.from(gatewaySignature, 'utf8');
      const expBuf = Buffer.from(expectedSig, 'utf8');
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        res.status(403).json({ error: 'Invalid payment verification signature.' });
        return;
      }
    }

    const verifiedAt = new Date().toISOString();
    verifiedPaymentsStore.set(reference, {
      reference,
      orderId,
      customerId,
      amountKobo: expectedAmountKobo,
      currency: expectedCurrency,
      provider,
      status: 'verified',
      verifiedAt
    });

    res.json({
      verified: true,
      idempotentReplay: false,
      reference,
      amountKobo: expectedAmountKobo,
      currency: expectedCurrency,
      verifiedAt
    });
  });

  // Paystack Webhook Handler with HMAC-SHA512 & Replay Protection
  app.post('/api/webhooks/paystack', (req: express.Request & { rawBody?: Buffer }, res) => {
    const secret = process.env.PAYSTACK_SECRET_KEY;
    if (!secret) {
      res.status(503).json({ error: 'PAYSTACK_SECRET_KEY not configured.' });
      return;
    }

    const signature = req.headers['x-paystack-signature'];
    if (typeof signature !== 'string' || !req.rawBody) {
      res.status(401).json({ error: 'Missing Paystack signature.' });
      return;
    }

    const hash = crypto.createHmac('sha512', secret).update(req.rawBody).digest('hex');
    const sigBuf = Buffer.from(signature, 'utf8');
    const hashBuf = Buffer.from(hash, 'utf8');
    if (sigBuf.length !== hashBuf.length || !crypto.timingSafeEqual(sigBuf, hashBuf)) {
      res.status(401).json({ error: 'Invalid Paystack webhook signature.' });
      return;
    }

    const event = req.body as { event?: string; data?: { reference?: string } };
    const ref = event?.data?.reference;
    if (ref && processedWebhookRefs.has(`paystack:${ref}`)) {
      res.json({ received: true, duplicate: true });
      return;
    }
    if (ref) {
      processedWebhookRefs.add(`paystack:${ref}`);
      const rec = verifiedPaymentsStore.get(ref);
      if (rec && event?.event === 'charge.success') {
        rec.status = 'verified';
        rec.verifiedAt = new Date().toISOString();
      }
    }
    res.json({ received: true });
  });

  // Flutterwave Webhook Handler with verif-hash & Replay Protection
  app.post('/api/webhooks/flutterwave', (req, res) => {
    const hashSecret = process.env.FLUTTERWAVE_WEBHOOK_HASH;
    if (!hashSecret) {
      res.status(503).json({ error: 'FLUTTERWAVE_WEBHOOK_HASH not configured.' });
      return;
    }
    const sig = req.headers['verif-hash'];
    if (typeof sig !== 'string') {
      res.status(401).json({ error: 'Missing Flutterwave verif-hash.' });
      return;
    }
    const sigBuf = Buffer.from(sig, 'utf8');
    const expBuf = Buffer.from(hashSecret, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      res.status(401).json({ error: 'Invalid Flutterwave webhook signature.' });
      return;
    }

    const body = req.body as { event?: string; data?: { tx_ref?: string; status?: string } };
    const ref = body?.data?.tx_ref;
    if (ref && processedWebhookRefs.has(`flw:${ref}`)) {
      res.json({ received: true, duplicate: true });
      return;
    }
    if (ref) {
      processedWebhookRefs.add(`flw:${ref}`);
      const rec = verifiedPaymentsStore.get(ref);
      if (rec && body?.data?.status === 'successful') {
        rec.status = 'verified';
        rec.verifiedAt = new Date().toISOString();
      }
    }
    res.json({ received: true });
  });

  // Mount Vite in dev or serve built assets in production
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Meridian Marketplace Server running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server boot error:', err);
  process.exit(1);
});
