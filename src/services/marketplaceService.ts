import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  writeBatch,
  serverTimestamp
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import {
  db,
  storage,
  auth,
  handleFirestoreError,
  OperationType,
  BOOTSTRAP_ADMIN_EMAIL
} from '../lib/firebase/client';
import {
  MarketplaceUser,
  UserPrivateProfile,
  DeliveryAddress,
  Product,
  Category,
  SellerApplication,
  Seller,
  ParentOrder,
  SellerOrder,
  LedgerTransaction,
  PayoutRequest,
  ProductReview,
  Coupon,
  Promotion,
  MarketplaceNotification,
  SupportTicket,
  OrderDispute,
  PlatformSettings,
  CountryConfig,
  CartItem,
  PaymentProvider,
  AuditLog,
  FulfillmentStatus,
  UserRole,
  UserStatus
} from '../types/marketplace';
import { DEFAULT_COUNTRIES } from '../lib/currency/countries';
import { sanitizeSlug } from '../schemas/validation';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

// ---------------------------------------------------------------------------
// File Uploads to Firebase Storage
// ---------------------------------------------------------------------------
export async function uploadMarketplaceFile(
  folder: 'products' | 'stores' | 'reviews' | 'seller-kyc' | 'disputes',
  ownerUid: string,
  file: File
): Promise<string> {
  const maxBytes = folder === 'seller-kyc' || folder === 'disputes' ? 10 * 1024 * 1024 : 5 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error(`File exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))}MB).`);
  }
  const safeName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const storageRef = ref(storage, `${folder}/${ownerUid}/${safeName}`);
  await uploadBytes(storageRef, file);
  return getDownloadURL(storageRef);
}

// ---------------------------------------------------------------------------
// User Profiles & Addresses
// ---------------------------------------------------------------------------
export async function syncUserProfileOnLogin(firebaseUser: {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
}): Promise<{ user: MarketplaceUser; privateProfile: UserPrivateProfile; isAdminUser: boolean }> {
  const userRef = doc(db, 'users', firebaseUser.uid);
  const privateRef = doc(db, 'users', firebaseUser.uid, 'private', 'profile');
  const adminRef = doc(db, 'admins', firebaseUser.uid);

  let userData: MarketplaceUser;
  let privateData: UserPrivateProfile;
  let isAdminUser = false;

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      userData = {
        uid: firebaseUser.uid,
        displayName: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Customer',
        photoURL: firebaseUser.photoURL || '',
        role: 'customer',
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      await setDoc(userRef, userData);
    } else {
      userData = snap.data() as MarketplaceUser;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}`);
  }

  try {
    const privSnap = await getDoc(privateRef);
    if (!privSnap.exists()) {
      privateData = {
        uid: firebaseUser.uid,
        email: firebaseUser.email || '',
        preferredCountry: 'NG',
        preferredCurrency: 'NGN',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      await setDoc(privateRef, privateData);
    } else {
      privateData = privSnap.data() as UserPrivateProfile;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}/private/profile`);
  }

  // Determine admin status
  if (
    firebaseUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase() &&
    firebaseUser.emailVerified
  ) {
    isAdminUser = true;
    try {
      const admSnap = await getDoc(adminRef);
      if (!admSnap.exists()) {
        await setDoc(adminRef, {
          uid: firebaseUser.uid,
          email: firebaseUser.email,
          role: 'super_admin',
          createdAt: serverTimestamp()
        });
      }
      if (userData!.role !== 'super_admin') {
        await updateDoc(userRef, { role: 'super_admin', updatedAt: serverTimestamp() });
        userData!.role = 'super_admin';
      }
    } catch {
      // Ignore if rules block unverified
    }
  } else {
    try {
      const admSnap = await getDoc(adminRef);
      isAdminUser = admSnap.exists();
    } catch {
      isAdminUser = false;
    }
  }

  return { user: userData!, privateProfile: privateData!, isAdminUser };
}

export async function updateCustomerProfile(
  uid: string,
  updates: { displayName?: string; phone?: string; preferredCountry?: string; preferredCurrency?: string }
): Promise<void> {
  try {
    const batch = writeBatch(db);
    if (updates.displayName) {
      batch.update(doc(db, 'users', uid), {
        displayName: updates.displayName.trim(),
        updatedAt: serverTimestamp()
      });
    }
    const privPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.phone !== undefined) privPatch.phone = updates.phone.trim();
    if (updates.preferredCountry) privPatch.preferredCountry = updates.preferredCountry;
    if (updates.preferredCurrency) privPatch.preferredCurrency = updates.preferredCurrency;
    batch.update(doc(db, 'users', uid, 'private', 'profile'), privPatch);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function fetchUserAddresses(uid: string): Promise<DeliveryAddress[]> {
  const path = `users/${uid}/addresses`;
  try {
    const snap = await getDocs(query(collection(db, path), limit(25)));
    return snap.docs.map((d) => d.data() as DeliveryAddress);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveUserAddress(
  uid: string,
  input: Omit<DeliveryAddress, 'id' | 'userId' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<DeliveryAddress> {
  const id = existingId || makeId('addr');
  const path = `users/${uid}/addresses/${id}`;
  try {
    const payload: Record<string, unknown> = {
      ...input,
      id,
      userId: uid,
      updatedAt: serverTimestamp()
    };
    if (existingId) {
      await updateDoc(doc(db, 'users', uid, 'addresses', id), payload);
    } else {
      payload.createdAt = serverTimestamp();
      await setDoc(doc(db, 'users', uid, 'addresses', id), payload);
    }
    if (input.isDefault) {
      await updateDoc(doc(db, 'users', uid, 'private', 'profile'), {
        defaultAddressId: id,
        updatedAt: serverTimestamp()
      });
    }
    return { ...input, id, userId: uid, createdAt: new Date(), updatedAt: new Date() };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteUserAddress(uid: string, addressId: string): Promise<void> {
  const path = `users/${uid}/addresses/${addressId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'addresses', addressId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Wishlist & Persisted Cart Sync
// ---------------------------------------------------------------------------
export async function fetchUserWishlistIds(uid: string): Promise<string[]> {
  const path = `users/${uid}/wishlist`;
  try {
    const snap = await getDocs(query(collection(db, path), limit(50)));
    return snap.docs.map((d) => d.id);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function toggleWishlistInFirestore(
  uid: string,
  productId: string,
  currentlySaved: boolean
): Promise<void> {
  const path = `users/${uid}/wishlist/${productId}`;
  try {
    if (currentlySaved) {
      await deleteDoc(doc(db, 'users', uid, 'wishlist', productId));
    } else {
      await setDoc(doc(db, 'users', uid, 'wishlist', productId), {
        productId,
        userId: uid,
        addedAt: serverTimestamp()
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function mergeCartWithFirestore(uid: string, localItems: CartItem[]): Promise<void> {
  if (!localItems.length) return;
  try {
    const batch = writeBatch(db);
    for (const item of localItems.slice(0, 25)) {
      const refDoc = doc(db, 'users', uid, 'cart', item.id);
      batch.set(
        refDoc,
        {
          id: item.id,
          userId: uid,
          productId: item.productId,
          sellerId: item.sellerId,
          ...(item.variantSku ? { variantSku: item.variantSku } : {}),
          ...(item.variantLabel ? { variantLabel: item.variantLabel } : {}),
          quantity: item.quantity,
          addedAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
    }
    await batch.commit();
  } catch (err) {
    console.warn('Cart cloud sync skipped:', err);
  }
}

// ---------------------------------------------------------------------------
// Public Storefront Queries (Bounded)
// ---------------------------------------------------------------------------
export async function fetchPlatformSettings(): Promise<PlatformSettings> {
  try {
    const snap = await getDoc(doc(db, 'platformSettings', 'global'));
    if (snap.exists()) return snap.data() as PlatformSettings;
  } catch (err) {
    console.warn('Defaulting platform settings:', err);
  }
  return {
    marketplaceName: 'Meridian Marketplace',
    contactEmail: 'support@meridianmarketplace.ng',
    defaultCountry: 'NG',
    defaultCurrency: 'NGN',
    defaultCommissionBps: 850, // 8.5%
    requireSellerApproval: true,
    requireProductModeration: true,
    paystackEnabled: true,
    flutterwaveEnabled: true,
    updatedAt: new Date().toISOString()
  };
}

export async function fetchActiveCategories(): Promise<Category[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'categories'), where('isActive', '==', true), limit(50))
    );
    return snap.docs
      .map((d) => d.data() as Category)
      .sort((a, b) => a.displayOrder - b.displayOrder);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'categories');
  }
}

export async function fetchActiveProducts(): Promise<Product[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'products'), where('status', '==', 'active'), limit(50))
    );
    return snap.docs.map((d) => d.data() as Product);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'products');
  }
}

export async function fetchActiveSellers(): Promise<Seller[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'sellers'), where('status', '==', 'active'), limit(40))
    );
    return snap.docs.map((d) => d.data() as Seller);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'sellers');
  }
}

export async function fetchActivePromotions(): Promise<Promotion[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'promotions'), where('isActive', '==', true), limit(20))
    );
    return snap.docs
      .map((d) => d.data() as Promotion)
      .sort((a, b) => a.displayOrder - b.displayOrder);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'promotions');
  }
}

export async function fetchCountries(): Promise<CountryConfig[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'countries'), where('isActive', '==', true), limit(20))
    );
    if (!snap.empty) return snap.docs.map((d) => d.data() as CountryConfig);
  } catch {
    // fallback to DEFAULT_COUNTRIES
  }
  return DEFAULT_COUNTRIES;
}

export async function fetchProductReviews(productId: string): Promise<ProductReview[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'reviews'),
        where('productId', '==', productId),
        where('status', '==', 'published'),
        limit(30)
      )
    );
    return snap.docs.map((d) => d.data() as ProductReview);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'reviews');
  }
}

export async function validateCouponCode(code: string, subtotalKobo: number): Promise<Coupon> {
  const normalized = code.trim().toUpperCase();
  const snap = await getDocs(
    query(
      collection(db, 'coupons'),
      where('isActive', '==', true),
      where('code', '==', normalized),
      limit(1)
    )
  );
  if (snap.empty) {
    throw new Error('Coupon code not found or inactive.');
  }
  const coupon = snap.docs[0].data() as Coupon;
  if (subtotalKobo < coupon.minOrderKobo) {
    throw new Error(`Minimum order amount of ${(coupon.minOrderKobo / 100).toLocaleString()} required.`);
  }
  if (coupon.usageLimit && (coupon.usedCount || 0) >= coupon.usageLimit) {
    throw new Error('This coupon has reached its usage limit.');
  }
  return coupon;
}

export async function subscribeNewsletter(email: string): Promise<void> {
  const id = makeId('sub');
  try {
    await setDoc(doc(db, 'newsletterSubscribers', id), {
      email: email.trim().toLowerCase(),
      createdAt: serverTimestamp()
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `newsletterSubscribers/${id}`);
  }
}

// ---------------------------------------------------------------------------
// Multi-Vendor Checkout, Payment Verification & Order Splitting
// ---------------------------------------------------------------------------
export async function createPendingMultiVendorOrders(params: {
  customerId: string;
  customerEmail: string;
  customerName: string;
  shippingAddress: Omit<DeliveryAddress, 'createdAt' | 'updatedAt'>;
  items: CartItem[];
  sellersMap: Map<string, Seller>;
  shippingKobo: number;
  discountKobo: number;
  taxKobo: number;
  couponCode?: string;
  paymentProvider: PaymentProvider;
  defaultCommissionBps: number;
}): Promise<{
  parentOrderId: string;
  orderNumber: string;
  totalKobo: number;
  sellerOrders: SellerOrder[];
}> {
  const parentOrderId = makeId('ord');
  const orderNumber = `MRD-${Date.now().toString(36).toUpperCase().slice(-6)}`;

  // Group cart items by sellerId
  const groups = new Map<string, CartItem[]>();
  for (const item of params.items) {
    const arr = groups.get(item.sellerId) || [];
    arr.push(item);
    groups.set(item.sellerId, arr);
  }

  const batch = writeBatch(db);
  const sellerOrderIds: string[] = [];
  const createdSellerOrders: SellerOrder[] = [];
  const sellerCount = Math.max(1, groups.size);
  const shippingPerSeller = Math.floor(params.shippingKobo / sellerCount);
  let subtotalKobo = 0;
  let itemCount = 0;

  let idx = 0;
  for (const [sellerId, sellerItems] of groups.entries()) {
    idx += 1;
    const sellerOrderId = makeId('sord');
    sellerOrderIds.push(sellerOrderId);
    const seller = params.sellersMap.get(sellerId);
    const sellerOwnerId = sellerItems[0].sellerOwnerId;
    const sellerName = seller?.storeName || sellerItems[0].sellerName;
    const commissionBps = seller?.commissionRateBps ?? params.defaultCommissionBps;

    const lineItems = sellerItems.map((it) => {
      const lineTotal = it.unitPriceKobo * it.quantity;
      subtotalKobo += lineTotal;
      itemCount += it.quantity;
      return {
        productId: it.productId,
        productName: it.productName,
        sku: it.variantSku || it.productId,
        ...(it.variantLabel ? { variantLabel: it.variantLabel } : {}),
        imageUrl: it.imageUrl,
        quantity: it.quantity,
        unitPriceKobo: it.unitPriceKobo,
        lineTotalKobo: lineTotal
      };
    });

    const vendorSubtotal = lineItems.reduce((acc, l) => acc + l.lineTotalKobo, 0);
    const commissionKobo = Math.round((vendorSubtotal * commissionBps) / 10000);
    const netEarningsKobo = Math.max(0, vendorSubtotal - commissionKobo);

    const sellerOrderPayload: SellerOrder = {
      id: sellerOrderId,
      parentOrderId,
      orderNumber: `${orderNumber}-S${idx}`,
      customerId: params.customerId,
      sellerId,
      sellerOwnerId,
      sellerName,
      shippingAddress: params.shippingAddress,
      items: lineItems,
      currency: 'NGN',
      subtotalKobo: vendorSubtotal,
      shippingAllocationKobo: shippingPerSeller,
      commissionKobo,
      netEarningsKobo,
      paymentStatus: 'pending',
      fulfillmentStatus: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    createdSellerOrders.push(sellerOrderPayload);
    batch.set(doc(db, 'sellerOrders', sellerOrderId), sellerOrderPayload);
  }

  const totalKobo = Math.max(0, subtotalKobo + params.shippingKobo + params.taxKobo - params.discountKobo);

  const parentOrderPayload: ParentOrder = {
    id: parentOrderId,
    orderNumber,
    customerId: params.customerId,
    customerEmail: params.customerEmail,
    customerName: params.customerName,
    shippingAddress: params.shippingAddress,
    currency: 'NGN',
    subtotalKobo,
    shippingKobo: params.shippingKobo,
    discountKobo: params.discountKobo,
    taxKobo: params.taxKobo,
    totalKobo,
    ...(params.couponCode ? { couponCode: params.couponCode } : {}),
    paymentProvider: params.paymentProvider,
    paymentStatus: 'pending',
    overallStatus: 'pending_payment',
    sellerOrderIds,
    itemCount,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  batch.set(doc(db, 'orders', parentOrderId), parentOrderPayload);

  try {
    await batch.commit();
    return {
      parentOrderId,
      orderNumber,
      totalKobo,
      sellerOrders: createdSellerOrders
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `orders/${parentOrderId}`);
  }
}

export async function finalizeVerifiedOrderBatch(params: {
  parentOrderId: string;
  orderNumber: string;
  customerId: string;
  provider: PaymentProvider;
  reference: string;
  amountKobo: number;
  gatewaySignature?: string;
  sellerOrders: SellerOrder[];
  productsMap: Map<string, Product>;
}): Promise<void> {
  const batch = writeBatch(db);
  const paymentId = makeId('pay');

  // 1. Update Parent Order
  batch.update(doc(db, 'orders', params.parentOrderId), {
    paymentReference: params.reference,
    paymentStatus: 'paid',
    overallStatus: 'processing',
    updatedAt: serverTimestamp()
  });

  // 2. Payment Verification Record
  batch.set(doc(db, 'payments', paymentId), {
    id: paymentId,
    orderId: params.parentOrderId,
    customerId: params.customerId,
    provider: params.provider,
    reference: params.reference,
    amountKobo: params.amountKobo,
    currency: 'NGN',
    status: 'verified',
    ...(params.gatewaySignature ? { gatewaySignature: params.gatewaySignature } : {}),
    createdAt: serverTimestamp()
  });

  // 3. Immutable Customer Payment Ledger Entry
  const custTxId = makeId('ltx');
  batch.set(doc(db, 'ledgerTransactions', custTxId), {
    id: custTxId,
    orderId: params.parentOrderId,
    type: 'customer_payment',
    amountKobo: params.amountKobo,
    currency: 'NGN',
    description: `Payment ${params.reference} verified for order ${params.orderNumber}`,
    createdAt: serverTimestamp()
  });

  // 4. Update each Seller Order, Create Ledger Splits, Notify Sellers, Deduct Stock
  const productQuantities = new Map<string, number>();
  for (const so of params.sellerOrders) {
    batch.update(doc(db, 'sellerOrders', so.id), {
      paymentStatus: 'paid',
      fulfillmentStatus: 'processing',
      updatedAt: serverTimestamp()
    });

    const grossId = makeId('ltx');
    batch.set(doc(db, 'ledgerTransactions', grossId), {
      id: grossId,
      orderId: params.parentOrderId,
      sellerOrderId: so.id,
      sellerId: so.sellerId,
      sellerOwnerId: so.sellerOwnerId,
      type: 'seller_gross_sale',
      amountKobo: so.subtotalKobo,
      currency: 'NGN',
      description: `Gross sale for ${so.orderNumber}`,
      createdAt: serverTimestamp()
    });

    const commId = makeId('ltx');
    batch.set(doc(db, 'ledgerTransactions', commId), {
      id: commId,
      orderId: params.parentOrderId,
      sellerOrderId: so.id,
      sellerId: so.sellerId,
      sellerOwnerId: so.sellerOwnerId,
      type: 'platform_commission',
      amountKobo: so.commissionKobo,
      currency: 'NGN',
      description: `Marketplace commission for ${so.orderNumber}`,
      createdAt: serverTimestamp()
    });

    const netId = makeId('ltx');
    batch.set(doc(db, 'ledgerTransactions', netId), {
      id: netId,
      orderId: params.parentOrderId,
      sellerOrderId: so.id,
      sellerId: so.sellerId,
      sellerOwnerId: so.sellerOwnerId,
      type: 'net_seller_earning',
      amountKobo: so.netEarningsKobo,
      currency: 'NGN',
      description: `Net seller settlement pending for ${so.orderNumber}`,
      createdAt: serverTimestamp()
    });

    const sellerNotifId = makeId('ntf');
    batch.set(doc(db, 'notifications', sellerNotifId), {
      id: sellerNotifId,
      recipientId: so.sellerOwnerId,
      title: `New Paid Order ${so.orderNumber}`,
      message: `Received ${so.items.length} item(s). Ready for processing and dispatch.`,
      type: 'order',
      isRead: false,
      createdAt: serverTimestamp()
    });

    for (const item of so.items) {
      productQuantities.set(item.productId, (productQuantities.get(item.productId) || 0) + item.quantity);
    }
  }

  for (const [productId, qty] of productQuantities.entries()) {
    const prod = params.productsMap.get(productId);
    if (prod && prod.stock > 0) {
      const nextStock = Math.max(0, prod.stock - qty);
      if (nextStock < prod.stock) {
        batch.update(doc(db, 'products', productId), {
          stock: nextStock,
          salesCount: (prod.salesCount || 0) + qty,
          lastOrderId: params.parentOrderId,
          updatedAt: serverTimestamp()
        });
      }
    }
  }

  // 5. Notify Customer
  const custNotifId = makeId('ntf');
  batch.set(doc(db, 'notifications', custNotifId), {
    id: custNotifId,
    recipientId: params.customerId,
    title: `Order ${params.orderNumber} Confirmed`,
    message: `Payment ${params.reference} confirmed. ${params.sellerOrders.length} vendor(s) preparing your shipment.`,
    type: 'payment',
    isRead: false,
    createdAt: serverTimestamp()
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `orders/${params.parentOrderId}`);
  }
}

export async function confirmDirectOrderBatch(params: {
  parentOrderId: string;
  orderNumber: string;
  customerId: string;
  reference: string;
  sellerOrders: SellerOrder[];
  productsMap: Map<string, Product>;
}): Promise<void> {
  const batch = writeBatch(db);

  batch.update(doc(db, 'orders', params.parentOrderId), {
    paymentReference: params.reference,
    overallStatus: 'processing',
    updatedAt: serverTimestamp()
  });

  const productQuantities = new Map<string, number>();
  for (const so of params.sellerOrders) {
    batch.update(doc(db, 'sellerOrders', so.id), {
      fulfillmentStatus: 'processing',
      updatedAt: serverTimestamp()
    });

    const sellerNotifId = makeId('ntf');
    batch.set(doc(db, 'notifications', sellerNotifId), {
      id: sellerNotifId,
      recipientId: so.sellerOwnerId,
      title: `New Pay-on-Delivery Order ${so.orderNumber}`,
      message: `Received ${so.items.length} item(s). Ready for processing and dispatch.`,
      type: 'order',
      isRead: false,
      createdAt: serverTimestamp()
    });

    for (const item of so.items) {
      productQuantities.set(item.productId, (productQuantities.get(item.productId) || 0) + item.quantity);
    }
  }

  for (const [productId, qty] of productQuantities.entries()) {
    const prod = params.productsMap.get(productId);
    if (prod && prod.stock > 0) {
      const nextStock = Math.max(0, prod.stock - qty);
      if (nextStock < prod.stock) {
        batch.update(doc(db, 'products', productId), {
          stock: nextStock,
          salesCount: (prod.salesCount || 0) + qty,
          lastOrderId: params.parentOrderId,
          updatedAt: serverTimestamp()
        });
      }
    }
  }

  const custNotifId = makeId('ntf');
  batch.set(doc(db, 'notifications', custNotifId), {
    id: custNotifId,
    recipientId: params.customerId,
    title: `Order ${params.orderNumber} Confirmed`,
    message: `Reference ${params.reference} confirmed for Pay on Delivery. ${params.sellerOrders.length} vendor(s) preparing your shipment.`,
    type: 'order',
    isRead: false,
    createdAt: serverTimestamp()
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `orders/${params.parentOrderId}`);
  }
}

// ---------------------------------------------------------------------------
// Customer Orders, Reviews, Tickets & Disputes
// ---------------------------------------------------------------------------
export async function fetchCustomerOrders(uid: string): Promise<{
  orders: ParentOrder[];
  sellerOrders: SellerOrder[];
}> {
  try {
    const [ordSnap, soSnap] = await Promise.all([
      getDocs(query(collection(db, 'orders'), where('customerId', '==', uid), limit(50))),
      getDocs(query(collection(db, 'sellerOrders'), where('customerId', '==', uid), limit(100)))
    ]);
    return {
      orders: ordSnap.docs.map((d) => d.data() as ParentOrder),
      sellerOrders: soSnap.docs.map((d) => d.data() as SellerOrder)
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'orders');
  }
}

export async function submitProductReview(params: {
  product: Product;
  userId: string;
  userName: string;
  orderId?: string;
  rating: number;
  title: string;
  comment: string;
  verifiedPurchase: boolean;
  currentReviews: ProductReview[];
}): Promise<ProductReview> {
  const reviewId = makeId('rev');
  const batch = writeBatch(db);
  const newReview: ProductReview = {
    id: reviewId,
    productId: params.product.id,
    sellerId: params.product.sellerId,
    userId: params.userId,
    userName: params.userName,
    ...(params.orderId ? { orderId: params.orderId } : {}),
    rating: params.rating,
    title: params.title,
    comment: params.comment,
    verifiedPurchase: params.verifiedPurchase,
    status: 'published',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  batch.set(doc(db, 'reviews', reviewId), newReview);

  const totalCount = params.currentReviews.length + 1;
  const totalSum = params.currentReviews.reduce((s, r) => s + r.rating, 0) + params.rating;
  const nextAvg = Number((totalSum / totalCount).toFixed(2));

  batch.update(doc(db, 'products', params.product.id), {
    ratingAverage: nextAvg,
    reviewCount: totalCount,
    lastReviewId: reviewId,
    updatedAt: serverTimestamp()
  });

  try {
    await batch.commit();
    return { ...newReview, createdAt: new Date(), updatedAt: new Date() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reviews/${reviewId}`);
  }
}

export async function fetchUserNotifications(uid: string): Promise<MarketplaceNotification[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'notifications'), where('recipientId', '==', uid), limit(40))
    );
    return snap.docs.map((d) => d.data() as MarketplaceNotification);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'notifications');
  }
}

export async function markNotificationRead(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', id), { isRead: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${id}`);
  }
}

export async function fetchUserSupportTickets(uid: string): Promise<SupportTicket[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'supportTickets'), where('userId', '==', uid), limit(30))
    );
    return snap.docs.map((d) => d.data() as SupportTicket);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'supportTickets');
  }
}

export async function createSupportTicket(params: {
  userId: string;
  orderId?: string;
  subject: string;
  category: string;
  message: string;
}): Promise<SupportTicket> {
  const id = makeId('tkt');
  const payload: SupportTicket = {
    id,
    userId: params.userId,
    ...(params.orderId ? { orderId: params.orderId } : {}),
    subject: params.subject,
    category: params.category,
    message: params.message,
    status: 'open',
    responses: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };
  try {
    await setDoc(doc(db, 'supportTickets', id), payload);
    return { ...payload, createdAt: new Date(), updatedAt: new Date() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `supportTickets/${id}`);
  }
}

export async function createOrderDispute(params: {
  orderId: string;
  sellerOrderId: string;
  customerId: string;
  sellerOwnerId: string;
  reason: string;
  description: string;
}): Promise<OrderDispute> {
  const id = makeId('dsp');
  const payload: OrderDispute = {
    id,
    orderId: params.orderId,
    sellerOrderId: params.sellerOrderId,
    customerId: params.customerId,
    sellerOwnerId: params.sellerOwnerId,
    reason: params.reason,
    description: params.description,
    status: 'open',
    messages: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };
  try {
    await setDoc(doc(db, 'disputes', id), payload);
    return { ...payload, createdAt: new Date(), updatedAt: new Date() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `disputes/${id}`);
  }
}

// ---------------------------------------------------------------------------
// Seller Application, Store, Inventory, Orders & Payouts
// ---------------------------------------------------------------------------
export async function submitSellerApplication(
  userId: string,
  values: {
    fullName: string;
    email: string;
    phone: string;
    storeName: string;
    storeDescription: string;
    storeCategory: string;
    businessAddress: string;
    countryCode: string;
    state: string;
    idType: string;
    idNumberLast4: string;
    documentUrl?: string;
    bankName: string;
    accountNumber: string;
    accountName: string;
  }
): Promise<SellerApplication> {
  const id = makeId('app');
  const payload: SellerApplication = {
    id,
    userId,
    ...values,
    storeSlug: `${sanitizeSlug(values.storeName)}-${id.slice(-4)}`,
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };
  try {
    await setDoc(doc(db, 'sellerApplications', id), payload);
    return { ...payload, createdAt: new Date(), updatedAt: new Date() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `sellerApplications/${id}`);
  }
}

export async function fetchSellerWorkspace(uid: string): Promise<{
  application: SellerApplication | null;
  seller: Seller | null;
  products: Product[];
  sellerOrders: SellerOrder[];
  payouts: PayoutRequest[];
  ledger: LedgerTransaction[];
  disputes: OrderDispute[];
}> {
  try {
    const [appSnap, sellerSnap, prodSnap, orderSnap, payoutSnap, ledgerSnap, disputeSnap] =
      await Promise.all([
        getDocs(query(collection(db, 'sellerApplications'), where('userId', '==', uid), limit(5))),
        getDocs(query(collection(db, 'sellers'), where('ownerId', '==', uid), limit(1))),
        getDocs(query(collection(db, 'products'), where('sellerOwnerId', '==', uid), limit(50))),
        getDocs(query(collection(db, 'sellerOrders'), where('sellerOwnerId', '==', uid), limit(50))),
        getDocs(query(collection(db, 'payouts'), where('sellerOwnerId', '==', uid), limit(30))),
        getDocs(query(collection(db, 'ledgerTransactions'), where('sellerOwnerId', '==', uid), limit(100))),
        getDocs(query(collection(db, 'disputes'), where('sellerOwnerId', '==', uid), limit(30)))
      ]);

    return {
      application: appSnap.empty ? null : (appSnap.docs[0].data() as SellerApplication),
      seller: sellerSnap.empty ? null : (sellerSnap.docs[0].data() as Seller),
      products: prodSnap.docs.map((d) => d.data() as Product),
      sellerOrders: orderSnap.docs.map((d) => d.data() as SellerOrder),
      payouts: payoutSnap.docs.map((d) => d.data() as PayoutRequest),
      ledger: ledgerSnap.docs.map((d) => d.data() as LedgerTransaction),
      disputes: disputeSnap.docs.map((d) => d.data() as OrderDispute)
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'sellerWorkspace');
  }
}

export async function saveSellerProduct(
  seller: Seller,
  input: Omit<
    Product,
    'id' | 'sellerId' | 'sellerOwnerId' | 'sellerName' | 'sellerSlug' | 'slug' | 'status' | 'createdAt' | 'updatedAt'
  >,
  existingId?: string,
  options?: { asAdminApprove?: boolean }
): Promise<Product> {
  const id = existingId || makeId('prd');
  const slug = `${sanitizeSlug(input.name)}-${id.slice(-5)}`;
  const status: Product['status'] = options?.asAdminApprove ? 'active' : 'pending_review';

  try {
    if (existingId) {
      const updatePayload: Record<string, unknown> = {
        name: input.name,
        slug,
        sku: input.sku,
        categoryId: input.categoryId,
        ...(input.categoryName ? { categoryName: input.categoryName } : {}),
        ...(input.brand ? { brand: input.brand } : {}),
        ...(input.description ? { description: input.description } : {}),
        ...(input.specifications ? { specifications: input.specifications } : {}),
        priceKobo: input.priceKobo,
        ...(input.compareAtPriceKobo !== undefined ? { compareAtPriceKobo: input.compareAtPriceKobo } : {}),
        stock: input.stock,
        ...(input.variants ? { variants: input.variants } : {}),
        imageUrls: input.imageUrls,
        status,
        updatedAt: serverTimestamp()
      };
      await updateDoc(doc(db, 'products', id), updatePayload);
      return {
        ...input,
        id,
        sellerId: seller.id,
        sellerOwnerId: seller.ownerId,
        sellerName: seller.storeName,
        sellerSlug: seller.slug,
        slug,
        status,
        createdAt: new Date(),
        updatedAt: new Date()
      };
    } else {
      const createPayload: Record<string, unknown> = {
        ...input,
        id,
        sellerId: seller.id,
        sellerOwnerId: seller.ownerId,
        sellerName: seller.storeName,
        sellerSlug: seller.slug,
        slug,
        status,
        ratingAverage: 0,
        reviewCount: 0,
        salesCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      await setDoc(doc(db, 'products', id), createPayload);
      return {
        ...(createPayload as unknown as Product),
        createdAt: new Date(),
        updatedAt: new Date()
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `products/${id}`);
  }
}

export async function archiveSellerProduct(productId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'products', productId), {
      status: 'archived',
      updatedAt: serverTimestamp()
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `products/${productId}`);
  }
}

export async function updateSellerStoreProfile(
  sellerId: string,
  updates: {
    storeName: string;
    description: string;
    policies?: string;
    logoUrl?: string;
    bannerUrl?: string;
  }
): Promise<void> {
  try {
    await updateDoc(doc(db, 'sellers', sellerId), {
      storeName: updates.storeName,
      description: updates.description,
      ...(updates.policies !== undefined ? { policies: updates.policies } : {}),
      ...(updates.logoUrl ? { logoUrl: updates.logoUrl } : {}),
      ...(updates.bannerUrl ? { bannerUrl: updates.bannerUrl } : {}),
      updatedAt: serverTimestamp()
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `sellers/${sellerId}`);
  }
}

export async function appendDisputeMessage(
  dispute: OrderDispute,
  authorId: string,
  authorRole: string,
  text: string
): Promise<OrderDispute['messages']> {
  const nextMessages = [
    ...(dispute.messages || []),
    { authorId, authorRole, text: text.trim(), sentAt: new Date().toISOString() }
  ];
  try {
    await updateDoc(doc(db, 'disputes', dispute.id), {
      messages: nextMessages,
      updatedAt: serverTimestamp()
    });
    return nextMessages;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `disputes/${dispute.id}`);
  }
}

export async function updateSellerOrderFulfillment(
  sellerOrderId: string,
  updates: {
    fulfillmentStatus: FulfillmentStatus;
    trackingNumber?: string;
    carrierName?: string;
    estimatedDelivery?: string;
  }
): Promise<void> {
  try {
    await updateDoc(doc(db, 'sellerOrders', sellerOrderId), {
      ...updates,
      updatedAt: serverTimestamp()
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `sellerOrders/${sellerOrderId}`);
  }
}

export async function requestSellerPayout(params: {
  seller: Seller;
  amountKobo: number;
  bankName: string;
  accountNumber: string;
  accountName: string;
}): Promise<PayoutRequest> {
  const id = makeId('payo');
  const payload: PayoutRequest = {
    id,
    sellerId: params.seller.id,
    sellerOwnerId: params.seller.ownerId,
    sellerName: params.seller.storeName,
    amountKobo: params.amountKobo,
    currency: 'NGN',
    bankName: params.bankName,
    accountNumber: params.accountNumber,
    accountName: params.accountName,
    status: 'requested',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };
  try {
    await setDoc(doc(db, 'payouts', id), payload);
    return { ...payload, createdAt: new Date(), updatedAt: new Date() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `payouts/${id}`);
  }
}

// ---------------------------------------------------------------------------
// Admin Operations & Moderation
// ---------------------------------------------------------------------------
export async function fetchAdminDashboardData(): Promise<{
  users: MarketplaceUser[];
  applications: SellerApplication[];
  sellers: Seller[];
  products: Product[];
  orders: ParentOrder[];
  sellerOrders: SellerOrder[];
  payouts: PayoutRequest[];
  ledger: LedgerTransaction[];
  categories: Category[];
  promotions: Promotion[];
  coupons: Coupon[];
  disputes: OrderDispute[];
  tickets: SupportTicket[];
  auditLogs: AuditLog[];
}> {
  try {
    const [
      usersSnap,
      appSnap,
      sellersSnap,
      prodSnap,
      ordersSnap,
      soSnap,
      payoutSnap,
      ledgerSnap,
      catSnap,
      promoSnap,
      couponSnap,
      disputeSnap,
      ticketSnap,
      auditSnap
    ] = await Promise.all([
      getDocs(query(collection(db, 'users'), limit(50))),
      getDocs(query(collection(db, 'sellerApplications'), limit(50))),
      getDocs(query(collection(db, 'sellers'), limit(50))),
      getDocs(query(collection(db, 'products'), limit(60))),
      getDocs(query(collection(db, 'orders'), limit(60))),
      getDocs(query(collection(db, 'sellerOrders'), limit(60))),
      getDocs(query(collection(db, 'payouts'), limit(50))),
      getDocs(query(collection(db, 'ledgerTransactions'), limit(100))),
      getDocs(query(collection(db, 'categories'), limit(50))),
      getDocs(query(collection(db, 'promotions'), limit(30))),
      getDocs(query(collection(db, 'coupons'), limit(30))),
      getDocs(query(collection(db, 'disputes'), limit(40))),
      getDocs(query(collection(db, 'supportTickets'), limit(40))),
      getDocs(query(collection(db, 'auditLogs'), limit(50)))
    ]);

    return {
      users: usersSnap.docs.map((d) => d.data() as MarketplaceUser),
      applications: appSnap.docs.map((d) => d.data() as SellerApplication),
      sellers: sellersSnap.docs.map((d) => d.data() as Seller),
      products: prodSnap.docs.map((d) => d.data() as Product),
      orders: ordersSnap.docs.map((d) => d.data() as ParentOrder),
      sellerOrders: soSnap.docs.map((d) => d.data() as SellerOrder),
      payouts: payoutSnap.docs.map((d) => d.data() as PayoutRequest),
      ledger: ledgerSnap.docs.map((d) => d.data() as LedgerTransaction),
      categories: catSnap.docs.map((d) => d.data() as Category),
      promotions: promoSnap.docs.map((d) => d.data() as Promotion),
      coupons: couponSnap.docs.map((d) => d.data() as Coupon),
      disputes: disputeSnap.docs.map((d) => d.data() as OrderDispute),
      tickets: ticketSnap.docs.map((d) => d.data() as SupportTicket),
      auditLogs: auditSnap.docs.map((d) => d.data() as AuditLog)
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'adminDashboard');
  }
}

async function appendAuditLog(
  batch: ReturnType<typeof writeBatch>,
  action: string,
  targetCollection: string,
  targetId: string,
  summary: string
) {
  const logId = makeId('aud');
  batch.set(doc(db, 'auditLogs', logId), {
    id: logId,
    actorId: auth.currentUser?.uid || 'system',
    actorEmail: auth.currentUser?.email || 'admin',
    action,
    targetCollection,
    targetId,
    summary,
    createdAt: serverTimestamp()
  });
}

export async function adminApproveSellerApplication(
  application: SellerApplication,
  commissionRateBps = 850
): Promise<void> {
  const sellerId = `sel_${application.userId.slice(0, 12)}`;
  const batch = writeBatch(db);

  batch.update(doc(db, 'sellerApplications', application.id), {
    status: 'approved',
    reviewNotes: 'Approved by Marketplace Administration',
    updatedAt: serverTimestamp()
  });

  batch.set(doc(db, 'sellers', sellerId), {
    id: sellerId,
    ownerId: application.userId,
    storeName: application.storeName,
    slug: application.storeSlug,
    description: application.storeDescription || 'Verified Meridian Marketplace merchant.',
    category: application.storeCategory || 'General',
    countryCode: application.countryCode,
    state: application.state,
    ratingAverage: 5,
    reviewCount: 0,
    totalSalesCount: 0,
    commissionRateBps,
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  batch.update(doc(db, 'users', application.userId), {
    role: 'seller',
    updatedAt: serverTimestamp()
  });

  const notifId = makeId('ntf');
  batch.set(doc(db, 'notifications', notifId), {
    id: notifId,
    recipientId: application.userId,
    title: 'Seller Store Approved!',
    message: `Your store "${application.storeName}" is now live. Start publishing products in your Seller Console.`,
    type: 'seller',
    isRead: false,
    createdAt: serverTimestamp()
  });

  appendAuditLog(
    batch,
    'APPROVE_SELLER',
    'sellerApplications',
    application.id,
    `Approved seller application for ${application.storeName} (${application.email})`
  );

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `sellerApplications/${application.id}`);
  }
}

export async function adminUpdateSellerApplicationStatus(
  application: SellerApplication,
  status: 'under_review' | 'rejected' | 'suspended',
  reviewNotes: string
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'sellerApplications', application.id), {
    status,
    reviewNotes,
    updatedAt: serverTimestamp()
  });
  const notifId = makeId('ntf');
  batch.set(doc(db, 'notifications', notifId), {
    id: notifId,
    recipientId: application.userId,
    title: `Seller Application ${status.replace('_', ' ').toUpperCase()}`,
    message: reviewNotes || `Your seller application status changed to ${status}.`,
    type: 'seller',
    isRead: false,
    createdAt: serverTimestamp()
  });
  appendAuditLog(
    batch,
    'UPDATE_SELLER_APPLICATION',
    'sellerApplications',
    application.id,
    `Set application ${application.storeName} to ${status}`
  );
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `sellerApplications/${application.id}`);
  }
}

export async function adminModerateProduct(
  product: Product,
  status: 'active' | 'rejected' | 'archived',
  moderationNote?: string
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'products', product.id), {
    status,
    ...(moderationNote ? { moderationNote } : {}),
    updatedAt: serverTimestamp()
  });
  const notifId = makeId('ntf');
  batch.set(doc(db, 'notifications', notifId), {
    id: notifId,
    recipientId: product.sellerOwnerId,
    title: `Product ${status === 'active' ? 'Approved' : status.toUpperCase()}`,
    message: `"${product.name}" status updated to ${status}. ${moderationNote || ''}`,
    type: 'moderation',
    isRead: false,
    createdAt: serverTimestamp()
  });
  appendAuditLog(
    batch,
    'MODERATE_PRODUCT',
    'products',
    product.id,
    `Moderated product "${product.name}" to ${status}`
  );
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `products/${product.id}`);
  }
}

export async function adminUpdateUserRoleOrStatus(
  user: MarketplaceUser,
  updates: { role?: UserRole; status?: UserStatus }
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'users', user.uid), {
    ...updates,
    updatedAt: serverTimestamp()
  });
  if (updates.role === 'admin' || updates.role === 'super_admin' || updates.role === 'support') {
    batch.set(doc(db, 'admins', user.uid), {
      uid: user.uid,
      email: `${user.uid}@meridian.local`,
      role: updates.role,
      createdAt: serverTimestamp()
    });
  }
  appendAuditLog(
    batch,
    'UPDATE_USER',
    'users',
    user.uid,
    `Updated user ${user.displayName}: ${JSON.stringify(updates)}`
  );
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
  }
}

export async function adminProcessPayout(
  payout: PayoutRequest,
  status: 'processing' | 'completed' | 'rejected',
  adminNote: string
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'payouts', payout.id), {
    status,
    adminNote,
    updatedAt: serverTimestamp()
  });

  if (status === 'completed') {
    const txId = makeId('ltx');
    batch.set(doc(db, 'ledgerTransactions', txId), {
      id: txId,
      sellerId: payout.sellerId,
      sellerOwnerId: payout.sellerOwnerId,
      type: 'payout',
      amountKobo: payout.amountKobo,
      currency: payout.currency,
      description: `Settled payout ${payout.id} to ${payout.bankName} (${payout.accountNumber})`,
      createdAt: serverTimestamp()
    });
  }

  const notifId = makeId('ntf');
  batch.set(doc(db, 'notifications', notifId), {
    id: notifId,
    recipientId: payout.sellerOwnerId,
    title: `Payout ${status.toUpperCase()}`,
    message: `Payout request ${payout.id} is now ${status}. ${adminNote}`,
    type: 'payment',
    isRead: false,
    createdAt: serverTimestamp()
  });

  appendAuditLog(batch, 'PROCESS_PAYOUT', 'payouts', payout.id, `Processed payout ${payout.id} -> ${status}`);
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `payouts/${payout.id}`);
  }
}

export async function adminSaveCategory(input: {
  id?: string;
  name: string;
  description?: string;
  displayOrder: number;
  isActive: boolean;
}): Promise<void> {
  const id = input.id || makeId('cat');
  const slug = sanitizeSlug(input.name);
  try {
    if (input.id) {
      await updateDoc(doc(db, 'categories', id), {
        name: input.name,
        slug,
        description: input.description || '',
        displayOrder: input.displayOrder,
        isActive: input.isActive,
        updatedAt: serverTimestamp()
      });
    } else {
      await setDoc(doc(db, 'categories', id), {
        id,
        name: input.name,
        slug,
        description: input.description || '',
        displayOrder: input.displayOrder,
        isActive: input.isActive,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `categories/${id}`);
  }
}

export async function adminSavePromotion(input: {
  id?: string;
  title: string;
  subtitle?: string;
  type: 'banner' | 'flash_sale';
  ctaLabel?: string;
  targetCategory?: string;
  imageUrl?: string;
  discountPercent?: number;
  displayOrder: number;
  isActive: boolean;
}): Promise<void> {
  const id = input.id || makeId('prm');
  try {
    const data: Record<string, unknown> = {
      id,
      title: input.title,
      subtitle: input.subtitle || '',
      type: input.type,
      ctaLabel: input.ctaLabel || 'Explore Collection',
      targetCategory: input.targetCategory || 'All',
      ...(input.imageUrl ? { imageUrl: input.imageUrl } : {}),
      ...(input.discountPercent !== undefined ? { discountPercent: input.discountPercent } : {}),
      displayOrder: input.displayOrder,
      isActive: input.isActive,
      updatedAt: serverTimestamp()
    };
    if (input.id) {
      await updateDoc(doc(db, 'promotions', id), data);
    } else {
      data.createdAt = serverTimestamp();
      await setDoc(doc(db, 'promotions', id), data);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `promotions/${id}`);
  }
}

export async function adminSaveCoupon(input: {
  code: string;
  type: 'fixed' | 'percentage';
  value: number;
  minOrderKobo: number;
}): Promise<void> {
  const id = makeId('cpn');
  try {
    await setDoc(doc(db, 'coupons', id), {
      id,
      code: input.code.trim().toUpperCase(),
      type: input.type,
      value: input.value,
      minOrderKobo: input.minOrderKobo,
      scope: 'platform',
      usedCount: 0,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `coupons/${id}`);
  }
}

export async function adminResolveDispute(
  dispute: OrderDispute,
  status: 'under_review' | 'resolved_refund' | 'resolved_released' | 'closed',
  resolutionNote: string
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'disputes', dispute.id), {
    status,
    resolutionNote,
    updatedAt: serverTimestamp()
  });
  appendAuditLog(
    batch,
    'RESOLVE_DISPUTE',
    'disputes',
    dispute.id,
    `Updated dispute ${dispute.id} -> ${status}`
  );
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `disputes/${dispute.id}`);
  }
}

export async function adminUpdateSellerStatus(
  seller: Seller,
  status: 'active' | 'suspended',
  commissionRateBps?: number
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'sellers', seller.id), {
    status,
    ...(commissionRateBps !== undefined ? { commissionRateBps } : {}),
    updatedAt: serverTimestamp()
  });
  appendAuditLog(
    batch,
    'UPDATE_SELLER_STATUS',
    'sellers',
    seller.id,
    `Updated store "${seller.storeName}" to ${status}`
  );
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `sellers/${seller.id}`);
  }
}

export async function adminToggleCouponStatus(couponId: string, isActive: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'coupons', couponId), {
      isActive,
      updatedAt: serverTimestamp()
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `coupons/${couponId}`);
  }
}

export async function adminTogglePromotionStatus(promotionId: string, isActive: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'promotions', promotionId), {
      isActive,
      updatedAt: serverTimestamp()
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `promotions/${promotionId}`);
  }
}

export async function adminUpdateSupportTicket(
  ticket: SupportTicket,
  status: SupportTicket['status'],
  replyText?: string
): Promise<void> {
  const nextResponses = replyText?.trim()
    ? [
        ...(ticket.responses || []),
        {
          authorId: auth.currentUser?.uid || 'admin',
          authorRole: 'admin',
          text: replyText.trim(),
          sentAt: new Date().toISOString()
        }
      ]
    : ticket.responses || [];
  try {
    await updateDoc(doc(db, 'supportTickets', ticket.id), {
      status,
      responses: nextResponses,
      updatedAt: serverTimestamp()
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `supportTickets/${ticket.id}`);
  }
}

export async function adminSavePlatformSettings(settings: Omit<PlatformSettings, 'updatedAt'>): Promise<void> {
  try {
    await setDoc(doc(db, 'platformSettings', 'global'), {
      ...settings,
      updatedAt: serverTimestamp()
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'platformSettings/global');
  }
}

// ---------------------------------------------------------------------------
// Explicit Admin-Triggered Development Seed Data (No auto-seeding on mount)
// ---------------------------------------------------------------------------
export async function seedDevelopmentMarketplace(adminUid: string): Promise<void> {
  const batch = writeBatch(db);

  // 1. Settings & Countries
  batch.set(doc(db, 'platformSettings', 'global'), {
    marketplaceName: 'Meridian Marketplace',
    contactEmail: 'support@meridianmarketplace.ng',
    defaultCountry: 'NG',
    defaultCurrency: 'NGN',
    defaultCommissionBps: 850,
    requireSellerApproval: true,
    requireProductModeration: true,
    paystackEnabled: true,
    flutterwaveEnabled: true,
    updatedAt: serverTimestamp()
  });

  for (const country of DEFAULT_COUNTRIES) {
    batch.set(doc(db, 'countries', country.code), country);
  }

  // 2. Categories
  const categories = [
    { id: 'cat_electronics', name: 'Electronics', slug: 'electronics', description: 'Audio, smart wearables & consumer tech', displayOrder: 1 },
    { id: 'cat_phones', name: 'Phones & Accessories', slug: 'phones-accessories', description: 'Flagship smartphones & protective gear', displayOrder: 2 },
    { id: 'cat_fashion', name: 'Fashion', slug: 'fashion', description: 'Leather goods, apparel & silk accessories', displayOrder: 3 },
    { id: 'cat_home', name: 'Home & Kitchen', slug: 'home-kitchen', description: 'Espresso systems, cast iron & artisan ceramics', displayOrder: 4 },
    { id: 'cat_studio', name: 'Objects & Studio', slug: 'objects-studio', description: 'Desk organizers & architectural studio pieces', displayOrder: 5 }
  ];
  for (const cat of categories) {
    batch.set(doc(db, 'categories', cat.id), {
      ...cat,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  }

  // 3. Seed Demo Sellers (Clearly tagged as Verified Demo Merchants)
  const sellers = [
    {
      id: 'sel_lagos_tech',
      ownerId: adminUid,
      storeName: 'Lagos Tech Studio',
      slug: 'lagos-tech-studio',
      description: 'Authorized distributor of acoustic hardware, smartphones, and wearable electronics in Victoria Island, Lagos.',
      category: 'Electronics',
      countryCode: 'NG',
      state: 'Lagos',
      ratingAverage: 4.9,
      reviewCount: 42,
      totalSalesCount: 184,
      commissionRateBps: 850,
      status: 'active'
    },
    {
      id: 'sel_eko_atelier',
      ownerId: adminUid,
      storeName: 'Eko Craft Atelier',
      slug: 'eko-craft-atelier',
      description: 'Full-grain leather goods, linen textiles, and modern living essentials crafted and curated in Nigeria.',
      category: 'Fashion',
      countryCode: 'NG',
      state: 'Lagos',
      ratingAverage: 4.8,
      reviewCount: 28,
      totalSalesCount: 96,
      commissionRateBps: 800,
      status: 'active'
    },
    {
      id: 'sel_abuja_home',
      ownerId: adminUid,
      storeName: 'Abuja Hearth & Brew',
      slug: 'abuja-hearth-brew',
      description: 'Specialty kitchen appliances, enameled cast iron cookware, and specialty pour-over coffee gear.',
      category: 'Home & Kitchen',
      countryCode: 'NG',
      state: 'FCT - Abuja',
      ratingAverage: 4.9,
      reviewCount: 35,
      totalSalesCount: 120,
      commissionRateBps: 850,
      status: 'active'
    }
  ];
  for (const s of sellers) {
    batch.set(doc(db, 'sellers', s.id), {
      ...s,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  }

  // 4. Seed 8 Multi-Vendor Products with Variants & Integer Kobo Pricing
  const products = [
    {
      id: 'prd_onyx_anc',
      sellerId: 'sel_lagos_tech',
      sellerOwnerId: adminUid,
      sellerName: 'Lagos Tech Studio',
      sellerSlug: 'lagos-tech-studio',
      name: 'Onyx Studio ANC Wireless Headphones',
      slug: 'onyx-studio-anc-wireless-headphones',
      sku: 'LTS-ANC-01',
      categoryId: 'cat_electronics',
      categoryName: 'Electronics',
      brand: 'Onyx Audio',
      description: 'Active noise-canceling over-ear headphones with 42-hour battery life, multipoint Bluetooth 5.3, and brushed aluminum yokes.',
      specifications: [
        { key: 'Driver Size', value: '40mm Custom Dynamic' },
        { key: 'Battery Life', value: 'Up to 42 hours (ANC On)' },
        { key: 'Connectivity', value: 'USB-C Lossless & Bluetooth 5.3' }
      ],
      currency: 'NGN',
      priceKobo: 14500000, // ₦145,000
      compareAtPriceKobo: 18500000,
      stock: 24,
      variants: [
        { sku: 'LTS-ANC-01-OBS', label: 'Obsidian Matte', color: 'Obsidian', priceKobo: 14500000, stock: 14 },
        { sku: 'LTS-ANC-01-SLV', label: 'Brushed Silver', color: 'Silver', priceKobo: 15200000, stock: 10 }
      ],
      imageUrls: ['/src/assets/images/product_wireless_headphones_1796822277090.jpg'],
      badge: 'Best Seller',
      ratingAverage: 4.9,
      reviewCount: 18,
      salesCount: 64,
      isFeatured: true,
      isFlashSale: true,
      flashSalePriceKobo: 12900000,
      status: 'active'
    },
    {
      id: 'prd_titanium_phone',
      sellerId: 'sel_lagos_tech',
      sellerOwnerId: adminUid,
      sellerName: 'Lagos Tech Studio',
      sellerSlug: 'lagos-tech-studio',
      name: 'Meridian Pro 5G Titanium Smartphone',
      slug: 'meridian-pro-5g-titanium-smartphone',
      sku: 'LTS-PHN-15',
      categoryId: 'cat_phones',
      categoryName: 'Phones & Accessories',
      brand: 'Meridian Mobile',
      description: 'Aerospace-grade titanium frame with 6.7-inch LTPO OLED 120Hz display, 50MP triple camera system, and dual-SIM Nigerian 5G support.',
      specifications: [
        { key: 'Display', value: '6.7" 120Hz LTPO OLED' },
        { key: 'Network', value: '5G Dual Nano-SIM + eSIM' },
        { key: 'Warranty', value: '12 Months Lagos Service Center' }
      ],
      currency: 'NGN',
      priceKobo: 89000000, // ₦890,000
      compareAtPriceKobo: 96000000,
      stock: 11,
      variants: [
        { sku: 'LTS-PHN-256', label: '256GB · Natural Titanium', color: 'Natural Titanium', model: '256GB', priceKobo: 89000000, stock: 7 },
        { sku: 'LTS-PHN-512', label: '512GB · Slate Black', color: 'Slate Black', model: '512GB', priceKobo: 102000000, stock: 4 }
      ],
      imageUrls: ['/src/assets/images/product_smartphone_pro_1796822277529.jpg'],
      badge: 'Trending',
      ratingAverage: 4.8,
      reviewCount: 12,
      salesCount: 29,
      isFeatured: true,
      isFlashSale: false,
      status: 'active'
    },
    {
      id: 'prd_apex_watch',
      sellerId: 'sel_lagos_tech',
      sellerOwnerId: adminUid,
      sellerName: 'Lagos Tech Studio',
      sellerSlug: 'lagos-tech-studio',
      name: 'Apex Trail Titanium Smartwatch',
      slug: 'apex-trail-titanium-smartwatch',
      sku: 'LTS-WCH-04',
      categoryId: 'cat_electronics',
      categoryName: 'Electronics',
      brand: 'Apex Gear',
      description: 'Dual-frequency GPS fitness watch with sapphire crystal face, 100m water resistance, and 7-day multi-sport battery.',
      specifications: [
        { key: 'Case', value: '47mm Grade 5 Titanium' },
        { key: 'Water Resistance', value: '10 ATM / 100m' }
      ],
      currency: 'NGN',
      priceKobo: 23500000,
      compareAtPriceKobo: 27500000,
      stock: 18,
      variants: [
        { sku: 'LTS-WCH-CHR', label: '47mm · Charcoal Woven Loop', color: 'Charcoal', size: '47mm', priceKobo: 23500000, stock: 12 },
        { sku: 'LTS-WCH-ORG', label: '47mm · Alpine Slate Loop', color: 'Slate', size: '47mm', priceKobo: 24500000, stock: 6 }
      ],
      imageUrls: ['/src/assets/images/product_smartwatch_sport_1796822277847.jpg'],
      badge: 'Flash Deal',
      ratingAverage: 4.7,
      reviewCount: 9,
      salesCount: 41,
      isFeatured: true,
      isFlashSale: true,
      flashSalePriceKobo: 21000000,
      status: 'active'
    },
    {
      id: 'prd_cognac_tote',
      sellerId: 'sel_eko_atelier',
      sellerOwnerId: adminUid,
      sellerName: 'Eko Craft Atelier',
      sellerSlug: 'eko-craft-atelier',
      name: 'Victoria Full-Grain Leather Work Tote & Scarf',
      slug: 'victoria-full-grain-leather-work-tote',
      sku: 'EKO-BAG-09',
      categoryId: 'cat_fashion',
      categoryName: 'Fashion',
      brand: 'Eko Atelier',
      description: 'Structured pebbled full-grain calfskin tote with brass turnlock hardware, padded 14-inch laptop sleeve, and complimentary silk scarf.',
      specifications: [
        { key: 'Material', value: '100% Full-Grain Pebbled Leather' },
        { key: 'Dimensions', value: '36cm x 27cm x 14cm' }
      ],
      currency: 'NGN',
      priceKobo: 9800000,
      compareAtPriceKobo: 12000000,
      stock: 16,
      variants: [
        { sku: 'EKO-BAG-COG', label: 'Cognac Tan', color: 'Cognac', priceKobo: 9800000, stock: 10 },
        { sku: 'EKO-BAG-ESP', label: 'Espresso Dark', color: 'Espresso', priceKobo: 9800000, stock: 6 }
      ],
      imageUrls: ['/src/assets/images/product_leather_tote_1796822277546.jpg'],
      badge: 'Artisan Pick',
      ratingAverage: 4.9,
      reviewCount: 21,
      salesCount: 53,
      isFeatured: true,
      isFlashSale: false,
      status: 'active'
    },
    {
      id: 'prd_aurelia_espresso',
      sellerId: 'sel_abuja_home',
      sellerOwnerId: adminUid,
      sellerName: 'Abuja Hearth & Brew',
      sellerSlug: 'abuja-hearth-brew',
      name: 'Aurelia Compact PID Espresso Machine',
      slug: 'aurelia-compact-pid-espresso-machine',
      sku: 'AHB-ESP-22',
      categoryId: 'cat_home',
      categoryName: 'Home & Kitchen',
      brand: 'Aurelia',
      description: 'Commercial-grade 58mm walnut portafilter espresso brewer with PID temperature stability, pressure gauge, and micro-foam steam wand.',
      specifications: [
        { key: 'Voltage', value: '220-240V / 50Hz (Nigeria Ready)' },
        { key: 'Portafilter', value: '58mm Stainless & Walnut' }
      ],
      currency: 'NGN',
      priceKobo: 48500000,
      compareAtPriceKobo: 54000000,
      stock: 7,
      variants: [
        { sku: 'AHB-ESP-BLK', label: 'Matte Black & Brushed Steel', color: 'Matte Black', priceKobo: 48500000, stock: 7 }
      ],
      imageUrls: ['/src/assets/images/product_espresso_machine_1796822278152.jpg'],
      badge: 'Verified 220V',
      ratingAverage: 5.0,
      reviewCount: 14,
      salesCount: 22,
      isFeatured: true,
      isFlashSale: true,
      flashSalePriceKobo: 44500000,
      status: 'active'
    },
    {
      id: 'prd_cast_iron_cocotte',
      sellerId: 'sel_abuja_home',
      sellerOwnerId: adminUid,
      sellerName: 'Abuja Hearth & Brew',
      sellerSlug: 'abuja-hearth-brew',
      name: 'Heritage Enameled Cast Iron Dutch Cocotte 5.2L',
      slug: 'heritage-enameled-cast-iron-cocotte',
      sku: 'AHB-POT-05',
      categoryId: 'cat_home',
      categoryName: 'Home & Kitchen',
      brand: 'Hearth Studio',
      description: 'Heavy-gauge enameled cast iron pot engineered for slow braises, jollof rice, and artisan sourdough baking.',
      currency: 'NGN',
      priceKobo: 7800000,
      compareAtPriceKobo: 9200000,
      stock: 20,
      variants: [
        { sku: 'AHB-POT-5L', label: '5.2L Family Size', size: '5.2L', priceKobo: 7800000, stock: 12 },
        { sku: 'AHB-POT-3L', label: '3.5L Compact', size: '3.5L', priceKobo: 6400000, stock: 8 }
      ],
      imageUrls: ['/src/assets/images/product_cast_iron_pot_1791156133998.jpg'],
      ratingAverage: 4.8,
      reviewCount: 11,
      salesCount: 38,
      isFeatured: false,
      isFlashSale: false,
      status: 'active'
    },
    {
      id: 'prd_ceramic_pourover',
      sellerId: 'sel_abuja_home',
      sellerOwnerId: adminUid,
      sellerName: 'Abuja Hearth & Brew',
      sellerSlug: 'abuja-hearth-brew',
      name: 'Stoneware Pour-Over Dripper & Carafe Set',
      slug: 'stoneware-pourover-dripper-carafe',
      sku: 'AHB-CER-02',
      categoryId: 'cat_home',
      categoryName: 'Home & Kitchen',
      brand: 'Kano Kiln',
      description: 'High-fired speckled stoneware pour-over dripper paired with an ergonomic 500ml serving carafe.',
      currency: 'NGN',
      priceKobo: 3250000,
      compareAtPriceKobo: 4000000,
      stock: 30,
      imageUrls: ['/src/assets/images/product_ceramic_pourover_1791156124138.jpg'],
      ratingAverage: 4.7,
      reviewCount: 8,
      salesCount: 44,
      isFeatured: false,
      isFlashSale: false,
      status: 'active'
    },
    {
      id: 'prd_walnut_organizer',
      sellerId: 'sel_eko_atelier',
      sellerOwnerId: adminUid,
      sellerName: 'Eko Craft Atelier',
      sellerSlug: 'eko-craft-atelier',
      name: 'Solid Walnut & Brass Studio Desk Tray',
      slug: 'solid-walnut-brass-desk-tray',
      sku: 'EKO-DSK-03',
      categoryId: 'cat_studio',
      categoryName: 'Objects & Studio',
      brand: 'Eko Atelier',
      description: 'Hand-milled walnut valet tray with integrated MagSafe cable channel and solid brass pen rest.',
      currency: 'NGN',
      priceKobo: 4200000,
      compareAtPriceKobo: 4900000,
      stock: 22,
      imageUrls: ['/src/assets/images/product_walnut_organizer_1791156143048.jpg'],
      ratingAverage: 4.9,
      reviewCount: 15,
      salesCount: 31,
      isFeatured: true,
      isFlashSale: false,
      status: 'active'
    }
  ];

  for (const p of products) {
    batch.set(doc(db, 'products', p.id), {
      ...p,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  }

  // 5. Promotions & Coupons
  batch.set(doc(db, 'promotions', 'prm_hero_lagos'), {
    id: 'prm_hero_lagos',
    title: 'Direct from Verified Nigerian & Global Sellers',
    subtitle: 'Shop multi-vendor electronics, studio craft, and fashion with unified Paystack & Flutterwave checkout.',
    type: 'banner',
    ctaLabel: 'Shop Marketplace',
    targetCategory: 'All',
    imageUrl: '/src/assets/images/hero_marketplace_banner_1796822276582.jpg',
    displayOrder: 1,
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  batch.set(doc(db, 'promotions', 'prm_flash_sale'), {
    id: 'prm_flash_sale',
    title: 'Lagos Weekend Flash Deals',
    subtitle: 'Limited-quantity markdowns from verified merchants',
    type: 'flash_sale',
    discountPercent: 18,
    productIds: ['prd_onyx_anc', 'prd_apex_watch', 'prd_aurelia_espresso'],
    displayOrder: 2,
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  batch.set(doc(db, 'coupons', 'cpn_welcome'), {
    id: 'cpn_welcome',
    code: 'WELCOME10',
    type: 'percentage',
    value: 10,
    minOrderKobo: 2000000, // ₦20,000
    maxDiscountKobo: 1500000, // max ₦15,000 off
    scope: 'platform',
    usedCount: 0,
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  await batch.commit();
}
