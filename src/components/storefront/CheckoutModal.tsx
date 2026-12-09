import React, { useEffect, useState } from 'react';
import {
  X,
  MapPin,
  CreditCard,
  ShieldCheck,
  CheckCircle2,
  Tag,
  Truck,
  AlertCircle
} from 'lucide-react';
import {
  CountryConfig,
  Coupon,
  DeliveryAddress,
  PaymentProvider,
  PlatformSettings,
  Product,
  Seller,
  SellerOrder
} from '../../types/marketplace';
import { useAuth } from '../../context/AuthContext';
import { useCartStore } from '../../store/useCartStore';
import {
  confirmDirectOrderBatch,
  createPendingMultiVendorOrders,
  fetchUserAddresses,
  finalizeVerifiedOrderBatch,
  saveUserAddress,
  validateCouponCode
} from '../../services/marketplaceService';
import { formatMoneyFromKobo, NIGERIAN_STATES } from '../../lib/currency/countries';
import { AddressSchema } from '../../schemas/validation';
import { useToast } from '../ui/Toast';

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenAuth: () => void;
  sellers: Seller[];
  products: Product[];
  country: CountryConfig;
  platformSettings: PlatformSettings;
  onOrderCompleted: () => void;
}

interface ShippingOption {
  id: string;
  label: string;
  eta: string;
  feeKobo: number;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  isOpen,
  onClose,
  onOpenAuth,
  sellers,
  products,
  country,
  platformSettings,
  onOrderCompleted
}) => {
  const { firebaseUser, profile, privateProfile } = useAuth();
  const { items, clearCart } = useCartStore();
  const { notify } = useToast();

  const [addresses, setAddresses] = useState<DeliveryAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>('');
  const [showNewAddressForm, setShowNewAddressForm] = useState(false);

  const [addrFullName, setAddrFullName] = useState('');
  const [addrPhone, setAddrPhone] = useState('');
  const [addrCountry, setAddrCountry] = useState('NG');
  const [addrState, setAddrState] = useState('Lagos');
  const [addrLga, setAddrLga] = useState('');
  const [addrCity, setAddrCity] = useState('');
  const [addrStreet, setAddrStreet] = useState('');
  const [addrLandmark, setAddrLandmark] = useState('');
  const [addrPostal, setAddrPostal] = useState('');
  const [addrInstructions, setAddrInstructions] = useState('');

  const [shippingOptions, setShippingOptions] = useState<ShippingOption[]>([]);
  const [selectedShippingId, setSelectedShippingId] = useState<string>('standard');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [checkoutMethod, setCheckoutMethod] = useState<'direct_pod' | 'paystack' | 'flutterwave'>(
    platformSettings.paystackEnabled === false && platformSettings.flutterwaveEnabled === false
      ? 'direct_pod'
      : 'paystack'
  );
  const provider: PaymentProvider = checkoutMethod === 'flutterwave' ? 'flutterwave' : 'paystack';

  const [submitting, setSubmitting] = useState(false);
  const [sandboxPrompt, setSandboxPrompt] = useState<{
    parentOrderId: string;
    orderNumber: string;
    reference: string;
    gatewaySignature: string;
    totalKobo: number;
    sellerOrders: SellerOrder[];
    notice: string;
    authorizationUrl: string | null;
  } | null>(null);

  const [receipt, setReceipt] = useState<{
    orderNumber: string;
    reference: string;
    totalKobo: number;
    sellerOrders: SellerOrder[];
  } | null>(null);

  useEffect(() => {
    if (!isOpen || !firebaseUser) return;
    setReceipt(null);
    setSandboxPrompt(null);
    setAddrFullName(profile?.displayName || '');
    setAddrPhone(privateProfile?.phone || '');
    fetchUserAddresses(firebaseUser.uid)
      .then((list) => {
        setAddresses(list);
        if (list.length > 0) {
          const def = list.find((a) => a.isDefault) || list[0];
          setSelectedAddressId(def.id);
          setShowNewAddressForm(false);
        } else {
          setShowNewAddressForm(true);
        }
      })
      .catch(() => {
        setShowNewAddressForm(true);
      });
  }, [isOpen, firebaseUser, profile, privateProfile]);

  const sellerCount = Math.max(1, new Set(items.map((i) => i.sellerId)).size);
  const subtotalKobo = items.reduce((acc, i) => acc + i.unitPriceKobo * i.quantity, 0);

  const selectedAddress = addresses.find((a) => a.id === selectedAddressId);
  const effectiveState = showNewAddressForm ? addrState : selectedAddress?.state || 'Lagos';
  const effectiveCountry = showNewAddressForm ? addrCountry : selectedAddress?.countryCode || 'NG';

  useEffect(() => {
    if (!isOpen) return;
    fetch('/api/shipping/rates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        countryCode: effectiveCountry,
        state: effectiveState,
        sellerCount,
        subtotalKobo
      })
    })
      .then((r) => r.json())
      .then((json: { options?: ShippingOption[] }) => {
        if (json.options && json.options.length > 0) {
          setShippingOptions(json.options);
        }
      })
      .catch(() => {
        setShippingOptions([
          {
            id: 'standard',
            label: 'Standard Marketplace Dispatch',
            eta: '3-5 business days',
            feeKobo: 250000 * sellerCount
          }
        ]);
      });
  }, [isOpen, effectiveCountry, effectiveState, sellerCount, subtotalKobo]);

  if (!isOpen) return null;

  const chosenShipping =
    shippingOptions.find((o) => o.id === selectedShippingId) ||
    shippingOptions[0] || { id: 'standard', label: 'Standard', eta: '3-5 days', feeKobo: 250000 * sellerCount };

  let discountKobo = 0;
  if (appliedCoupon) {
    discountKobo =
      appliedCoupon.type === 'percentage'
        ? Math.round((subtotalKobo * appliedCoupon.value) / 100)
        : appliedCoupon.value;
    if (appliedCoupon.maxDiscountKobo) {
      discountKobo = Math.min(discountKobo, appliedCoupon.maxDiscountKobo);
    }
  }
  const taxKobo = Math.round(((subtotalKobo - discountKobo) * country.taxRateBps) / 10000);
  const grandTotalKobo = Math.max(0, subtotalKobo + chosenShipping.feeKobo + taxKobo - discountKobo);

  const handleApplyCoupon = async () => {
    if (!couponInput.trim()) return;
    try {
      const coupon = await validateCouponCode(couponInput, subtotalKobo);
      setAppliedCoupon(coupon);
      notify(`Coupon ${coupon.code} applied`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Invalid coupon', 'error');
    }
  };

  const handleInitializeOrder = async () => {
    if (!firebaseUser) {
      onOpenAuth();
      return;
    }
    if (!firebaseUser.emailVerified) {
      notify('Verify your email address before checkout', 'error');
      onOpenAuth();
      return;
    }
    if (items.length === 0) return;

    setSubmitting(true);
    try {
      let deliveryAddr = selectedAddress;

      if (showNewAddressForm || !deliveryAddr) {
        const parsed = AddressSchema.safeParse({
          fullName: addrFullName,
          phone: addrPhone,
          countryCode: addrCountry,
          state: addrState,
          lga: addrLga,
          city: addrCity,
          streetAddress: addrStreet,
          landmark: addrLandmark,
          postalCode: addrPostal,
          deliveryInstructions: addrInstructions,
          isDefault: addresses.length === 0
        });
        if (!parsed.success) {
          notify(parsed.error.issues[0]?.message || 'Complete required address fields', 'error');
          setSubmitting(false);
          return;
        }
        deliveryAddr = await saveUserAddress(firebaseUser.uid, parsed.data);
        setAddresses((prev) => [deliveryAddr!, ...prev]);
        setSelectedAddressId(deliveryAddr.id);
        setShowNewAddressForm(false);
      }

      const sellersMap = new Map(sellers.map((s) => [s.id, s]));
      const { createdAt: _c, updatedAt: _u, ...cleanAddress } = deliveryAddr;

      const pendingOrder = await createPendingMultiVendorOrders({
        customerId: firebaseUser.uid,
        customerEmail: firebaseUser.email || privateProfile?.email || '',
        customerName: deliveryAddr.fullName,
        shippingAddress: cleanAddress,
        items,
        sellersMap,
        shippingKobo: chosenShipping.feeKobo,
        discountKobo,
        taxKobo,
        couponCode: appliedCoupon?.code,
        paymentProvider: provider,
        defaultCommissionBps: platformSettings.defaultCommissionBps
      });

      if (checkoutMethod === 'direct_pod') {
        const podRef = `POD-${pendingOrder.orderNumber}`;
        const productsMap = new Map(products.map((p) => [p.id, p]));
        await confirmDirectOrderBatch({
          parentOrderId: pendingOrder.parentOrderId,
          orderNumber: pendingOrder.orderNumber,
          customerId: firebaseUser.uid,
          reference: podRef,
          sellerOrders: pendingOrder.sellerOrders,
          productsMap
        });
        clearCart();
        setReceipt({
          orderNumber: pendingOrder.orderNumber,
          reference: podRef,
          totalKobo: pendingOrder.totalKobo,
          sellerOrders: pendingOrder.sellerOrders
        });
        onOrderCompleted();
        notify(`Order ${pendingOrder.orderNumber} confirmed (Pay on Delivery)`, 'success');
        return;
      }

      const idToken = await firebaseUser.getIdToken();
      const initRes = await fetch('/api/payments/initialize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`
        },
        body: JSON.stringify({
          orderId: pendingOrder.parentOrderId,
          email: firebaseUser.email || privateProfile?.email || 'customer@meridian.ng',
          amountKobo: pendingOrder.totalKobo,
          currency: 'NGN',
          provider
        })
      });

      const initData = await initRes.json();
      if (!initRes.ok) {
        throw new Error(initData.error || 'Unable to initialize payment gateway.');
      }

      setSandboxPrompt({
        parentOrderId: pendingOrder.parentOrderId,
        orderNumber: pendingOrder.orderNumber,
        reference: initData.reference,
        gatewaySignature: initData.gatewaySignature,
        totalKobo: pendingOrder.totalKobo,
        sellerOrders: pendingOrder.sellerOrders,
        notice:
          initData.notice ||
          `Gateway session ${initData.reference} initialized. Confirm payment verification after completing gateway checkout.`,
        authorizationUrl: initData.authorizationUrl || null
      });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Checkout initialization failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmAndVerifyPayment = async () => {
    if (!sandboxPrompt || !firebaseUser) return;
    setSubmitting(true);
    try {
      const idToken = await firebaseUser.getIdToken();
      const verifyRes = await fetch('/api/payments/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`
        },
        body: JSON.stringify({
          reference: sandboxPrompt.reference,
          orderId: sandboxPrompt.parentOrderId,
          provider,
          expectedAmountKobo: sandboxPrompt.totalKobo,
          expectedCurrency: 'NGN',
          sandboxConfirm: true,
          gatewaySignature: sandboxPrompt.gatewaySignature
        })
      });
      const verifyData = await verifyRes.json();
      if (!verifyRes.ok || !verifyData.verified) {
        throw new Error(verifyData.error || 'Payment verification rejected.');
      }

      const productsMap = new Map(products.map((p) => [p.id, p]));
      await finalizeVerifiedOrderBatch({
        parentOrderId: sandboxPrompt.parentOrderId,
        orderNumber: sandboxPrompt.orderNumber,
        customerId: firebaseUser.uid,
        provider,
        reference: sandboxPrompt.reference,
        amountKobo: sandboxPrompt.totalKobo,
        gatewaySignature: sandboxPrompt.gatewaySignature,
        sellerOrders: sandboxPrompt.sellerOrders,
        productsMap
      });

      clearCart();
      setReceipt({
        orderNumber: sandboxPrompt.orderNumber,
        reference: sandboxPrompt.reference,
        totalKobo: sandboxPrompt.totalKobo,
        sellerOrders: sandboxPrompt.sellerOrders
      });
      setSandboxPrompt(null);
      onOrderCompleted();
      notify(`Order ${sandboxPrompt.orderNumber} verified & paid`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Payment verification error', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs overflow-y-auto p-3 sm:p-6">
      <div className="max-w-4xl mx-auto bg-white border border-stone-200 rounded-2xl shadow-2xl overflow-hidden my-4">
        <div className="px-6 py-4 border-b border-stone-200 flex items-center justify-between bg-[#faf8f7]">
          <h2 className="font-serif-display text-xl font-semibold text-stone-900">
            Unified Multi-Vendor Checkout
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-200/60 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!firebaseUser ? (
          <div className="p-10 text-center space-y-4">
            <p className="text-base font-medium text-stone-900">Sign in to complete your order</p>
            <p className="text-sm text-stone-500 max-w-md mx-auto">
              Your cart items are preserved. Sign in or create a verified account to save delivery addresses and receive multi-vendor order tracking.
            </p>
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-6 py-2.5 rounded-xl bg-stone-900 text-white text-sm font-semibold hover:bg-stone-800 cursor-pointer"
            >
              Sign In / Create Account
            </button>
          </div>
        ) : receipt ? (
          <div className="p-8 space-y-6">
            <div className="flex items-start gap-3 text-emerald-700">
              <CheckCircle2 className="w-7 h-7 shrink-0" />
              <div>
                <h3 className="font-serif-display text-2xl font-semibold text-stone-900">
                  Order {receipt.orderNumber} Confirmed
                </h3>
                <p className="text-sm text-stone-600 mt-1">
                  Payment reference <span className="font-mono-num font-semibold">{receipt.reference}</span> verified.
                </p>
              </div>
            </div>

            <div className="bg-[#faf8f7] border border-stone-200 rounded-xl p-4 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                Split Vendor Fulfillments ({receipt.sellerOrders.length})
              </p>
              {receipt.sellerOrders.map((so) => (
                <div key={so.id} className="bg-white border border-stone-200 rounded-lg p-3 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-semibold text-stone-900">{so.sellerName}</p>
                    <p className="text-xs text-stone-500 font-mono-num">
                      Sub-order {so.orderNumber} · {so.items.length} item(s)
                    </p>
                  </div>
                  <span className="font-mono-num font-semibold text-stone-900">
                    {formatMoneyFromKobo(so.subtotalKobo, country)}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-2.5 rounded-xl bg-stone-900 text-white text-sm font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : sandboxPrompt ? (
          <div className="p-6 sm:p-8 space-y-5">
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">
                  {provider.toUpperCase()} Payment Verification ({sandboxPrompt.reference})
                </p>
                <p className="text-xs leading-relaxed">{sandboxPrompt.notice}</p>
              </div>
            </div>

            {sandboxPrompt.authorizationUrl && (
              <div className="p-4 rounded-xl border border-stone-200 bg-stone-50 flex items-center justify-between gap-3">
                <div className="text-xs text-stone-700">
                  Live gateway link ready. Complete checkout in the gateway tab, then click Verify & Finalize below.
                </div>
                <a
                  href={sandboxPrompt.authorizationUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-4 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold shrink-0"
                >
                  Open Gateway
                </a>
              </div>
            )}

            <div className="border border-stone-200 rounded-xl p-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-stone-600">Parent Order</span>
                <span className="font-mono-num font-semibold">{sandboxPrompt.orderNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-600">Settlement Total (NGN Base)</span>
                <span className="font-mono-num font-bold text-stone-900">
                  ₦{(sandboxPrompt.totalKobo / 100).toLocaleString('en-NG')}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setSandboxPrompt(null)}
                className="px-4 py-2.5 rounded-lg border border-stone-200 text-sm font-medium text-stone-700 cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmAndVerifyPayment}
                className="px-6 py-2.5 rounded-xl bg-emerald-700 text-white hover:bg-emerald-800 text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Verifying & Splitting Orders...' : 'Verify & Complete Order'}
              </button>
            </div>
          </div>
        ) : (
          <div className="p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7 space-y-6">
              {/* Step 1: Delivery Address */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-stone-900 flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-red-700" />
                    Delivery Destination
                  </h3>
                  {addresses.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowNewAddressForm((v) => !v)}
                      className="text-xs font-medium text-red-700 hover:underline cursor-pointer"
                    >
                      {showNewAddressForm ? 'Use Saved Address' : '+ Add New Address'}
                    </button>
                  )}
                </div>

                {!showNewAddressForm && addresses.length > 0 ? (
                  <div className="space-y-2">
                    {addresses.map((addr) => (
                      <label
                        key={addr.id}
                        className={`block p-3.5 rounded-xl border cursor-pointer transition-colors ${
                          selectedAddressId === addr.id
                            ? 'border-stone-900 bg-stone-50'
                            : 'border-stone-200 hover:border-stone-300'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <input
                            type="radio"
                            name="selectedAddress"
                            checked={selectedAddressId === addr.id}
                            onChange={() => setSelectedAddressId(addr.id)}
                            className="mt-1"
                          />
                          <div className="text-xs space-y-0.5">
                            <p className="font-semibold text-stone-900">
                              {addr.fullName} · {addr.phone}
                            </p>
                            <p className="text-stone-600">
                              {addr.streetAddress}
                              {addr.landmark ? ` (Near ${addr.landmark})` : ''}
                            </p>
                            <p className="text-stone-500">
                              {[addr.city, addr.lga, addr.state, addr.countryCode].filter(Boolean).join(', ')}
                            </p>
                          </div>
                        </div>
                      </label>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#faf8f7] border border-stone-200 rounded-xl p-4">
                    <div>
                      <label className="block text-xs text-stone-600 mb-1">Full Name *</label>
                      <input
                        type="text"
                        value={addrFullName}
                        onChange={(e) => setAddrFullName(e.target.value)}
                        className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-stone-600 mb-1">Phone Number *</label>
                      <input
                        type="tel"
                        value={addrPhone}
                        onChange={(e) => setAddrPhone(e.target.value)}
                        placeholder="+234 803 000 0000"
                        className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-stone-600 mb-1">Country *</label>
                      <select
                        value={addrCountry}
                        onChange={(e) => setAddrCountry(e.target.value)}
                        className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg text-sm"
                      >
                        <option value="NG">Nigeria</option>
                        <option value="GH">Ghana</option>
                        <option value="KE">Kenya</option>
                        <option value="ZA">South Africa</option>
                        <option value="US">United States</option>
                        <option value="GB">United Kingdom</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-stone-600 mb-1">State / Region *</label>
                      {addrCountry === 'NG' ? (
                        <select
                          value={addrState}
                          onChange={(e) => setAddrState(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg text-sm"
                        >
                          {NIGERIAN_STATES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={addrState}
                          onChange={(e) => setAddrState(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg text-sm"
                        />
                      )}
                    </div>
                    <div>
                      <label className="block text-xs text-stone-600 mb-1">LGA / District</label>
                      <input
                        type="text"
                        value={addrLga}
                        onChange={(e) => setAddrLga(e.target.value)}
                        placeholder="Eti-Osa"
                        className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-stone-600 mb-1">City / Area *</label>
                      <input
                        type="text"
                        value={addrCity}
                        onChange={(e) => setAddrCity(e.target.value)}
                        placeholder="Lekki Phase 1"
                        className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg text-sm"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs text-stone-600 mb-1">Street Address *</label>
                      <input
                        type="text"
                        value={addrStreet}
                        onChange={(e) => setAddrStreet(e.target.value)}
                        placeholder="14 Admiralty Way"
                        className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-stone-600 mb-1">Nearest Landmark (Recommended)</label>
                      <input
                        type="text"
                        value={addrLandmark}
                        onChange={(e) => setAddrLandmark(e.target.value)}
                        placeholder="Opposite Zenith Bank Roundabout"
                        className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-stone-600 mb-1">Postal Code (Optional)</label>
                      <input
                        type="text"
                        value={addrPostal}
                        onChange={(e) => setAddrPostal(e.target.value)}
                        className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg text-sm"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs text-stone-600 mb-1">Delivery Instructions</label>
                      <input
                        type="text"
                        value={addrInstructions}
                        onChange={(e) => setAddrInstructions(e.target.value)}
                        placeholder="Call on arrival at estate gate"
                        className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg text-sm"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Step 2: Shipping Option */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-stone-900 flex items-center gap-2">
                  <Truck className="w-4 h-4 text-stone-700" />
                  Shipping Speed ({sellerCount} vendor package{sellerCount > 1 ? 's' : ''})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {shippingOptions.map((opt) => (
                    <label
                      key={opt.id}
                      className={`p-3 rounded-xl border cursor-pointer flex items-start gap-2.5 ${
                        selectedShippingId === opt.id ? 'border-stone-900 bg-stone-50' : 'border-stone-200'
                      }`}
                    >
                      <input
                        type="radio"
                        name="shippingOpt"
                        checked={selectedShippingId === opt.id}
                        onChange={() => setSelectedShippingId(opt.id)}
                        className="mt-1"
                      />
                      <div className="text-xs flex-1">
                        <p className="font-semibold text-stone-900">{opt.label}</p>
                        <p className="text-stone-500">{opt.eta}</p>
                        <p className="font-mono-num font-semibold text-stone-900 mt-1">
                          {opt.feeKobo === 0 ? 'FREE' : formatMoneyFromKobo(opt.feeKobo, country)}
                        </p>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {/* Step 3: Payment Option (Online Gateways Optional) */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-stone-900 flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-stone-700" />
                  Payment Method
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => setCheckoutMethod('direct_pod')}
                    className={`p-3.5 rounded-xl border text-left cursor-pointer ${
                      checkoutMethod === 'direct_pod'
                        ? 'border-stone-900 bg-stone-50'
                        : 'border-stone-200 hover:border-stone-300'
                    }`}
                  >
                    <p className="text-sm font-semibold text-stone-900">Pay on Delivery</p>
                    <p className="text-xs text-stone-500 mt-0.5">Confirm order directly now</p>
                  </button>
                  {platformSettings.paystackEnabled !== false && (
                    <button
                      type="button"
                      onClick={() => setCheckoutMethod('paystack')}
                      className={`p-3.5 rounded-xl border text-left cursor-pointer ${
                        checkoutMethod === 'paystack'
                          ? 'border-stone-900 bg-stone-50'
                          : 'border-stone-200 hover:border-stone-300'
                      }`}
                    >
                      <p className="text-sm font-semibold text-stone-900">Paystack</p>
                      <p className="text-xs text-stone-500 mt-0.5">Cards, Transfer, USSD (Sandbox/Live)</p>
                    </button>
                  )}
                  {platformSettings.flutterwaveEnabled !== false && (
                    <button
                      type="button"
                      onClick={() => setCheckoutMethod('flutterwave')}
                      className={`p-3.5 rounded-xl border text-left cursor-pointer ${
                        checkoutMethod === 'flutterwave'
                          ? 'border-stone-900 bg-stone-50'
                          : 'border-stone-200 hover:border-stone-300'
                      }`}
                    >
                      <p className="text-sm font-semibold text-stone-900">Flutterwave</p>
                      <p className="text-xs text-stone-500 mt-0.5">Local & Global Cards (Sandbox/Live)</p>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Right Column Summary */}
            <div className="lg:col-span-5 bg-[#faf8f7] border border-stone-200 rounded-xl p-5 space-y-4 h-fit">
              <h3 className="font-serif-display text-lg font-semibold text-stone-900">Order Summary</h3>

              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {items.map((it) => (
                  <div key={it.id} className="flex justify-between text-xs gap-2">
                    <span className="text-stone-700 truncate">
                      {it.quantity}× {it.productName}
                    </span>
                    <span className="font-mono-num text-stone-900 shrink-0">
                      {formatMoneyFromKobo(it.unitPriceKobo * it.quantity, country)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex gap-2 pt-2 border-t border-stone-200">
                <div className="relative flex-1">
                  <Tag className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value)}
                    placeholder="Coupon (e.g. WELCOME10)"
                    className="w-full pl-8 pr-2.5 py-1.5 bg-white border border-stone-200 rounded-lg text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleApplyCoupon}
                  className="px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-xs font-medium hover:bg-stone-50 cursor-pointer"
                >
                  Apply
                </button>
              </div>

              <div className="space-y-2 text-xs pt-2 border-t border-stone-200">
                <div className="flex justify-between text-stone-600">
                  <span>Items Subtotal</span>
                  <span className="font-mono-num">{formatMoneyFromKobo(subtotalKobo, country)}</span>
                </div>
                <div className="flex justify-between text-stone-600">
                  <span>Multi-Vendor Shipping</span>
                  <span className="font-mono-num">{formatMoneyFromKobo(chosenShipping.feeKobo, country)}</span>
                </div>
                {discountKobo > 0 && (
                  <div className="flex justify-between text-emerald-700 font-medium">
                    <span>Discount ({appliedCoupon?.code})</span>
                    <span className="font-mono-num">-{formatMoneyFromKobo(discountKobo, country)}</span>
                  </div>
                )}
                <div className="flex justify-between text-stone-600">
                  <span>Estimated VAT / Tax ({(country.taxRateBps / 100).toFixed(1)}%)</span>
                  <span className="font-mono-num">{formatMoneyFromKobo(taxKobo, country)}</span>
                </div>
                <div className="flex justify-between text-base font-bold text-stone-900 pt-2 border-t border-stone-200">
                  <span>Total</span>
                  <span className="font-mono-num">{formatMoneyFromKobo(grandTotalKobo, country)}</span>
                </div>
                {country.currency !== 'NGN' && (
                  <p className="text-[11px] text-stone-500">
                    Gateway charges base NGN settlement total: ₦{(grandTotalKobo / 100).toLocaleString('en-NG')}
                  </p>
                )}
              </div>

              <button
                type="button"
                disabled={submitting || items.length === 0}
                onClick={handleInitializeOrder}
                className="w-full py-3 rounded-xl bg-stone-900 text-white hover:bg-red-800 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                {submitting
                  ? 'Processing Order...'
                  : checkoutMethod === 'direct_pod'
                  ? 'Place Order (Pay on Delivery)'
                  : `Pay with ${provider === 'paystack' ? 'Paystack' : 'Flutterwave'}`}
              </button>

              <p className="text-[11px] text-stone-500 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                Orders automatically split per merchant after server-side payment verification.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
