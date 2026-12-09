import React, { useEffect, useMemo, useState } from 'react';
import {
  ShieldCheck,
  Database,
  Users,
  Store,
  PackageCheck,
  Wallet,
  Scale,
  Settings,
  Check,
  X,
  Search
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
  AuditLog,
  Category,
  CountryConfig,
  Coupon,
  LedgerTransaction,
  MarketplaceUser,
  OrderDispute,
  ParentOrder,
  PayoutRequest,
  PlatformSettings,
  Product,
  Promotion,
  Seller,
  SellerApplication,
  SellerOrder,
  SupportTicket,
  UserRole
} from '../../types/marketplace';
import {
  adminApproveSellerApplication,
  adminModerateProduct,
  adminProcessPayout,
  adminResolveDispute,
  adminSaveCategory,
  adminSaveCoupon,
  adminSavePlatformSettings,
  adminSavePromotion,
  adminToggleCouponStatus,
  adminTogglePromotionStatus,
  adminUpdateSellerApplicationStatus,
  adminUpdateSellerStatus,
  adminUpdateSupportTicket,
  adminUpdateUserRoleOrStatus,
  fetchAdminDashboardData,
  seedDevelopmentMarketplace
} from '../../services/marketplaceService';
import { formatMoneyFromKobo } from '../../lib/currency/countries';
import { resolveCatalogImageUrl } from '../../lib/media/catalogAssets';
import { useToast } from '../ui/Toast';

interface AdminDashboardProps {
  country: CountryConfig;
  platformSettings: PlatformSettings;
  onDataMutated: () => void;
}

type AdminTab =
  | 'overview'
  | 'users'
  | 'sellers'
  | 'moderation'
  | 'finance'
  | 'merchandising'
  | 'disputes'
  | 'settings';

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  country,
  platformSettings,
  onDataMutated
}) => {
  const { firebaseUser, isAdmin } = useAuth();
  const { notify } = useToast();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  const [users, setUsers] = useState<MarketplaceUser[]>([]);
  const [applications, setApplications] = useState<SellerApplication[]>([]);
  const [sellers, setSellers] = useState<Seller[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<ParentOrder[]>([]);
  const [sellerOrders, setSellerOrders] = useState<SellerOrder[]>([]);
  const [payouts, setPayouts] = useState<PayoutRequest[]>([]);
  const [ledger, setLedger] = useState<LedgerTransaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [disputes, setDisputes] = useState<OrderDispute[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const [userSearch, setUserSearch] = useState('');
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');

  const [promoForm, setPromoForm] = useState({
    title: '',
    subtitle: '',
    type: 'banner' as 'banner' | 'flash_sale',
    ctaLabel: 'Shop Deals'
  });

  const [couponForm, setCouponForm] = useState({
    code: '',
    type: 'percentage' as 'fixed' | 'percentage',
    value: '10',
    minOrderNaira: '10000'
  });

  const [settingsDraft, setSettingsDraft] = useState({
    marketplaceName: platformSettings.marketplaceName,
    contactEmail: platformSettings.contactEmail || '',
    defaultCommissionBps: platformSettings.defaultCommissionBps,
    requireSellerApproval: platformSettings.requireSellerApproval,
    requireProductModeration: platformSettings.requireProductModeration,
    paystackEnabled: platformSettings.paystackEnabled ?? true,
    flutterwaveEnabled: platformSettings.flutterwaveEnabled ?? true
  });

  const reloadAdmin = async () => {
    setLoading(true);
    try {
      const data = await fetchAdminDashboardData();
      setUsers(data.users);
      setApplications(data.applications);
      setSellers(data.sellers);
      setProducts(data.products);
      setOrders(data.orders);
      setSellerOrders(data.sellerOrders);
      setPayouts(data.payouts);
      setLedger(data.ledger);
      setCategories(data.categories);
      setPromotions(data.promotions);
      setCoupons(data.coupons);
      setDisputes(data.disputes);
      setTickets(data.tickets);
      setAuditLogs(data.auditLogs);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load admin console', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAdmin) {
      reloadAdmin();
    }
  }, [isAdmin]);

  const kpis = useMemo(() => {
    const gmvKobo = orders
      .filter((o) => o.paymentStatus === 'paid')
      .reduce((acc, o) => acc + o.totalKobo, 0);
    const commissionKobo = ledger
      .filter((l) => l.type === 'platform_commission')
      .reduce((acc, l) => acc + l.amountKobo, 0);
    const pendingApps = applications.filter((a) => a.status === 'pending' || a.status === 'under_review').length;
    const pendingProds = products.filter((p) => p.status === 'pending_review').length;
    const pendingPayouts = payouts.filter((p) => p.status === 'requested' || p.status === 'processing').length;

    const chartData = [
      { name: 'GMV', amount: Math.round(gmvKobo / 100) },
      { name: 'Commission', amount: Math.round(commissionKobo / 100) },
      {
        name: 'Seller Net',
        amount: Math.round(
          ledger.filter((l) => l.type === 'net_seller_earning').reduce((a, b) => a + b.amountKobo, 0) / 100
        )
      },
      {
        name: 'Settled Payouts',
        amount: Math.round(
          ledger.filter((l) => l.type === 'payout').reduce((a, b) => a + b.amountKobo, 0) / 100
        )
      }
    ];

    return { gmvKobo, commissionKobo, pendingApps, pendingProds, pendingPayouts, chartData };
  }, [orders, ledger, applications, products, payouts]);

  if (!firebaseUser || !isAdmin) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-3">
        <ShieldCheck className="w-10 h-10 text-red-700 mx-auto" />
        <h1 className="font-serif-display text-2xl font-semibold text-stone-900">
          Administrator Access Required
        </h1>
        <p className="text-sm text-stone-600">
          This area is protected by verified role claims and Firestore security rules. Sign in with the authorized administrator account to continue.
        </p>
      </div>
    );
  }

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await seedDevelopmentMarketplace(firebaseUser.uid);
      await reloadAdmin();
      onDataMutated();
      notify('Development catalog, categories, sellers, and promos seeded', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Seed failed', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const filteredUsers = users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return `${u.displayName} ${u.uid} ${u.role} ${u.status}`.toLowerCase().includes(q);
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-200 pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-red-800">
            Protected Marketplace Operations
          </p>
          <h1 className="font-serif-display text-2xl sm:text-3xl font-semibold text-stone-900">
            Administrator Console
          </h1>
        </div>

        <button
          type="button"
          disabled={seeding}
          onClick={handleSeed}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-stone-900 text-white hover:bg-red-800 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 self-start sm:self-auto"
        >
          <Database className="w-4 h-4" />
          {seeding ? 'Seeding Marketplace...' : 'Seed Demo Marketplace Data'}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {[
          { id: 'overview', label: 'Overview' },
          { id: 'users', label: `Users (${users.length})` },
          { id: 'sellers', label: `Sellers & KYC (${kpis.pendingApps})` },
          { id: 'moderation', label: `Moderation (${kpis.pendingProds})` },
          { id: 'finance', label: `Orders & Payouts (${kpis.pendingPayouts})` },
          { id: 'merchandising', label: 'Categories & Promos' },
          { id: 'disputes', label: `Disputes & Tickets` },
          { id: 'settings', label: 'Settings & Audit' }
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as AdminTab)}
            className={`px-4 py-2 rounded-xl text-xs font-medium whitespace-nowrap cursor-pointer ${
              tab === t.id
                ? 'bg-red-800 text-white'
                : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="text-sm text-stone-500">Loading marketplace records...</p>
      ) : (
        <>
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <div className="bg-white border border-stone-200 rounded-xl p-4">
                  <p className="text-xs text-stone-500">Paid Marketplace GMV</p>
                  <p className="font-mono-num text-xl font-bold text-stone-900 mt-1">
                    {formatMoneyFromKobo(kpis.gmvKobo, country)}
                  </p>
                </div>
                <div className="bg-white border border-stone-200 rounded-xl p-4">
                  <p className="text-xs text-stone-500">Platform Commission</p>
                  <p className="font-mono-num text-xl font-bold text-emerald-700 mt-1">
                    {formatMoneyFromKobo(kpis.commissionKobo, country)}
                  </p>
                </div>
                <div className="bg-white border border-stone-200 rounded-xl p-4">
                  <p className="text-xs text-stone-500">Registered Users</p>
                  <p className="font-mono-num text-xl font-bold text-stone-900 mt-1">{users.length}</p>
                </div>
                <div className="bg-white border border-stone-200 rounded-xl p-4">
                  <p className="text-xs text-stone-500">Approved Sellers</p>
                  <p className="font-mono-num text-xl font-bold text-stone-900 mt-1">{sellers.length}</p>
                </div>
                <div className="bg-white border border-stone-200 rounded-xl p-4">
                  <p className="text-xs text-stone-500">Pending Reviews</p>
                  <p className="font-mono-num text-xl font-bold text-amber-700 mt-1">
                    {kpis.pendingApps + kpis.pendingProds}
                  </p>
                </div>
              </div>

              <div className="bg-white border border-stone-200 rounded-2xl p-6">
                <h2 className="text-sm font-semibold text-stone-900 mb-4">
                  Platform Ledger Breakdown (NGN Base)
                </h2>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={kpis.chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                      <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="amount" name="Amount (₦)" fill="#991b1b" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {tab === 'users' && (
            <div className="space-y-4">
              <div className="relative max-w-md">
                <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Filter users by name, UID, or role..."
                  className="w-full pl-9 pr-3 py-2 bg-white border border-stone-200 rounded-xl text-sm"
                />
              </div>

              <div className="bg-white border border-stone-200 rounded-2xl overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                    <tr>
                      <th className="p-3.5">User</th>
                      <th className="p-3.5">UID</th>
                      <th className="p-3.5">Role</th>
                      <th className="p-3.5">Status</th>
                      <th className="p-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {filteredUsers.map((u) => (
                      <tr key={u.uid}>
                        <td className="p-3.5 font-medium text-stone-900">{u.displayName}</td>
                        <td className="p-3.5 font-mono-num text-stone-500">{u.uid.slice(0, 12)}...</td>
                        <td className="p-3.5">
                          <select
                            value={u.role}
                            onChange={async (e) => {
                              const nextRole = e.target.value as UserRole;
                              await adminUpdateUserRoleOrStatus(u, { role: nextRole });
                              setUsers((prev) => prev.map((x) => (x.uid === u.uid ? { ...x, role: nextRole } : x)));
                              notify(`Updated role for ${u.displayName}`, 'success');
                            }}
                            className="px-2 py-1 border border-stone-200 rounded bg-white"
                          >
                            <option value="customer">customer</option>
                            <option value="seller">seller</option>
                            <option value="support">support</option>
                            <option value="admin">admin</option>
                          </select>
                        </td>
                        <td className="p-3.5 uppercase font-semibold">{u.status}</td>
                        <td className="p-3.5 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              const nextStatus = u.status === 'active' ? 'suspended' : 'active';
                              await adminUpdateUserRoleOrStatus(u, { status: nextStatus });
                              setUsers((prev) => prev.map((x) => (x.uid === u.uid ? { ...x, status: nextStatus } : x)));
                              notify(`User ${nextStatus}`, 'info');
                            }}
                            className="px-3 py-1 rounded-lg border border-stone-200 hover:bg-stone-50 cursor-pointer"
                          >
                            {u.status === 'active' ? 'Suspend' : 'Reactivate'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'sellers' && (
            <div className="space-y-6">
              <div className="space-y-3">
                <h2 className="text-sm font-semibold text-stone-900 flex items-center gap-2">
                  <Store className="w-4 h-4" /> Seller KYC Applications ({applications.length})
                </h2>
                {applications.map((app) => (
                  <div key={app.id} className="bg-white border border-stone-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1 text-xs">
                      <p className="text-sm font-semibold text-stone-900">
                        {app.storeName} · <span className="uppercase text-amber-700">{app.status}</span>
                      </p>
                      <p className="text-stone-600">
                        Applicant: {app.fullName} ({app.email} · {app.phone}) · {app.state}, {app.countryCode}
                      </p>
                      <p className="text-stone-500">
                        Bank: {app.bankName} · {app.accountNumber} ({app.accountName}) · ID: {app.idType} ****{app.idNumberLast4}
                      </p>
                    </div>
                    {app.status !== 'approved' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            await adminApproveSellerApplication(app, platformSettings.defaultCommissionBps);
                            await reloadAdmin();
                            onDataMutated();
                            notify(`Approved ${app.storeName}`, 'success');
                          }}
                          className="px-3.5 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" /> Approve Store
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await adminUpdateSellerApplicationStatus(app, 'rejected', 'KYC verification incomplete.');
                            await reloadAdmin();
                            notify('Application rejected', 'info');
                          }}
                          className="px-3.5 py-2 rounded-lg border border-red-200 text-red-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" /> Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="space-y-3">
                <h2 className="text-sm font-semibold text-stone-900">Active Merchant Stores ({sellers.length})</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {sellers.map((s) => (
                    <div key={s.id} className="bg-white border border-stone-200 rounded-xl p-4 flex items-center justify-between gap-3 text-xs">
                      <div>
                        <p className="text-sm font-semibold text-stone-900">{s.storeName}</p>
                        <p className="text-stone-500">
                          Commission: {(s.commissionRateBps / 100).toFixed(1)}% · Status: <span className="uppercase font-semibold">{s.status}</span>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const next = s.status === 'active' ? 'suspended' : 'active';
                          await adminUpdateSellerStatus(s, next);
                          setSellers((prev) => prev.map((x) => (x.id === s.id ? { ...x, status: next } : x)));
                          onDataMutated();
                          notify(`Store ${next}`, 'info');
                        }}
                        className="px-3 py-1.5 rounded-lg border border-stone-200 hover:bg-stone-50 cursor-pointer"
                      >
                        {s.status === 'active' ? 'Suspend' : 'Activate'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'moderation' && (
            <div className="space-y-4">
              <h2 className="text-sm font-semibold text-stone-900 flex items-center gap-2">
                <PackageCheck className="w-4 h-4" /> Product Moderation Queue ({products.length} total listings)
              </h2>
              <div className="space-y-3">
                {products.map((p) => (
                  <div key={p.id} className="bg-white border border-stone-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5">
                      <img src={resolveCatalogImageUrl(p.imageUrls[0])} alt={p.name} className="w-14 h-14 rounded-lg object-cover border border-stone-200" />
                      <div className="text-xs">
                        <p className="text-sm font-semibold text-stone-900">{p.name}</p>
                        <p className="text-stone-500">
                          {p.sellerName} · {formatMoneyFromKobo(p.priceKobo, country)} · Status:{' '}
                          <span className="uppercase font-semibold text-stone-900">{p.status.replace('_', ' ')}</span>
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {p.status !== 'active' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await adminModerateProduct(p, 'active', 'Approved for public storefront');
                            setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, status: 'active' } : x)));
                            onDataMutated();
                            notify(`Published "${p.name}"`, 'success');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                        >
                          Approve
                        </button>
                      )}
                      {p.status !== 'rejected' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await adminModerateProduct(p, 'rejected', 'Does not meet marketplace listing guidelines');
                            setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, status: 'rejected' } : x)));
                            onDataMutated();
                            notify(`Rejected "${p.name}"`, 'info');
                          }}
                          className="px-3 py-1.5 rounded-lg border border-red-200 text-red-700 text-xs font-semibold cursor-pointer"
                        >
                          Reject
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'finance' && (
            <div className="space-y-6">
              <div className="space-y-3">
                <h2 className="text-sm font-semibold text-stone-900 flex items-center gap-2">
                  <Wallet className="w-4 h-4" /> Seller Payout Queue ({payouts.length})
                </h2>
                {payouts.map((po) => (
                  <div key={po.id} className="bg-white border border-stone-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="text-sm font-semibold text-stone-900">
                        {po.sellerName || po.sellerId} · <span className="font-mono-num">{formatMoneyFromKobo(po.amountKobo, country)}</span>
                      </p>
                      <p className="text-stone-500">
                        {po.bankName} · {po.accountNumber} ({po.accountName}) · Status: <span className="uppercase font-semibold">{po.status}</span>
                      </p>
                    </div>
                    {(po.status === 'requested' || po.status === 'processing') && (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await adminProcessPayout(po, 'completed', 'Settled via bank transfer');
                            await reloadAdmin();
                            notify(`Completed payout ${po.id}`, 'success');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-semibold cursor-pointer"
                        >
                          Mark Settled
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await adminProcessPayout(po, 'rejected', 'Returned pending bank verification');
                            await reloadAdmin();
                            notify('Payout rejected', 'info');
                          }}
                          className="px-3 py-1.5 rounded-lg border border-red-200 text-red-700 font-semibold cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-semibold text-stone-900">
                  Recent Orders ({orders.length} Parent · {sellerOrders.length} Vendor Splits)
                </h3>
                <div className="divide-y divide-stone-100 max-h-72 overflow-y-auto text-xs">
                  {orders.map((o) => (
                    <div key={o.id} className="py-2.5 flex justify-between">
                      <div>
                        <p className="font-mono-num font-semibold text-stone-900">{o.orderNumber} · {o.customerName}</p>
                        <p className="text-stone-500">
                          {o.paymentProvider.toUpperCase()} · {o.paymentStatus} · {o.sellerOrderIds.length} vendor split(s)
                        </p>
                      </div>
                      <span className="font-mono-num font-bold">{formatMoneyFromKobo(o.totalKobo, country)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'merchandising' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Categories */}
              <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-4">
                <h3 className="text-sm font-semibold text-stone-900">Categories ({categories.length})</h3>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await adminSaveCategory({
                      name: catName,
                      description: catDesc,
                      displayOrder: categories.length + 1,
                      isActive: true
                    });
                    setCatName('');
                    setCatDesc('');
                    await reloadAdmin();
                    onDataMutated();
                    notify('Category saved', 'success');
                  }}
                  className="space-y-2"
                >
                  <input type="text" required placeholder="Category Name" value={catName} onChange={(e) => setCatName(e.target.value)} className="w-full px-3 py-2 border border-stone-200 rounded-lg text-xs" />
                  <input type="text" placeholder="Short description" value={catDesc} onChange={(e) => setCatDesc(e.target.value)} className="w-full px-3 py-2 border border-stone-200 rounded-lg text-xs" />
                  <button type="submit" className="w-full py-2 bg-stone-900 text-white rounded-lg text-xs font-semibold cursor-pointer">
                    Add Category
                  </button>
                </form>
                <div className="divide-y divide-stone-100 text-xs">
                  {categories.map((c) => (
                    <div key={c.id} className="py-2 flex justify-between">
                      <span className="font-medium text-stone-900">{c.name}</span>
                      <span className="text-stone-500">{c.isActive ? 'Active' : 'Hidden'}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Promotions */}
              <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-4">
                <h3 className="text-sm font-semibold text-stone-900">Banners & Flash Promos</h3>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await adminSavePromotion({
                      title: promoForm.title,
                      subtitle: promoForm.subtitle,
                      type: promoForm.type,
                      ctaLabel: promoForm.ctaLabel,
                      displayOrder: promotions.length + 1,
                      isActive: true
                    });
                    setPromoForm({ title: '', subtitle: '', type: 'banner', ctaLabel: 'Shop Deals' });
                    await reloadAdmin();
                    onDataMutated();
                    notify('Promotion saved', 'success');
                  }}
                  className="space-y-2"
                >
                  <input type="text" required placeholder="Promotion Headline" value={promoForm.title} onChange={(e) => setPromoForm({ ...promoForm, title: e.target.value })} className="w-full px-3 py-2 border border-stone-200 rounded-lg text-xs" />
                  <input type="text" placeholder="Subtitle" value={promoForm.subtitle} onChange={(e) => setPromoForm({ ...promoForm, subtitle: e.target.value })} className="w-full px-3 py-2 border border-stone-200 rounded-lg text-xs" />
                  <select value={promoForm.type} onChange={(e) => setPromoForm({ ...promoForm, type: e.target.value as 'banner' | 'flash_sale' })} className="w-full px-3 py-2 border border-stone-200 rounded-lg text-xs">
                    <option value="banner">Hero Banner</option>
                    <option value="flash_sale">Flash Sale Section</option>
                  </select>
                  <button type="submit" className="w-full py-2 bg-stone-900 text-white rounded-lg text-xs font-semibold cursor-pointer">
                    Create Promotion
                  </button>
                </form>
                <div className="divide-y divide-stone-100 text-xs">
                  {promotions.map((pr) => (
                    <div key={pr.id} className="py-2 flex items-center justify-between gap-2">
                      <span className="truncate font-medium text-stone-900">{pr.title}</span>
                      <button
                        type="button"
                        onClick={async () => {
                          await adminTogglePromotionStatus(pr.id, !pr.isActive);
                          await reloadAdmin();
                          onDataMutated();
                        }}
                        className="px-2 py-1 border border-stone-200 rounded text-[11px] cursor-pointer shrink-0"
                      >
                        {pr.isActive ? 'Disable' : 'Enable'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Coupons */}
              <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-4">
                <h3 className="text-sm font-semibold text-stone-900">Discount Coupons</h3>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await adminSaveCoupon({
                      code: couponForm.code,
                      type: couponForm.type,
                      value:
                        couponForm.type === 'percentage'
                          ? Number(couponForm.value)
                          : Math.round(Number(couponForm.value) * 100),
                      minOrderKobo: Math.round(Number(couponForm.minOrderNaira) * 100)
                    });
                    setCouponForm({ code: '', type: 'percentage', value: '10', minOrderNaira: '10000' });
                    await reloadAdmin();
                    notify('Coupon created', 'success');
                  }}
                  className="space-y-2"
                >
                  <input type="text" required placeholder="Code (e.g. LAGOS15)" value={couponForm.code} onChange={(e) => setCouponForm({ ...couponForm, code: e.target.value })} className="w-full px-3 py-2 border border-stone-200 rounded-lg text-xs uppercase" />
                  <div className="grid grid-cols-2 gap-2">
                    <select value={couponForm.type} onChange={(e) => setCouponForm({ ...couponForm, type: e.target.value as 'fixed' | 'percentage' })} className="px-3 py-2 border border-stone-200 rounded-lg text-xs">
                      <option value="percentage">% Off</option>
                      <option value="fixed">Fixed ₦</option>
                    </select>
                    <input type="number" required min={1} placeholder="Value" value={couponForm.value} onChange={(e) => setCouponForm({ ...couponForm, value: e.target.value })} className="px-3 py-2 border border-stone-200 rounded-lg text-xs" />
                  </div>
                  <input type="number" required min={0} placeholder="Min Order (₦)" value={couponForm.minOrderNaira} onChange={(e) => setCouponForm({ ...couponForm, minOrderNaira: e.target.value })} className="w-full px-3 py-2 border border-stone-200 rounded-lg text-xs" />
                  <button type="submit" className="w-full py-2 bg-stone-900 text-white rounded-lg text-xs font-semibold cursor-pointer">
                    Create Coupon
                  </button>
                </form>
                <div className="divide-y divide-stone-100 text-xs">
                  {coupons.map((cp) => (
                    <div key={cp.id} className="py-2 flex items-center justify-between gap-2">
                      <span className="font-mono-num font-semibold text-stone-900">
                        {cp.code} ({cp.type === 'percentage' ? `${cp.value}%` : `₦${cp.value / 100}`})
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await adminToggleCouponStatus(cp.id, !cp.isActive);
                          await reloadAdmin();
                        }}
                        className="px-2 py-1 border border-stone-200 rounded text-[11px] cursor-pointer"
                      >
                        {cp.isActive ? 'Active' : 'Paused'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'disputes' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-stone-900 flex items-center gap-2">
                  <Scale className="w-4 h-4" /> Order Disputes ({disputes.length})
                </h3>
                {disputes.map((d) => (
                  <div key={d.id} className="bg-white border border-stone-200 rounded-xl p-4 space-y-2.5 text-xs">
                    <div className="flex justify-between font-semibold">
                      <span>{d.reason} · {d.sellerOrderId}</span>
                      <span className="uppercase">{d.status}</span>
                    </div>
                    <p className="text-stone-600">{d.description}</p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await adminResolveDispute(d, 'resolved_refund', 'Refund authorized in favor of buyer.');
                          await reloadAdmin();
                          notify('Dispute resolved with refund', 'success');
                        }}
                        className="px-3 py-1 rounded-lg bg-red-700 text-white font-semibold cursor-pointer"
                      >
                        Resolve: Refund Buyer
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await adminResolveDispute(d, 'resolved_released', 'Funds released to verified seller.');
                          await reloadAdmin();
                          notify('Dispute resolved: released to seller', 'success');
                        }}
                        className="px-3 py-1 rounded-lg bg-emerald-700 text-white font-semibold cursor-pointer"
                      >
                        Resolve: Release Seller
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-stone-900">Support Tickets ({tickets.length})</h3>
                {tickets.map((t) => (
                  <div key={t.id} className="bg-white border border-stone-200 rounded-xl p-4 space-y-2 text-xs">
                    <div className="flex justify-between font-semibold">
                      <span>{t.subject}</span>
                      <span className="uppercase">{t.status}</span>
                    </div>
                    <p className="text-stone-600">{t.message}</p>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const input = e.currentTarget.elements.namedItem('reply') as HTMLInputElement;
                        await adminUpdateSupportTicket(t, 'resolved', input.value);
                        input.value = '';
                        await reloadAdmin();
                        notify('Ticket replied & marked resolved', 'success');
                      }}
                      className="flex gap-2"
                    >
                      <input name="reply" type="text" placeholder="Reply & resolve ticket..." className="flex-1 px-2.5 py-1.5 border border-stone-200 rounded-lg text-xs" />
                      <button type="submit" className="px-3 py-1.5 rounded-lg bg-stone-900 text-white font-semibold cursor-pointer">
                        Resolve
                      </button>
                    </form>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'settings' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await adminSavePlatformSettings({
                    marketplaceName: settingsDraft.marketplaceName,
                    contactEmail: settingsDraft.contactEmail,
                    defaultCountry: 'NG',
                    defaultCurrency: 'NGN',
                    defaultCommissionBps: Number(settingsDraft.defaultCommissionBps),
                    requireSellerApproval: settingsDraft.requireSellerApproval,
                    requireProductModeration: settingsDraft.requireProductModeration,
                    paystackEnabled: settingsDraft.paystackEnabled,
                    flutterwaveEnabled: settingsDraft.flutterwaveEnabled
                  });
                  onDataMutated();
                  notify('Platform settings saved', 'success');
                }}
                className="lg:col-span-5 bg-white border border-stone-200 rounded-2xl p-6 space-y-4 h-fit"
              >
                <h3 className="text-sm font-semibold text-stone-900 flex items-center gap-2">
                  <Settings className="w-4 h-4" /> Platform Policies & Commission
                </h3>
                <div>
                  <label className="block text-xs text-stone-600 mb-1">Marketplace Name</label>
                  <input type="text" required value={settingsDraft.marketplaceName} onChange={(e) => setSettingsDraft({ ...settingsDraft, marketplaceName: e.target.value })} className="w-full px-3 py-2 border border-stone-200 rounded-lg text-sm" />
                </div>
                <div>
                  <label className="block text-xs text-stone-600 mb-1">Default Commission (bps, 850 = 8.5%)</label>
                  <input type="number" min={0} max={5000} value={settingsDraft.defaultCommissionBps} onChange={(e) => setSettingsDraft({ ...settingsDraft, defaultCommissionBps: Number(e.target.value) })} className="w-full px-3 py-2 border border-stone-200 rounded-lg text-sm" />
                </div>
                <label className="flex items-center gap-2 text-xs text-stone-700">
                  <input type="checkbox" checked={settingsDraft.requireSellerApproval} onChange={(e) => setSettingsDraft({ ...settingsDraft, requireSellerApproval: e.target.checked })} />
                  Require Admin KYC Approval for New Sellers
                </label>
                <label className="flex items-center gap-2 text-xs text-stone-700">
                  <input type="checkbox" checked={settingsDraft.requireProductModeration} onChange={(e) => setSettingsDraft({ ...settingsDraft, requireProductModeration: e.target.checked })} />
                  Require Product Moderation Before Publishing
                </label>
                <label className="flex items-center gap-2 text-xs text-stone-700">
                  <input type="checkbox" checked={settingsDraft.paystackEnabled} onChange={(e) => setSettingsDraft({ ...settingsDraft, paystackEnabled: e.target.checked })} />
                  Enable Paystack Gateway Option at Checkout
                </label>
                <label className="flex items-center gap-2 text-xs text-stone-700">
                  <input type="checkbox" checked={settingsDraft.flutterwaveEnabled} onChange={(e) => setSettingsDraft({ ...settingsDraft, flutterwaveEnabled: e.target.checked })} />
                  Enable Flutterwave Gateway Option at Checkout
                </label>
                <button type="submit" className="w-full py-2.5 rounded-lg bg-stone-900 text-white text-sm font-semibold cursor-pointer">
                  Save Settings
                </button>
              </form>

              <div className="lg:col-span-7 bg-white border border-stone-200 rounded-2xl p-6 space-y-3">
                <h3 className="text-sm font-semibold text-stone-900">Immutable Admin Audit Logs ({auditLogs.length})</h3>
                <div className="divide-y divide-stone-100 max-h-80 overflow-y-auto text-xs">
                  {auditLogs.map((log) => (
                    <div key={log.id} className="py-2.5 space-y-0.5">
                      <p className="font-semibold text-stone-900">
                        {log.action} · <span className="font-mono-num text-stone-500">{log.targetCollection}/{log.targetId}</span>
                      </p>
                      <p className="text-stone-600">{log.summary}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
