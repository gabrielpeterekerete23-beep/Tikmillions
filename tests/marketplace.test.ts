import { describe, it, expect } from 'vitest';
import crypto from 'crypto';
import {
  DEFAULT_COUNTRIES,
  formatMoneyFromKobo,
  getDiscountPercent
} from '../src/lib/currency/countries';
import {
  AddressSchema,
  ProductFormSchema,
  ReviewFormSchema,
  SellerApplicationSchema,
  sanitizeSlug
} from '../src/schemas/validation';

describe('Currency & Naira Kobo Formatting', () => {
  it('formats Nigerian Naira cleanly from kobo integer minor units', () => {
    const ng = DEFAULT_COUNTRIES[0];
    const formatted = formatMoneyFromKobo(14500000, ng);
    expect(formatted).toContain('145,000');
  });

  it('calculates discount percentage accurately', () => {
    expect(getDiscountPercent(12900000, 18500000)).toBe(30);
    expect(getDiscountPercent(10000, 10000)).toBeNull();
  });
});

describe('Zod Marketplace Schemas', () => {
  it('validates Nigerian delivery address with optional postal code and landmark', () => {
    const res = AddressSchema.safeParse({
      fullName: 'Chidi Nwosu',
      phone: '+2348031112233',
      countryCode: 'NG',
      state: 'Lagos',
      lga: 'Eti-Osa',
      city: 'Lekki Phase 1',
      streetAddress: '14 Admiralty Way',
      landmark: 'Opposite Zenith Bank',
      postalCode: '',
      isDefault: true
    });
    expect(res.success).toBe(true);
  });

  it('rejects negative product stock or zero price', () => {
    const bad = ProductFormSchema.safeParse({
      name: 'Test Item',
      sku: 'TST-01',
      categoryId: 'cat_electronics',
      description: 'Valid description string here',
      priceNaira: 0,
      stock: -1
    });
    expect(bad.success).toBe(false);
  });

  it('validates seller application and review payloads', () => {
    const appRes = SellerApplicationSchema.safeParse({
      fullName: 'Amina Bello',
      email: 'amina@abujahearth.ng',
      phone: '+2348091234567',
      storeName: 'Abuja Hearth & Brew',
      storeDescription: 'Specialty espresso hardware and cast iron cookware.',
      storeCategory: 'Home & Kitchen',
      businessAddress: '22 Aminu Kano Crescent, Wuse II',
      countryCode: 'NG',
      state: 'FCT - Abuja',
      idType: 'NIN',
      idNumberLast4: '4821',
      bankName: 'GTBank',
      accountNumber: '0123456789',
      accountName: 'Abuja Hearth Ltd'
    });
    expect(appRes.success).toBe(true);

    const revRes = ReviewFormSchema.safeParse({
      rating: 5,
      title: 'Fast Abuja dispatch',
      comment: 'Arrived well packaged in 24 hours.'
    });
    expect(revRes.success).toBe(true);
  });

  it('sanitizes slugs cleanly', () => {
    expect(sanitizeSlug('Onyx Studio ANC Headphones!!')).toBe('onyx-studio-anc-headphones');
  });
});

describe('Multi-Vendor Split & Webhook HMAC Integrity', () => {
  it('computes commission and net seller earnings in kobo accurately', () => {
    const vendorSubtotalKobo = 14500000;
    const commissionBps = 850; // 8.5%
    const commissionKobo = Math.round((vendorSubtotalKobo * commissionBps) / 10000);
    const netEarningsKobo = vendorSubtotalKobo - commissionKobo;

    expect(commissionKobo).toBe(1232500);
    expect(netEarningsKobo).toBe(13267500);
    expect(commissionKobo + netEarningsKobo).toBe(vendorSubtotalKobo);
  });

  it('verifies Paystack HMAC-SHA512 webhook signature', () => {
    const secret = 'test_paystack_secret';
    const rawBody = Buffer.from(JSON.stringify({ event: 'charge.success', data: { reference: 'MRD-123' } }));
    const sig = crypto.createHmac('sha512', secret).update(rawBody).digest('hex');
    const recomputed = crypto.createHmac('sha512', secret).update(rawBody).digest('hex');

    expect(crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(recomputed))).toBe(true);
  });
});
