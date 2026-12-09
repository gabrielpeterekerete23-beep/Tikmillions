import React, { useEffect, useState } from 'react';
import {
  Package,
  Heart,
  MapPin,
  LifeBuoy,
  Bell,
  User as UserIcon,
  LogOut,
  Trash2,
  Plus,
  AlertTriangle,
  CheckCircle2,
  Truck
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  CountryConfig,
  DeliveryAddress,
  OrderDispute,
  ParentOrder,
  Product,
  SellerOrder,
  SupportTicket
} from '../../types/marketplace';
import {
  createOrderDispute,
  createSupportTicket,
  deleteUserAddress,
  fetchCustomerOrders,
  fetchUserAddresses,
  fetchUserSupportTickets,
  markNotificationRead,
  saveUserAddress,
  updateCustomerProfile
} from '../../services/marketplaceService';
import { formatMoneyFromKobo, NIGERIAN_STATES } from '../../lib/currency/countries';
import { resolveCatalogImageUrl } from '../../lib/media/catalogAssets';
import { AddressSchema, DisputeSchema, SupportTicketSchema } from '../../schemas/validation';
import { useCartStore } from '../../store/useCartStore';
import { useToast } from '../ui/Toast';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { db } from '../../lib/firebase/client';

interface CustomerDashboardProps {
  products: Product[];
  country: CountryConfig;
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product) => void;
  onToggleWishlist: (productId: string) => void;
  onOpenAuth: () => void;
}

type CustomerTab = 'orders' | 'wishlist' | 'addresses' | 'support' | 'notifications' | 'profile';

export const CustomerDashboard: React.FC<CustomerDashboardProps> = ({
  products,
  country,
  onSelectProduct,
  onQuickAdd,
  onToggleWishlist,
  onOpenAuth
}) => {
  const {
    firebaseUser,
    profile,
    privateProfile,
    notifications,
    logout,
    refreshUserState,
    resendVerification
  } = useAuth();
  const { wishlistIds } = useCartStore();
  const { notify } = useToast();

  const [tab, setTab] = useState<CustomerTab>('orders');
  const [orders, setOrders] = useState<ParentOrder[]>([]);
  const [sellerOrders, setSellerOrders] = useState<SellerOrder[]>([]);
  const [addresses, setAddresses] = useState<DeliveryAddress[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [disputes, setDisputes] = useState<OrderDispute[]>([]);
  const [loading, setLoading] = useState(true);

  // Address creation state
  const [showAddrForm, setShowAddrForm] = useState(false);
  const [addrForm, setAddrForm] = useState({
    fullName: '',
    phone: '',
    countryCode: 'NG',
    state: 'Lagos',
    lga: '',
    city: '',
    streetAddress: '',
    landmark: '',
    postalCode: '',
    deliveryInstructions: '',
    isDefault: false
  });

  // Support ticket state
  const [ticketForm, setTicketForm] = useState({
    orderId: '',
    subject: '',
    category: 'Order Delivery',
    message: ''
  });

  // Dispute modal state
  const [disputeTarget, setDisputeTarget] = useState<SellerOrder | null>(null);
  const [disputeReason, setDisputeReason] = useState('Item not delivered');
  const [disputeDescription, setDisputeDescription] = useState('');

  // Profile edit state
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');

  useEffect(() => {
    if (!firebaseUser) return;
    setDisplayName(profile?.displayName || '');
    setPhone(privateProfile?.phone || '');
    setLoading(true);
    Promise.all([
      fetchCustomerOrders(firebaseUser.uid),
      fetchUserAddresses(firebaseUser.uid),
      fetchUserSupportTickets(firebaseUser.uid),
      getDocs(query(collection(db, 'disputes'), where('customerId', '==', firebaseUser.uid), limit(30))).then(
        (s) => s.docs.map((d) => d.data() as OrderDispute)
      )
    ])
      .then(([ordRes, addrs, tkts, dsps]) => {
        setOrders(ordRes.orders);
        setSellerOrders(ordRes.sellerOrders);
        setAddresses(addrs);
        setTickets(tkts);
        setDisputes(dsps);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [firebaseUser, profile, privateProfile]);

  if (!firebaseUser) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-serif-display text-2xl font-semibold text-stone-900">
          Customer Account
        </h1>
        <p className="text-sm text-stone-600">Sign in to track orders, manage delivery addresses, and view wishlist items.</p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="px-6 py-2.5 rounded-xl bg-stone-900 text-white text-sm font-semibold cursor-pointer"
        >
          Sign In
        </button>
      </div>
    );
  }

  const wishlistProducts = products.filter((p) => wishlistIds.includes(p.id));

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = AddressSchema.safeParse(addrForm);
    if (!parsed.success) {
      notify(parsed.error.issues[0]?.message || 'Check address fields', 'error');
      return;
    }
    try {
      const saved = await saveUserAddress(firebaseUser.uid, parsed.data);
      setAddresses((prev) => [saved, ...prev]);
      setShowAddrForm(false);
      notify('Address saved', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save address', 'error');
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = SupportTicketSchema.safeParse(ticketForm);
    if (!parsed.success) {
      notify(parsed.error.issues[0]?.message || 'Complete ticket details', 'error');
      return;
    }
    try {
      const created = await createSupportTicket({
        userId: firebaseUser.uid,
        ...parsed.data
      });
      setTickets((prev) => [created, ...prev]);
      setTicketForm({ orderId: '', subject: '', category: 'Order Delivery', message: '' });
      notify('Support ticket submitted', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Ticket submission failed', 'error');
    }
  };

  const handleCreateDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeTarget) return;
    const parsed = DisputeSchema.safeParse({
      reason: disputeReason,
      description: disputeDescription
    });
    if (!parsed.success) {
      notify(parsed.error.issues[0]?.message || 'Describe your dispute', 'error');
      return;
    }
    try {
      const created = await createOrderDispute({
        orderId: disputeTarget.parentOrderId,
        sellerOrderId: disputeTarget.id,
        customerId: firebaseUser.uid,
        sellerOwnerId: disputeTarget.sellerOwnerId,
        reason: parsed.data.reason,
        description: parsed.data.description
      });
      setDisputes((prev) => [created, ...prev]);
      setDisputeTarget(null);
      setDisputeDescription('');
      notify('Dispute opened and routed to seller & admin arbitration', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to open dispute', 'error');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateCustomerProfile(firebaseUser.uid, {
        displayName,
        phone,
        preferredCountry: country.code,
        preferredCurrency: country.currency
      });
      await refreshUserState();
      notify('Profile updated', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  const tabs: { id: CustomerTab; label: string; icon: React.ReactNode }[] = [
    { id: 'orders', label: `Orders (${orders.length})`, icon: <Package className="w-4 h-4" /> },
    { id: 'wishlist', label: `Wishlist (${wishlistProducts.length})`, icon: <Heart className="w-4 h-4" /> },
    { id: 'addresses', label: `Addresses (${addresses.length})`, icon: <MapPin className="w-4 h-4" /> },
    { id: 'support', label: `Support & Disputes`, icon: <LifeBuoy className="w-4 h-4" /> },
    {
      id: 'notifications',
      label: `Alerts (${notifications.filter((n) => !n.isRead).length})`,
      icon: <Bell className="w-4 h-4" />
    },
    { id: 'profile', label: 'Profile', icon: <UserIcon className="w-4 h-4" /> }
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-200 pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-stone-500">
            Shopper Hub
          </p>
          <h1 className="font-serif-display text-2xl sm:text-3xl font-semibold text-stone-900">
            Welcome, {profile?.displayName || firebaseUser.email}
          </h1>
        </div>
        <button
          type="button"
          onClick={logout}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-stone-200 bg-white text-xs font-medium text-stone-700 hover:bg-stone-50 cursor-pointer self-start sm:self-auto"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>

      {!firebaseUser.emailVerified && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900">
          <span>Verify your email address to unlock checkout, seller applications, and order disputes.</span>
          <button
            type="button"
            onClick={async () => {
              await resendVerification();
              notify('Verification link sent', 'success');
            }}
            className="px-3 py-1.5 rounded-lg bg-amber-900 text-white font-medium cursor-pointer shrink-0"
          >
            Resend Email
          </button>
        </div>
      )}

      {/* Horizontal Tab Nav */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
              tab === t.id
                ? 'bg-stone-900 text-white'
                : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-50'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {tab === 'orders' && (
        <div className="space-y-4">
          {loading ? (
            <p className="text-sm text-stone-500">Loading your order history...</p>
          ) : orders.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center space-y-2">
              <p className="text-sm font-medium text-stone-800">No orders placed yet</p>
              <p className="text-xs text-stone-500">Orders you place with Paystack or Flutterwave appear here with per-vendor tracking.</p>
            </div>
          ) : (
            orders.map((ord) => {
              const subOrders = sellerOrders.filter((so) => so.parentOrderId === ord.id);
              return (
                <div key={ord.id} className="bg-white border border-stone-200 rounded-2xl overflow-hidden">
                  <div className="px-5 py-4 bg-stone-50 border-b border-stone-200 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="font-mono-num text-sm font-bold text-stone-900">
                        Order {ord.orderNumber}
                      </p>
                      <p className="text-xs text-stone-500">
                        {ord.paymentProvider.toUpperCase()} · {ord.paymentStatus.toUpperCase()} · {subOrders.length} vendor parcel(s)
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono-num text-base font-bold text-stone-900">
                        {formatMoneyFromKobo(ord.totalKobo, country)}
                      </p>
                      <p className="text-xs capitalize text-stone-600">
                        Status: {ord.overallStatus.replace(/_/g, ' ')}
                      </p>
                    </div>
                  </div>

                  <div className="divide-y divide-stone-100">
                    {subOrders.map((so) => (
                      <div key={so.id} className="p-5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs">
                            <span className="font-semibold text-stone-900">{so.sellerName}</span>{' '}
                            <span className="text-stone-400">·</span>{' '}
                            <span className="font-mono-num text-stone-600">{so.orderNumber}</span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-800 capitalize">
                              <Truck className="w-3.5 h-3.5 text-stone-500" />
                              {so.fulfillmentStatus.replace(/_/g, ' ')}
                            </span>
                            {so.paymentStatus === 'paid' && (
                              <button
                                type="button"
                                onClick={() => setDisputeTarget(so)}
                                className="text-xs text-red-700 hover:underline font-medium cursor-pointer"
                              >
                                Open Dispute
                              </button>
                            )}
                          </div>
                        </div>

                        {so.trackingNumber && (
                          <div className="text-xs bg-stone-50 border border-stone-200 rounded-lg px-3 py-2 text-stone-700">
                            Carrier: <span className="font-semibold">{so.carrierName || 'Dispatch Rider'}</span> · Tracking:{' '}
                            <span className="font-mono-num font-semibold">{so.trackingNumber}</span>
                            {so.estimatedDelivery ? ` · ETA: ${so.estimatedDelivery}` : ''}
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {so.items.map((it, idx) => (
                            <div key={idx} className="flex items-center gap-3 text-xs">
                              <img
                                src={resolveCatalogImageUrl(it.imageUrl)}
                                alt={it.productName}
                                className="w-12 h-12 rounded-lg object-cover border border-stone-200"
                              />
                              <div className="min-w-0">
                                <p className="font-medium text-stone-900 truncate">{it.productName}</p>
                                <p className="text-stone-500 font-mono-num">
                                  Qty {it.quantity} × {formatMoneyFromKobo(it.unitPriceKobo, country)}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {tab === 'wishlist' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {wishlistProducts.length === 0 ? (
            <div className="col-span-full bg-white border border-stone-200 rounded-2xl p-10 text-center text-sm text-stone-500">
              No saved wishlist items yet.
            </div>
          ) : (
            wishlistProducts.map((p) => (
              <div key={p.id} className="bg-white border border-stone-200 rounded-xl overflow-hidden flex flex-col">
                <button type="button" onClick={() => onSelectProduct(p)} className="aspect-[4/3] bg-stone-100 cursor-pointer">
                  <img src={resolveCatalogImageUrl(p.imageUrls[0])} alt={p.name} className="w-full h-full object-cover" />
                </button>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-stone-900 line-clamp-1">{p.name}</p>
                    <p className="font-mono-num text-sm font-bold text-stone-900 mt-1">
                      {formatMoneyFromKobo(p.priceKobo, country)}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => onQuickAdd(p)}
                      className="flex-1 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold cursor-pointer"
                    >
                      Move to Cart
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleWishlist(p.id)}
                      className="px-3 py-2 rounded-lg border border-stone-200 text-stone-600 hover:text-red-700 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'addresses' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="text-base font-semibold text-stone-900">Saved Delivery Addresses</h2>
            <button
              type="button"
              onClick={() => setShowAddrForm((v) => !v)}
              className="px-4 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Address
            </button>
          </div>

          {showAddrForm && (
            <form onSubmit={handleSaveAddress} className="bg-white border border-stone-200 rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                placeholder="Full Name"
                value={addrForm.fullName}
                onChange={(e) => setAddrForm({ ...addrForm, fullName: e.target.value })}
                className="px-3 py-2 border border-stone-200 rounded-lg text-sm"
              />
              <input
                type="tel"
                required
                placeholder="Phone Number (+234...)"
                value={addrForm.phone}
                onChange={(e) => setAddrForm({ ...addrForm, phone: e.target.value })}
                className="px-3 py-2 border border-stone-200 rounded-lg text-sm"
              />
              <select
                value={addrForm.state}
                onChange={(e) => setAddrForm({ ...addrForm, state: e.target.value })}
                className="px-3 py-2 border border-stone-200 rounded-lg text-sm"
              >
                {NIGERIAN_STATES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <input
                type="text"
                placeholder="LGA / District"
                value={addrForm.lga}
                onChange={(e) => setAddrForm({ ...addrForm, lga: e.target.value })}
                className="px-3 py-2 border border-stone-200 rounded-lg text-sm"
              />
              <input
                type="text"
                required
                placeholder="City / Area"
                value={addrForm.city}
                onChange={(e) => setAddrForm({ ...addrForm, city: e.target.value })}
                className="px-3 py-2 border border-stone-200 rounded-lg text-sm"
              />
              <input
                type="text"
                placeholder="Nearest Landmark"
                value={addrForm.landmark}
                onChange={(e) => setAddrForm({ ...addrForm, landmark: e.target.value })}
                className="px-3 py-2 border border-stone-200 rounded-lg text-sm"
              />
              <input
                type="text"
                required
                placeholder="Street Address"
                value={addrForm.streetAddress}
                onChange={(e) => setAddrForm({ ...addrForm, streetAddress: e.target.value })}
                className="sm:col-span-2 px-3 py-2 border border-stone-200 rounded-lg text-sm"
              />
              <div className="sm:col-span-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowAddrForm(false)} className="px-4 py-2 text-xs border border-stone-200 rounded-lg cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 text-xs bg-stone-900 text-white rounded-lg font-semibold cursor-pointer">
                  Save Address
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {addresses.map((a) => (
              <div key={a.id} className="bg-white border border-stone-200 rounded-xl p-4 flex justify-between gap-3">
                <div className="text-xs space-y-1">
                  <p className="font-semibold text-stone-900">{a.fullName} · {a.phone}</p>
                  <p className="text-stone-600">{a.streetAddress} {a.landmark ? `(${a.landmark})` : ''}</p>
                  <p className="text-stone-500">{[a.city, a.lga, a.state, a.countryCode].filter(Boolean).join(', ')}</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteUserAddress(firebaseUser.uid, a.id);
                    setAddresses((prev) => prev.filter((x) => x.id !== a.id));
                    notify('Address deleted', 'info');
                  }}
                  className="text-stone-400 hover:text-red-700 p-1 self-start cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'support' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleCreateTicket} className="lg:col-span-5 bg-white border border-stone-200 rounded-2xl p-5 space-y-3 h-fit">
            <h3 className="text-sm font-semibold text-stone-900">Open Support Ticket</h3>
            <input
              type="text"
              required
              placeholder="Subject"
              value={ticketForm.subject}
              onChange={(e) => setTicketForm({ ...ticketForm, subject: e.target.value })}
              className="w-full px-3 py-2 border border-stone-200 rounded-lg text-sm"
            />
            <select
              value={ticketForm.category}
              onChange={(e) => setTicketForm({ ...ticketForm, category: e.target.value })}
              className="w-full px-3 py-2 border border-stone-200 rounded-lg text-sm"
            >
              <option>Order Delivery</option>
              <option>Payment & Verification</option>
              <option>Seller Account</option>
              <option>Returns & Refunds</option>
            </select>
            <input
              type="text"
              placeholder="Order Reference (Optional)"
              value={ticketForm.orderId}
              onChange={(e) => setTicketForm({ ...ticketForm, orderId: e.target.value })}
              className="w-full px-3 py-2 border border-stone-200 rounded-lg text-sm"
            />
            <textarea
              rows={3}
              required
              placeholder="Describe how our team can help..."
              value={ticketForm.message}
              onChange={(e) => setTicketForm({ ...ticketForm, message: e.target.value })}
              className="w-full px-3 py-2 border border-stone-200 rounded-lg text-sm"
            />
            <button type="submit" className="w-full py-2.5 rounded-lg bg-stone-900 text-white text-sm font-semibold cursor-pointer">
              Submit Ticket
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            <h3 className="text-sm font-semibold text-stone-900">Your Support Tickets & Order Disputes</h3>
            {disputes.map((d) => (
              <div key={d.id} className="bg-white border border-amber-200 rounded-xl p-4 space-y-1.5 text-xs">
                <div className="flex justify-between font-semibold text-stone-900">
                  <span className="flex items-center gap-1.5 text-amber-800">
                    <AlertTriangle className="w-3.5 h-3.5" /> Dispute: {d.reason}
                  </span>
                  <span className="uppercase font-mono-num">{d.status}</span>
                </div>
                <p className="text-stone-600">{d.description}</p>
                {d.resolutionNote && (
                  <p className="text-emerald-800 bg-emerald-50 p-2 rounded-lg">Resolution: {d.resolutionNote}</p>
                )}
              </div>
            ))}
            {tickets.map((t) => (
              <div key={t.id} className="bg-white border border-stone-200 rounded-xl p-4 space-y-1.5 text-xs">
                <div className="flex justify-between font-semibold text-stone-900">
                  <span>{t.subject}</span>
                  <span className="uppercase font-mono-num text-stone-600">{t.status}</span>
                </div>
                <p className="text-stone-600">{t.message}</p>
                {t.responses?.map((r, i) => (
                  <div key={i} className="bg-stone-50 border border-stone-200 rounded-lg p-2 mt-1">
                    <span className="font-semibold uppercase text-[10px] text-stone-500">{r.authorRole}: </span>
                    <span>{r.text}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'notifications' && (
        <div className="space-y-2.5">
          {notifications.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center text-sm text-stone-500">
              No notifications yet.
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className={`bg-white border rounded-xl p-4 flex items-start justify-between gap-4 ${
                  n.isRead ? 'border-stone-200 opacity-75' : 'border-stone-900'
                }`}
              >
                <div className="text-xs space-y-1">
                  <p className="font-semibold text-stone-900">{n.title}</p>
                  <p className="text-stone-600">{n.message}</p>
                </div>
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={async () => {
                      await markNotificationRead(n.id);
                      await refreshUserState();
                    }}
                    className="text-xs text-stone-700 hover:text-stone-900 inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Mark read
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'profile' && (
        <form onSubmit={handleSaveProfile} className="max-w-lg bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-stone-900">Account Settings</h3>
          <div>
            <label className="block text-xs text-stone-600 mb-1">Display Name</label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-2 border border-stone-200 rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-stone-600 mb-1">Phone Number</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 border border-stone-200 rounded-lg text-sm"
            />
          </div>
          <div className="text-xs text-stone-500">
            Email: <span className="font-medium text-stone-800">{firebaseUser.email}</span> · Role:{' '}
            <span className="uppercase font-mono-num">{profile?.role || 'customer'}</span>
          </div>
          <button type="submit" className="px-5 py-2.5 rounded-lg bg-stone-900 text-white text-sm font-semibold cursor-pointer">
            Save Changes
          </button>
        </form>
      )}

      {/* Dispute Creation Modal */}
      {disputeTarget && (
        <div className="fixed inset-0 z-50 bg-stone-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateDispute}
            className="bg-white border border-stone-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl"
          >
            <h3 className="font-serif-display text-lg font-semibold text-stone-900">
              Open Order Dispute ({disputeTarget.orderNumber})
            </h3>
            <select
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
              className="w-full px-3 py-2 border border-stone-200 rounded-lg text-sm"
            >
              <option>Item not delivered</option>
              <option>Damaged or defective item</option>
              <option>Wrong variant or item shipped</option>
              <option>Request partial/full refund</option>
            </select>
            <textarea
              rows={4}
              required
              value={disputeDescription}
              onChange={(e) => setDisputeDescription(e.target.value)}
              placeholder="Explain what happened so the merchant and admin arbitration team can assist..."
              className="w-full px-3 py-2 border border-stone-200 rounded-lg text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDisputeTarget(null)}
                className="px-4 py-2 rounded-lg border border-stone-200 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-red-700 text-white text-xs font-semibold cursor-pointer"
              >
                Submit Dispute
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
