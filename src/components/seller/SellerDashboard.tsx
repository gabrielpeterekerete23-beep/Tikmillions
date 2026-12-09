import React, { useEffect, useMemo, useState } from 'react';
import {
  Store,
  Plus,
  Package,
  Truck,
  Wallet,
  Settings,
  AlertTriangle,
  Upload,
  CheckCircle2,
  Clock,
  Edit3,
  Archive
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid
} from 'recharts';
import { useAuth } from '../../context/AuthContext';
import {
  Category,
  CountryConfig,
  FulfillmentStatus,
  LedgerTransaction,
  OrderDispute,
  PayoutRequest,
  Product,
  ProductVariant,
  Seller,
  SellerApplication,
  SellerOrder
} from '../../types/marketplace';
import {
  appendDisputeMessage,
  archiveSellerProduct,
  fetchSellerWorkspace,
  requestSellerPayout,
  saveSellerProduct,
  submitSellerApplication,
  updateSellerOrderFulfillment,
  updateSellerStoreProfile,
  uploadMarketplaceFile
} from '../../services/marketplaceService';
import { formatMoneyFromKobo, NIGERIAN_STATES } from '../../lib/currency/countries';
import { CATALOG_ASSET_PRESETS, resolveCatalogImageUrl } from '../../lib/media/catalogAssets';
import { PayoutFormSchema, ProductFormSchema, SellerApplicationSchema } from '../../schemas/validation';
import { useToast } from '../ui/Toast';

interface SellerDashboardProps {
  categories: Category[];
  country: CountryConfig;
  onOpenAuth: () => void;
  onCatalogUpdated: () => void;
}

type SellerTab = 'overview' | 'products' | 'orders' | 'payouts' | 'disputes' | 'store';

export const SellerDashboard: React.FC<SellerDashboardProps> = ({
  categories,
  country,
  onOpenAuth,
  onCatalogUpdated
}) => {
  const { firebaseUser, profile, privateProfile, resendVerification } = useAuth();
  const { notify } = useToast();

  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<SellerTab>('overview');
  const [application, setApplication] = useState<SellerApplication | null>(null);
  const [seller, setSeller] = useState<Seller | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [sellerOrders, setSellerOrders] = useState<SellerOrder[]>([]);
  const [payouts, setPayouts] = useState<PayoutRequest[]>([]);
  const [ledger, setLedger] = useState<LedgerTransaction[]>([]);
  const [disputes, setDisputes] = useState<OrderDispute[]>([]);

  // Seller KYC Application form
  const [kycForm, setKycForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    storeName: '',
    storeDescription: '',
    storeCategory: 'Electronics',
    businessAddress: '',
    countryCode: 'NG',
    state: 'Lagos',
    idType: 'NIN (National ID)',
    idNumberLast4: '',
    bankName: '',
    accountNumber: '',
    accountName: '',
    documentUrl: ''
  });
  const [uploadingKyc, setUploadingKyc] = useState(false);

  // Product Editor state
  const [showProductForm, setShowProductForm] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [prodForm, setProdForm] = useState({
    name: '',
    sku: '',
    categoryId: categories[0]?.id || 'cat_electronics',
    brand: '',
    description: '',
    priceNaira: '',
    compareAtPriceNaira: '',
    stock: '10',
    badge: '',
    imageUrls: [CATALOG_ASSET_PRESETS[0].path] as string[]
  });
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [uploadingProdImg, setUploadingProdImg] = useState(false);

  // Fulfillment state
  const [trackingDrafts, setTrackingDrafts] = useState<
    Record<string, { status: FulfillmentStatus; carrier: string; tracking: string; eta: string }>
  >({});

  // Payout form state
  const [payoutAmountNaira, setPayoutAmountNaira] = useState('');
  const [payoutBank, setPayoutBank] = useState('');
  const [payoutAcctNum, setPayoutAcctNum] = useState('');
  const [payoutAcctName, setPayoutAcctName] = useState('');

  // Store settings form
  const [storeNameEdit, setStoreNameEdit] = useState('');
  const [storeDescEdit, setStoreDescEdit] = useState('');
  const [storePoliciesEdit, setStorePoliciesEdit] = useState('');

  const loadWorkspace = async () => {
    if (!firebaseUser) return;
    setLoading(true);
    try {
      const ws = await fetchSellerWorkspace(firebaseUser.uid);
      setApplication(ws.application);
      setSeller(ws.seller);
      setProducts(ws.products);
      setSellerOrders(ws.sellerOrders);
      setPayouts(ws.payouts);
      setLedger(ws.ledger);
      setDisputes(ws.disputes);

      if (ws.seller) {
        setStoreNameEdit(ws.seller.storeName);
        setStoreDescEdit(ws.seller.description || '');
        setStorePoliciesEdit(ws.seller.policies || '');
      }
      if (ws.application) {
        setPayoutBank(ws.application.bankName);
        setPayoutAcctNum(ws.application.accountNumber);
        setPayoutAcctName(ws.application.accountName);
      }

      const draftMap: typeof trackingDrafts = {};
      for (const so of ws.sellerOrders) {
        draftMap[so.id] = {
          status: so.fulfillmentStatus,
          carrier: so.carrierName || '',
          tracking: so.trackingNumber || '',
          eta: so.estimatedDelivery || ''
        };
      }
      setTrackingDrafts(draftMap);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!firebaseUser) return;
    setKycForm((prev) => ({
      ...prev,
      fullName: prev.fullName || profile?.displayName || '',
      email: prev.email || firebaseUser.email || privateProfile?.email || '',
      phone: prev.phone || privateProfile?.phone || ''
    }));
    loadWorkspace();
  }, [firebaseUser, profile, privateProfile]);

  const metrics = useMemo(() => {
    const grossSalesKobo = sellerOrders
      .filter((o) => o.paymentStatus === 'paid')
      .reduce((acc, o) => acc + o.subtotalKobo, 0);
    const totalNetKobo = sellerOrders
      .filter((o) => o.paymentStatus === 'paid')
      .reduce((acc, o) => acc + o.netEarningsKobo, 0);
    const paidOutOrPendingKobo = payouts
      .filter((p) => p.status !== 'rejected' && p.status !== 'failed')
      .reduce((acc, p) => acc + p.amountKobo, 0);
    const availableBalanceKobo = Math.max(0, totalNetKobo - paidOutOrPendingKobo);
    const pendingShipCount = sellerOrders.filter(
      (o) => o.paymentStatus === 'paid' && ['processing', 'ready_for_dispatch'].includes(o.fulfillmentStatus)
    ).length;

    const chartData = sellerOrders.slice(0, 8).map((o) => ({
      order: o.orderNumber.slice(-5),
      gross: Math.round(o.subtotalKobo / 100),
      net: Math.round(o.netEarningsKobo / 100)
    }));

    return {
      grossSalesKobo,
      totalNetKobo,
      availableBalanceKobo,
      pendingShipCount,
      chartData
    };
  }, [sellerOrders, payouts]);

  if (!firebaseUser) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <Store className="w-10 h-10 text-stone-400 mx-auto" />
        <h1 className="font-serif-display text-2xl font-semibold text-stone-900">
          Sell on Meridian Marketplace
        </h1>
        <p className="text-sm text-stone-600 max-w-md mx-auto">
          Sign in or register an account to submit your seller application, list variable products, and manage Nigerian & global orders.
        </p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="px-6 py-2.5 rounded-xl bg-stone-900 text-white text-sm font-semibold cursor-pointer"
        >
          Sign In to Continue
        </button>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-16 text-center text-sm text-stone-500">
        Loading seller console...
      </div>
    );
  }

  // KYC Onboarding Gate when seller store is not yet approved
  if (!seller) {
    const handleKycFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      setUploadingKyc(true);
      try {
        const url = await uploadMarketplaceFile('seller-kyc', firebaseUser.uid, file);
        setKycForm((prev) => ({ ...prev, documentUrl: url }));
        notify('KYC document uploaded securely', 'success');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Upload failed', 'error');
      } finally {
        setUploadingKyc(false);
      }
    };

    const handleSubmitApp = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!firebaseUser.emailVerified) {
        notify('Verify your email first to submit a seller application', 'error');
        return;
      }
      const parsed = SellerApplicationSchema.safeParse(kycForm);
      if (!parsed.success) {
        notify(parsed.error.issues[0]?.message || 'Complete all required KYC fields', 'error');
        return;
      }
      try {
        const created = await submitSellerApplication(firebaseUser.uid, {
          ...parsed.data,
          ...(kycForm.documentUrl ? { documentUrl: kycForm.documentUrl } : {})
        });
        setApplication(created);
        notify('Seller application submitted for administrator approval', 'success');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Submission error', 'error');
      }
    };

    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        {!firebaseUser.emailVerified && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-3 text-xs text-amber-900">
            <span>Please verify your email before submitting seller KYC details.</span>
            <button
              type="button"
              onClick={async () => {
                await resendVerification();
                notify('Verification email sent', 'success');
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-900 text-white font-semibold cursor-pointer"
            >
              Resend Link
            </button>
          </div>
        )}

        {application ? (
          <div className="bg-white border border-stone-200 rounded-2xl p-7 space-y-4">
            <div className="flex items-center gap-3">
              <Clock className="w-6 h-6 text-amber-700" />
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-stone-500">
                  Seller Application Status
                </p>
                <h1 className="font-serif-display text-2xl font-semibold text-stone-900">
                  {application.storeName} · <span className="uppercase">{application.status.replace('_', ' ')}</span>
                </h1>
              </div>
            </div>
            <p className="text-sm text-stone-600">
              Submitted by {application.fullName} ({application.email}). An administrator will review your store KYC and bank payout details before enabling product publishing.
            </p>
            {application.reviewNotes && (
              <div className="p-3 rounded-lg bg-stone-50 border border-stone-200 text-xs text-stone-700">
                Reviewer Note: {application.reviewNotes}
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmitApp} className="bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 space-y-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-red-800">
                Merchant Onboarding & KYC
              </p>
              <h1 className="font-serif-display text-2xl font-semibold text-stone-900 mt-1">
                Apply to Sell on Meridian Marketplace
              </h1>
              <p className="text-xs text-stone-500 mt-1">
                Applications require verification by marketplace administration before going live.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <input type="text" required placeholder="Owner Full Name" value={kycForm.fullName} onChange={(e) => setKycForm({ ...kycForm, fullName: e.target.value })} className="px-3 py-2 border border-stone-200 rounded-lg text-sm" />
              <input type="email" required placeholder="Business Email" value={kycForm.email} onChange={(e) => setKycForm({ ...kycForm, email: e.target.value })} className="px-3 py-2 border border-stone-200 rounded-lg text-sm" />
              <input type="tel" required placeholder="Phone (+234...)" value={kycForm.phone} onChange={(e) => setKycForm({ ...kycForm, phone: e.target.value })} className="px-3 py-2 border border-stone-200 rounded-lg text-sm" />
              <input type="text" required placeholder="Storefront Name" value={kycForm.storeName} onChange={(e) => setKycForm({ ...kycForm, storeName: e.target.value })} className="px-3 py-2 border border-stone-200 rounded-lg text-sm" />
              <select value={kycForm.storeCategory} onChange={(e) => setKycForm({ ...kycForm, storeCategory: e.target.value })} className="px-3 py-2 border border-stone-200 rounded-lg text-sm">
                <option>Electronics</option>
                <option>Phones & Accessories</option>
                <option>Fashion</option>
                <option>Home & Kitchen</option>
                <option>Objects & Studio</option>
              </select>
              <select value={kycForm.state} onChange={(e) => setKycForm({ ...kycForm, state: e.target.value })} className="px-3 py-2 border border-stone-200 rounded-lg text-sm">
                {NIGERIAN_STATES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <input type="text" required placeholder="Business Street Address" value={kycForm.businessAddress} onChange={(e) => setKycForm({ ...kycForm, businessAddress: e.target.value })} className="sm:col-span-2 px-3 py-2 border border-stone-200 rounded-lg text-sm" />
              <textarea rows={3} required placeholder="Describe your catalog and fulfillment capabilities" value={kycForm.storeDescription} onChange={(e) => setKycForm({ ...kycForm, storeDescription: e.target.value })} className="sm:col-span-2 px-3 py-2 border border-stone-200 rounded-lg text-sm" />

              <select value={kycForm.idType} onChange={(e) => setKycForm({ ...kycForm, idType: e.target.value })} className="px-3 py-2 border border-stone-200 rounded-lg text-sm">
                <option>NIN (National ID)</option>
                <option>CAC Business Registration</option>
                <option>International Passport</option>
                <option>Driver License</option>
              </select>
              <input type="text" required placeholder="ID Last 4 Digits / Reg Suffix" value={kycForm.idNumberLast4} onChange={(e) => setKycForm({ ...kycForm, idNumberLast4: e.target.value })} className="px-3 py-2 border border-stone-200 rounded-lg text-sm" />

              <input type="text" required placeholder="Settlement Bank Name (e.g. GTBank, Access)" value={kycForm.bankName} onChange={(e) => setKycForm({ ...kycForm, bankName: e.target.value })} className="px-3 py-2 border border-stone-200 rounded-lg text-sm" />
              <input type="text" required placeholder="Account Number (NUBAN)" value={kycForm.accountNumber} onChange={(e) => setKycForm({ ...kycForm, accountNumber: e.target.value })} className="px-3 py-2 border border-stone-200 rounded-lg text-sm" />
              <input type="text" required placeholder="Account Holder Name" value={kycForm.accountName} onChange={(e) => setKycForm({ ...kycForm, accountName: e.target.value })} className="sm:col-span-2 px-3 py-2 border border-stone-200 rounded-lg text-sm" />

              <div className="sm:col-span-2 border border-dashed border-stone-300 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-stone-600">
                  <p className="font-medium text-stone-900">Upload ID / CAC Document (Optional)</p>
                  <p>Stored privately under your user UID in Firebase Storage.</p>
                  {kycForm.documentUrl && <p className="text-emerald-700 font-medium mt-1">Document attached</p>}
                </div>
                <label className="px-4 py-2 rounded-lg border border-stone-300 text-xs font-medium cursor-pointer inline-flex items-center gap-1.5 bg-white hover:bg-stone-50">
                  <Upload className="w-3.5 h-3.5" />
                  {uploadingKyc ? 'Uploading...' : 'Select File'}
                  <input type="file" accept="image/*,.pdf" onChange={handleKycFile} className="hidden" />
                </label>
              </div>
            </div>

            <button
              type="submit"
              disabled={uploadingKyc}
              className="w-full py-3 rounded-xl bg-stone-900 text-white hover:bg-red-800 text-sm font-semibold transition-colors cursor-pointer"
            >
              Submit Seller Application
            </button>
          </form>
        )}
      </div>
    );
  }

  // Approved Seller Handlers
  const handleProductImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingProdImg(true);
    try {
      const url = await uploadMarketplaceFile('products', firebaseUser.uid, file);
      setProdForm((prev) => ({ ...prev, imageUrls: [url, ...prev.imageUrls].slice(0, 8) }));
      notify('Product photo uploaded', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Image upload failed', 'error');
    } finally {
      setUploadingProdImg(false);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = ProductFormSchema.safeParse({
      name: prodForm.name,
      sku: prodForm.sku,
      categoryId: prodForm.categoryId,
      brand: prodForm.brand,
      description: prodForm.description,
      priceNaira: prodForm.priceNaira,
      compareAtPriceNaira: prodForm.compareAtPriceNaira ? Number(prodForm.compareAtPriceNaira) : undefined,
      stock: prodForm.stock,
      badge: prodForm.badge
    });
    if (!parsed.success) {
      notify(parsed.error.issues[0]?.message || 'Check product fields', 'error');
      return;
    }

    const catObj = categories.find((c) => c.id === parsed.data.categoryId);
    const priceKobo = Math.round(parsed.data.priceNaira * 100);
    const compareAtPriceKobo = parsed.data.compareAtPriceNaira
      ? Math.round(parsed.data.compareAtPriceNaira * 100)
      : undefined;

    try {
      const saved = await saveSellerProduct(
        seller,
        {
          sku: parsed.data.sku,
          name: parsed.data.name,
          categoryId: parsed.data.categoryId,
          categoryName: catObj?.name || 'General',
          brand: parsed.data.brand,
          description: parsed.data.description,
          currency: 'NGN',
          priceKobo,
          ...(compareAtPriceKobo ? { compareAtPriceKobo } : {}),
          stock: parsed.data.stock,
          variants: variants.length > 0 ? variants : undefined,
          imageUrls: prodForm.imageUrls.length > 0 ? prodForm.imageUrls : [CATALOG_ASSET_PRESETS[0].path],
          ...(parsed.data.badge ? { badge: parsed.data.badge } : {})
        },
        editingProductId || undefined
      );
      setProducts((prev) =>
        editingProductId ? prev.map((p) => (p.id === saved.id ? saved : p)) : [saved, ...prev]
      );
      setShowProductForm(false);
      setEditingProductId(null);
      onCatalogUpdated();
      notify('Product saved and queued for moderator review', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save product', 'error');
    }
  };

  const handleRequestPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = PayoutFormSchema.safeParse({
      amountNaira: payoutAmountNaira,
      bankName: payoutBank,
      accountNumber: payoutAcctNum,
      accountName: payoutAcctName
    });
    if (!parsed.success) {
      notify(parsed.error.issues[0]?.message || 'Complete payout fields', 'error');
      return;
    }
    const amountKobo = Math.round(parsed.data.amountNaira * 100);
    if (amountKobo > metrics.availableBalanceKobo) {
      notify('Requested amount exceeds available net seller balance', 'error');
      return;
    }
    try {
      const created = await requestSellerPayout({
        seller,
        amountKobo,
        bankName: parsed.data.bankName,
        accountNumber: parsed.data.accountNumber,
        accountName: parsed.data.accountName
      });
      setPayouts((prev) => [created, ...prev]);
      setPayoutAmountNaira('');
      notify('Payout request sent to finance admin', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Payout request error', 'error');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-200 pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-stone-500">
            Merchant Console · Commission {(seller.commissionRateBps / 100).toFixed(1)}%
          </p>
          <h1 className="font-serif-display text-2xl sm:text-3xl font-semibold text-stone-900">
            {seller.storeName}
          </h1>
        </div>
        <div className="flex items-center gap-2 text-xs text-emerald-700 font-medium">
          <CheckCircle2 className="w-4 h-4" />
          Store Status: <span className="uppercase">{seller.status}</span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {[
          { id: 'overview', label: 'Overview' },
          { id: 'products', label: `Products (${products.length})` },
          { id: 'orders', label: `Fulfillment (${sellerOrders.length})` },
          { id: 'payouts', label: 'Earnings & Payouts' },
          { id: 'disputes', label: `Disputes (${disputes.length})` },
          { id: 'store', label: 'Store Settings' }
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as SellerTab)}
            className={`px-4 py-2 rounded-xl text-xs font-medium whitespace-nowrap cursor-pointer ${
              tab === t.id
                ? 'bg-stone-900 text-white'
                : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-stone-200 rounded-xl p-5">
              <p className="text-xs text-stone-500">Gross Merchant Sales</p>
              <p className="font-mono-num text-2xl font-bold text-stone-900 mt-1">
                {formatMoneyFromKobo(metrics.grossSalesKobo, country)}
              </p>
            </div>
            <div className="bg-white border border-stone-200 rounded-xl p-5">
              <p className="text-xs text-stone-500">Available Payout Balance</p>
              <p className="font-mono-num text-2xl font-bold text-emerald-700 mt-1">
                {formatMoneyFromKobo(metrics.availableBalanceKobo, country)}
              </p>
            </div>
            <div className="bg-white border border-stone-200 rounded-xl p-5">
              <p className="text-xs text-stone-500">Orders Awaiting Dispatch</p>
              <p className="font-mono-num text-2xl font-bold text-stone-900 mt-1">
                {metrics.pendingShipCount}
              </p>
            </div>
            <div className="bg-white border border-stone-200 rounded-xl p-5">
              <p className="text-xs text-stone-500">Active Catalog SKUs</p>
              <p className="font-mono-num text-2xl font-bold text-stone-900 mt-1">
                {products.filter((p) => p.status === 'active').length}
              </p>
            </div>
          </div>

          <div className="bg-white border border-stone-200 rounded-2xl p-6">
            <h2 className="text-sm font-semibold text-stone-900 mb-4">
              Recent Order Revenue vs Net Earnings (NGN Base)
            </h2>
            {metrics.chartData.length === 0 ? (
              <p className="text-xs text-stone-500 py-8 text-center">
                Sales analytics will populate automatically as customer orders are verified.
              </p>
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={metrics.chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                    <XAxis dataKey="order" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="gross" name="Gross (₦)" fill="#1c1917" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="net" name="Net Seller (₦)" fill="#15803d" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'products' && (
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-stone-900">Your Product Inventory</h2>
            <button
              type="button"
              onClick={() => {
                setEditingProductId(null);
                setProdForm({
                  name: '',
                  sku: `SKU-${Date.now().toString(36).toUpperCase().slice(-5)}`,
                  categoryId: categories[0]?.id || 'cat_electronics',
                  brand: seller.storeName,
                  description: '',
                  priceNaira: '',
                  compareAtPriceNaira: '',
                  stock: '10',
                  badge: '',
                  imageUrls: [CATALOG_ASSET_PRESETS[0].path]
                });
                setVariants([]);
                setShowProductForm((v) => !v);
              }}
              className="px-4 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {showProductForm ? 'Close Editor' : 'Add Product'}
            </button>
          </div>

          {showProductForm && (
            <form onSubmit={handleSaveProduct} className="bg-white border border-stone-200 rounded-2xl p-6 space-y-5">
              <h3 className="text-sm font-semibold text-stone-900">
                {editingProductId ? 'Edit Product Listing' : 'New Product Listing'}
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <input type="text" required placeholder="Product Title" value={prodForm.name} onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })} className="sm:col-span-2 px-3 py-2 border border-stone-200 rounded-lg text-sm" />
                <input type="text" required placeholder="Master SKU" value={prodForm.sku} onChange={(e) => setProdForm({ ...prodForm, sku: e.target.value })} className="px-3 py-2 border border-stone-200 rounded-lg text-sm" />

                <select value={prodForm.categoryId} onChange={(e) => setProdForm({ ...prodForm, categoryId: e.target.value })} className="px-3 py-2 border border-stone-200 rounded-lg text-sm">
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <input type="number" required min={1} placeholder="Price (₦ NGN)" value={prodForm.priceNaira} onChange={(e) => setProdForm({ ...prodForm, priceNaira: e.target.value })} className="px-3 py-2 border border-stone-200 rounded-lg text-sm" />
                <input type="number" required min={0} placeholder="Stock Quantity" value={prodForm.stock} onChange={(e) => setProdForm({ ...prodForm, stock: e.target.value })} className="px-3 py-2 border border-stone-200 rounded-lg text-sm" />
                <input type="number" min={0} placeholder="Compare-At Price (₦ Optional)" value={prodForm.compareAtPriceNaira} onChange={(e) => setProdForm({ ...prodForm, compareAtPriceNaira: e.target.value })} className="px-3 py-2 border border-stone-200 rounded-lg text-sm" />
                <input type="text" placeholder="Brand" value={prodForm.brand} onChange={(e) => setProdForm({ ...prodForm, brand: e.target.value })} className="px-3 py-2 border border-stone-200 rounded-lg text-sm" />
                <textarea rows={3} required placeholder="Product description, sizing, and warranty details..." value={prodForm.description} onChange={(e) => setProdForm({ ...prodForm, description: e.target.value })} className="sm:col-span-2 lg:col-span-3 px-3 py-2 border border-stone-200 rounded-lg text-sm" />
              </div>

              {/* Product Image Picker & Firebase Storage Upload */}
              <div className="space-y-2 border-t border-stone-100 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-stone-700">Product Photos ({prodForm.imageUrls.length})</p>
                  <label className="px-3 py-1.5 rounded-lg border border-stone-300 text-xs font-medium cursor-pointer inline-flex items-center gap-1.5 hover:bg-stone-50">
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingProdImg ? 'Uploading...' : 'Upload Photo to Storage'}
                    <input type="file" accept="image/*" onChange={handleProductImageUpload} className="hidden" />
                  </label>
                </div>
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {CATALOG_ASSET_PRESETS.map((preset) => (
                    <button
                      key={preset.path}
                      type="button"
                      onClick={() =>
                        setProdForm((prev) => ({
                          ...prev,
                          imageUrls: prev.imageUrls.includes(preset.path)
                            ? prev.imageUrls
                            : [preset.path, ...prev.imageUrls].slice(0, 6)
                        }))
                      }
                      className={`w-14 h-14 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer ${
                        prodForm.imageUrls[0] === preset.path ? 'border-stone-900' : 'border-stone-200'
                      }`}
                      title={`Use ${preset.label}`}
                    >
                      <img src={preset.src} alt={preset.label} className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              </div>

              {/* Variants Builder */}
              <div className="space-y-2 border-t border-stone-100 pt-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-stone-700">Product Variants (Color / Size / Model)</p>
                  <button
                    type="button"
                    onClick={() =>
                      setVariants((prev) => [
                        ...prev,
                        {
                          sku: `${prodForm.sku || 'VAR'}-${prev.length + 1}`,
                          label: `Option ${prev.length + 1}`,
                          priceKobo: Math.round((Number(prodForm.priceNaira) || 1000) * 100),
                          stock: 5
                        }
                      ])
                    }
                    className="text-xs font-medium text-red-700 hover:underline cursor-pointer"
                  >
                    + Add Variant
                  </button>
                </div>
                {variants.map((v, idx) => (
                  <div key={idx} className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-stone-50 p-2.5 rounded-lg">
                    <input
                      type="text"
                      placeholder="Label (e.g. Black · 128GB)"
                      value={v.label}
                      onChange={(e) =>
                        setVariants((prev) => prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item)))
                      }
                      className="px-2.5 py-1.5 bg-white border border-stone-200 rounded text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Variant SKU"
                      value={v.sku}
                      onChange={(e) =>
                        setVariants((prev) => prev.map((item, i) => (i === idx ? { ...item, sku: e.target.value } : item)))
                      }
                      className="px-2.5 py-1.5 bg-white border border-stone-200 rounded text-xs"
                    />
                    <input
                      type="number"
                      placeholder="Price (₦)"
                      value={Math.round(v.priceKobo / 100)}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, priceKobo: Math.round(Number(e.target.value) * 100) } : item
                          )
                        )
                      }
                      className="px-2.5 py-1.5 bg-white border border-stone-200 rounded text-xs"
                    />
                    <div className="flex gap-2">
                      <input
                        type="number"
                        placeholder="Stock"
                        value={v.stock}
                        onChange={(e) =>
                          setVariants((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, stock: Number(e.target.value) } : item))
                          )
                        }
                        className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setVariants((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-xs text-red-700 px-2 cursor-pointer"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowProductForm(false)} className="px-4 py-2 border border-stone-200 rounded-lg text-xs font-medium cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold cursor-pointer">
                  Save & Submit for Review
                </button>
              </div>
            </form>
          )}

          <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden">
            <div className="divide-y divide-stone-100">
              {products.length === 0 ? (
                <p className="p-8 text-center text-sm text-stone-500">No products created yet.</p>
              ) : (
                products.map((p) => (
                  <div key={p.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5">
                      <img src={resolveCatalogImageUrl(p.imageUrls[0])} alt={p.name} className="w-14 h-14 rounded-lg object-cover border border-stone-200" />
                      <div>
                        <p className="text-sm font-semibold text-stone-900">{p.name}</p>
                        <p className="text-xs text-stone-500 font-mono-num">
                          {p.sku} · {formatMoneyFromKobo(p.priceKobo, country)} · Stock: {p.stock} · Status:{' '}
                          <span className="uppercase font-semibold text-stone-800">{p.status.replace('_', ' ')}</span>
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProductId(p.id);
                          setProdForm({
                            name: p.name,
                            sku: p.sku,
                            categoryId: p.categoryId,
                            brand: p.brand || '',
                            description: p.description || '',
                            priceNaira: String(p.priceKobo / 100),
                            compareAtPriceNaira: p.compareAtPriceKobo ? String(p.compareAtPriceKobo / 100) : '',
                            stock: String(p.stock),
                            badge: p.badge || '',
                            imageUrls: p.imageUrls
                          });
                          setVariants(p.variants || []);
                          setShowProductForm(true);
                        }}
                        className="px-3 py-1.5 rounded-lg border border-stone-200 text-xs font-medium inline-flex items-center gap-1 cursor-pointer hover:bg-stone-50"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Edit
                      </button>
                      {p.status !== 'archived' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await archiveSellerProduct(p.id);
                            setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, status: 'archived' } : x)));
                            onCatalogUpdated();
                            notify('Product archived', 'info');
                          }}
                          className="px-3 py-1.5 rounded-lg border border-stone-200 text-xs font-medium text-stone-600 inline-flex items-center gap-1 cursor-pointer hover:text-red-700"
                        >
                          <Archive className="w-3.5 h-3.5" /> Archive
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'orders' && (
        <div className="space-y-4">
          {sellerOrders.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center text-sm text-stone-500">
              No sub-orders routed to your store yet.
            </div>
          ) : (
            sellerOrders.map((so) => {
              const draft = trackingDrafts[so.id] || {
                status: so.fulfillmentStatus,
                carrier: so.carrierName || '',
                tracking: so.trackingNumber || '',
                eta: so.estimatedDelivery || ''
              };
              const locked = ['delivered', 'returned', 'cancelled'].includes(so.fulfillmentStatus);
              return (
                <div key={so.id} className="bg-white border border-stone-200 rounded-2xl p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-3">
                    <div>
                      <p className="font-mono-num text-sm font-bold text-stone-900">
                        Sub-Order {so.orderNumber}
                      </p>
                      <p className="text-xs text-stone-500">
                        Payment: <span className="uppercase font-semibold">{so.paymentStatus}</span> · Net Seller Payout:{' '}
                        <span className="font-mono-num font-semibold text-emerald-700">
                          {formatMoneyFromKobo(so.netEarningsKobo, country)}
                        </span>
                      </p>
                    </div>
                    <span className="text-xs font-semibold uppercase px-2.5 py-1 bg-stone-100 rounded-md">
                      {so.fulfillmentStatus.replace(/_/g, ' ')}
                    </span>
                  </div>

                  {so.shippingAddress && (
                    <div className="text-xs text-stone-600 bg-[#faf8f7] p-3 rounded-lg">
                      Ship to: <span className="font-semibold text-stone-900">{so.shippingAddress.fullName}</span> ({so.shippingAddress.phone}) ·{' '}
                      {so.shippingAddress.streetAddress}, {so.shippingAddress.city}, {so.shippingAddress.state}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1">
                    <select
                      disabled={locked}
                      value={draft.status}
                      onChange={(e) =>
                        setTrackingDrafts((prev) => ({
                          ...prev,
                          [so.id]: { ...draft, status: e.target.value as FulfillmentStatus }
                        }))
                      }
                      className="px-3 py-2 border border-stone-200 rounded-lg text-xs"
                    >
                      <option value="processing">Processing</option>
                      <option value="ready_for_dispatch">Ready for Dispatch</option>
                      <option value="shipped">Shipped</option>
                      <option value="in_transit">In Transit</option>
                      <option value="out_for_delivery">Out for Delivery</option>
                      <option value="delivered">Delivered</option>
                    </select>
                    <input
                      type="text"
                      disabled={locked}
                      placeholder="Courier (GIG Logistics, DHL...)"
                      value={draft.carrier}
                      onChange={(e) =>
                        setTrackingDrafts((prev) => ({ ...prev, [so.id]: { ...draft, carrier: e.target.value } }))
                      }
                      className="px-3 py-2 border border-stone-200 rounded-lg text-xs"
                    />
                    <input
                      type="text"
                      disabled={locked}
                      placeholder="Tracking Code"
                      value={draft.tracking}
                      onChange={(e) =>
                        setTrackingDrafts((prev) => ({ ...prev, [so.id]: { ...draft, tracking: e.target.value } }))
                      }
                      className="px-3 py-2 border border-stone-200 rounded-lg text-xs"
                    />
                    <button
                      type="button"
                      disabled={locked}
                      onClick={async () => {
                        await updateSellerOrderFulfillment(so.id, {
                          fulfillmentStatus: draft.status,
                          ...(draft.carrier ? { carrierName: draft.carrier } : {}),
                          ...(draft.tracking ? { trackingNumber: draft.tracking } : {}),
                          ...(draft.eta ? { estimatedDelivery: draft.eta } : {})
                        });
                        setSellerOrders((prev) =>
                          prev.map((x) =>
                            x.id === so.id
                              ? {
                                  ...x,
                                  fulfillmentStatus: draft.status,
                                  carrierName: draft.carrier,
                                  trackingNumber: draft.tracking
                                }
                              : x
                          )
                        );
                        notify(`Updated fulfillment for ${so.orderNumber}`, 'success');
                      }}
                      className="px-4 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 disabled:opacity-50 cursor-pointer inline-flex items-center justify-center gap-1.5"
                    >
                      <Truck className="w-3.5 h-3.5" /> Update Dispatch
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {tab === 'payouts' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleRequestPayout} className="lg:col-span-5 bg-white border border-stone-200 rounded-2xl p-5 space-y-3.5 h-fit">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-stone-900 flex items-center gap-2">
                <Wallet className="w-4 h-4 text-emerald-700" />
                Request Settlement Payout
              </h3>
              <span className="font-mono-num text-xs font-semibold text-emerald-700">
                Max {formatMoneyFromKobo(metrics.availableBalanceKobo, country)}
              </span>
            </div>
            <input type="number" required min={100} placeholder="Amount (₦ NGN)" value={payoutAmountNaira} onChange={(e) => setPayoutAmountNaira(e.target.value)} className="w-full px-3 py-2 border border-stone-200 rounded-lg text-sm" />
            <input type="text" required placeholder="Bank Name" value={payoutBank} onChange={(e) => setPayoutBank(e.target.value)} className="w-full px-3 py-2 border border-stone-200 rounded-lg text-sm" />
            <input type="text" required placeholder="Account Number" value={payoutAcctNum} onChange={(e) => setPayoutAcctNum(e.target.value)} className="w-full px-3 py-2 border border-stone-200 rounded-lg text-sm" />
            <input type="text" required placeholder="Account Name" value={payoutAcctName} onChange={(e) => setPayoutAcctName(e.target.value)} className="w-full px-3 py-2 border border-stone-200 rounded-lg text-sm" />
            <button type="submit" className="w-full py-2.5 rounded-lg bg-stone-900 text-white text-sm font-semibold cursor-pointer">
              Request Payout
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-stone-900">Payout Requests</h3>
              {payouts.length === 0 ? (
                <p className="text-xs text-stone-500">No payout requests yet.</p>
              ) : (
                payouts.map((po) => (
                  <div key={po.id} className="border border-stone-100 rounded-lg p-3 flex justify-between text-xs">
                    <div>
                      <p className="font-semibold text-stone-900">{po.bankName} · {po.accountNumber}</p>
                      <p className="text-stone-500">{po.adminNote || 'Pending finance settlement'}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono-num font-bold">{formatMoneyFromKobo(po.amountKobo, country)}</p>
                      <p className="uppercase text-[11px] font-semibold text-stone-700">{po.status}</p>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-2">
              <h3 className="text-sm font-semibold text-stone-900">Ledger Entries ({ledger.length})</h3>
              <div className="divide-y divide-stone-100 max-h-64 overflow-y-auto">
                {ledger.map((tx) => (
                  <div key={tx.id} className="py-2 flex justify-between text-xs">
                    <div>
                      <p className="font-medium text-stone-900">{tx.description}</p>
                      <p className="text-[11px] uppercase text-stone-500">{tx.type.replace(/_/g, ' ')}</p>
                    </div>
                    <span className="font-mono-num font-semibold text-stone-900">
                      {formatMoneyFromKobo(tx.amountKobo, country)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'disputes' && (
        <div className="space-y-4">
          {disputes.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center text-sm text-stone-500">
              No active order disputes.
            </div>
          ) : (
            disputes.map((d) => (
              <div key={d.id} className="bg-white border border-stone-200 rounded-2xl p-5 space-y-3 text-xs">
                <div className="flex justify-between font-semibold">
                  <span className="flex items-center gap-1.5 text-amber-800">
                    <AlertTriangle className="w-4 h-4" /> {d.reason} (Sub-Order {d.sellerOrderId})
                  </span>
                  <span className="uppercase font-mono-num">{d.status}</span>
                </div>
                <p className="text-stone-600">{d.description}</p>
                {d.messages?.map((m, i) => (
                  <div key={i} className="p-2 bg-stone-50 rounded-lg">
                    <span className="font-semibold uppercase text-[10px] text-stone-500">{m.authorRole}: </span>
                    {m.text}
                  </div>
                ))}
                {['open', 'under_review'].includes(d.status) && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const form = e.currentTarget;
                      const input = form.elements.namedItem('reply') as HTMLInputElement;
                      if (!input.value.trim()) return;
                      const updated = await appendDisputeMessage(d, firebaseUser.uid, 'seller', input.value);
                      setDisputes((prev) => prev.map((x) => (x.id === d.id ? { ...x, messages: updated } : x)));
                      input.value = '';
                      notify('Response added to dispute thread', 'success');
                    }}
                    className="flex gap-2 pt-1"
                  >
                    <input name="reply" type="text" placeholder="Reply to buyer & moderator..." className="flex-1 px-3 py-1.5 border border-stone-200 rounded-lg text-xs" />
                    <button type="submit" className="px-3 py-1.5 bg-stone-900 text-white rounded-lg text-xs font-semibold cursor-pointer">
                      Reply
                    </button>
                  </form>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'store' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await updateSellerStoreProfile(seller.id, {
              storeName: storeNameEdit,
              description: storeDescEdit,
              policies: storePoliciesEdit
            });
            setSeller({ ...seller, storeName: storeNameEdit, description: storeDescEdit, policies: storePoliciesEdit });
            onCatalogUpdated();
            notify('Store profile updated', 'success');
          }}
          className="max-w-xl bg-white border border-stone-200 rounded-2xl p-6 space-y-4"
        >
          <h3 className="text-base font-semibold text-stone-900 flex items-center gap-2">
            <Settings className="w-4 h-4" /> Storefront Appearance & Policies
          </h3>
          <div>
            <label className="block text-xs text-stone-600 mb-1">Store Name</label>
            <input type="text" required value={storeNameEdit} onChange={(e) => setStoreNameEdit(e.target.value)} className="w-full px-3 py-2 border border-stone-200 rounded-lg text-sm" />
          </div>
          <div>
            <label className="block text-xs text-stone-600 mb-1">Store Description</label>
            <textarea rows={3} required value={storeDescEdit} onChange={(e) => setStoreDescEdit(e.target.value)} className="w-full px-3 py-2 border border-stone-200 rounded-lg text-sm" />
          </div>
          <div>
            <label className="block text-xs text-stone-600 mb-1">Shipping & Return Policy</label>
            <textarea rows={3} value={storePoliciesEdit} onChange={(e) => setStorePoliciesEdit(e.target.value)} className="w-full px-3 py-2 border border-stone-200 rounded-lg text-sm" />
          </div>
          <button type="submit" className="px-5 py-2.5 rounded-lg bg-stone-900 text-white text-sm font-semibold cursor-pointer">
            Update Storefront
          </button>
        </form>
      )}
    </div>
  );
};
