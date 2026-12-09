export type UserRole = 'customer' | 'seller' | 'support' | 'admin' | 'super_admin';
export type UserStatus = 'active' | 'suspended';
export type PaymentProvider = 'paystack' | 'flutterwave';
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';
export type OverallOrderStatus =
  | 'pending_payment'
  | 'processing'
  | 'partially_shipped'
  | 'shipped'
  | 'delivered'
  | 'cancelled'
  | 'refunded';
export type FulfillmentStatus =
  | 'pending'
  | 'processing'
  | 'ready_for_dispatch'
  | 'shipped'
  | 'in_transit'
  | 'out_for_delivery'
  | 'delivered'
  | 'delivery_failed'
  | 'returned'
  | 'cancelled';

export interface MarketplaceUser {
  uid: string;
  displayName: string;
  photoURL?: string;
  role: UserRole;
  status: UserStatus;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface UserPrivateProfile {
  uid: string;
  email: string;
  phone?: string;
  defaultAddressId?: string;
  preferredCountry?: string;
  preferredCurrency?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface DeliveryAddress {
  id: string;
  userId: string;
  fullName: string;
  phone: string;
  countryCode: string;
  state: string;
  lga?: string;
  city: string;
  streetAddress: string;
  landmark?: string;
  postalCode?: string;
  deliveryInstructions?: string;
  isDefault: boolean;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ProductVariant {
  sku: string;
  label: string;
  color?: string;
  size?: string;
  model?: string;
  priceKobo: number;
  stock: number;
}

export interface ProductSpecification {
  key: string;
  value: string;
}

export interface Product {
  id: string;
  sellerId: string;
  sellerOwnerId: string;
  sellerName: string;
  sellerSlug?: string;
  name: string;
  slug: string;
  sku: string;
  categoryId: string;
  categoryName?: string;
  brand?: string;
  description?: string;
  specifications?: ProductSpecification[];
  currency: string;
  priceKobo: number;
  compareAtPriceKobo?: number;
  stock: number;
  variants?: ProductVariant[];
  imageUrls: string[];
  badge?: string;
  ratingAverage?: number;
  reviewCount?: number;
  salesCount?: number;
  isFeatured?: boolean;
  isFlashSale?: boolean;
  flashSalePriceKobo?: number;
  status: 'pending_review' | 'active' | 'rejected' | 'archived';
  moderationNote?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  parentId?: string;
  description?: string;
  imageUrl?: string;
  displayOrder: number;
  isActive: boolean;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface SellerApplication {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  phone: string;
  storeName: string;
  storeSlug: string;
  storeDescription?: string;
  storeCategory?: string;
  businessAddress?: string;
  countryCode: string;
  state: string;
  idType?: string;
  idNumberLast4?: string;
  documentUrl?: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  status: 'pending' | 'under_review' | 'approved' | 'rejected' | 'suspended';
  reviewNotes?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface Seller {
  id: string;
  ownerId: string;
  storeName: string;
  slug: string;
  description?: string;
  category?: string;
  countryCode?: string;
  state?: string;
  logoUrl?: string;
  bannerUrl?: string;
  policies?: string;
  ratingAverage?: number;
  reviewCount?: number;
  totalSalesCount?: number;
  commissionRateBps: number;
  status: 'active' | 'suspended';
  createdAt: unknown;
  updatedAt: unknown;
}

export interface CartItem {
  id: string;
  productId: string;
  sellerId: string;
  sellerOwnerId: string;
  sellerName: string;
  productName: string;
  productSlug: string;
  imageUrl: string;
  variantSku?: string;
  variantLabel?: string;
  unitPriceKobo: number;
  maxStock: number;
  quantity: number;
}

export interface OrderLineItem {
  productId: string;
  productName: string;
  sku: string;
  variantLabel?: string;
  imageUrl: string;
  quantity: number;
  unitPriceKobo: number;
  lineTotalKobo: number;
}

export interface ParentOrder {
  id: string;
  orderNumber: string;
  customerId: string;
  customerEmail?: string;
  customerName?: string;
  shippingAddress: Omit<DeliveryAddress, 'createdAt' | 'updatedAt'>;
  currency: string;
  subtotalKobo: number;
  shippingKobo: number;
  discountKobo?: number;
  taxKobo?: number;
  totalKobo: number;
  couponCode?: string;
  paymentProvider: PaymentProvider;
  paymentReference?: string;
  paymentStatus: PaymentStatus;
  overallStatus: OverallOrderStatus;
  sellerOrderIds: string[];
  itemCount?: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface SellerOrder {
  id: string;
  parentOrderId: string;
  orderNumber: string;
  customerId: string;
  sellerId: string;
  sellerOwnerId: string;
  sellerName?: string;
  shippingAddress?: Omit<DeliveryAddress, 'createdAt' | 'updatedAt'>;
  items: OrderLineItem[];
  currency: string;
  subtotalKobo: number;
  shippingAllocationKobo?: number;
  commissionKobo: number;
  netEarningsKobo: number;
  paymentStatus: PaymentStatus;
  fulfillmentStatus: FulfillmentStatus;
  trackingNumber?: string;
  carrierName?: string;
  estimatedDelivery?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface LedgerTransaction {
  id: string;
  orderId?: string;
  sellerOrderId?: string;
  sellerId?: string;
  sellerOwnerId?: string;
  type:
    | 'customer_payment'
    | 'seller_gross_sale'
    | 'platform_commission'
    | 'payment_fee'
    | 'net_seller_earning'
    | 'refund'
    | 'payout'
    | 'adjustment';
  amountKobo: number;
  currency: string;
  description: string;
  createdAt: unknown;
}

export interface PayoutRequest {
  id: string;
  sellerId: string;
  sellerOwnerId: string;
  sellerName?: string;
  amountKobo: number;
  currency: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  status: 'requested' | 'processing' | 'completed' | 'failed' | 'rejected';
  adminNote?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ProductReview {
  id: string;
  productId: string;
  sellerId: string;
  userId: string;
  userName: string;
  orderId?: string;
  rating: number;
  title: string;
  comment: string;
  verifiedPurchase: boolean;
  status: 'published' | 'flagged' | 'removed';
  createdAt: unknown;
  updatedAt: unknown;
}

export interface Coupon {
  id: string;
  code: string;
  type: 'fixed' | 'percentage';
  value: number;
  minOrderKobo: number;
  maxDiscountKobo?: number;
  scope: 'platform' | 'seller' | 'category';
  sellerId?: string;
  categoryId?: string;
  expiresAt?: unknown;
  usageLimit?: number;
  usedCount?: number;
  isActive: boolean;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface Promotion {
  id: string;
  title: string;
  subtitle?: string;
  type: 'banner' | 'flash_sale';
  ctaLabel?: string;
  targetCategory?: string;
  imageUrl?: string;
  discountPercent?: number;
  productIds?: string[];
  startsAt?: unknown;
  endsAt?: unknown;
  displayOrder: number;
  isActive: boolean;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface MarketplaceNotification {
  id: string;
  recipientId: string;
  title: string;
  message: string;
  type: 'order' | 'payment' | 'seller' | 'moderation' | 'dispute' | 'system';
  isRead: boolean;
  createdAt: unknown;
}

export interface SupportTicket {
  id: string;
  userId: string;
  orderId?: string;
  subject: string;
  category: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  responses?: { authorId: string; authorRole: string; text: string; sentAt: string }[];
  createdAt: unknown;
  updatedAt: unknown;
}

export interface OrderDispute {
  id: string;
  orderId: string;
  sellerOrderId: string;
  customerId: string;
  sellerOwnerId: string;
  reason: string;
  description: string;
  status: 'open' | 'under_review' | 'resolved_refund' | 'resolved_released' | 'closed';
  resolutionNote?: string;
  messages?: { authorId: string; authorRole: string; text: string; sentAt: string }[];
  createdAt: unknown;
  updatedAt: unknown;
}

export interface CountryConfig {
  code: string;
  name: string;
  currency: string;
  symbol: string;
  locale: string;
  exchangeRateFromNgn: number;
  baseShippingKobo: number;
  taxRateBps: number;
  isActive: boolean;
}

export interface PlatformSettings {
  marketplaceName: string;
  contactEmail?: string;
  defaultCountry: string;
  defaultCurrency: string;
  defaultCommissionBps: number;
  requireSellerApproval: boolean;
  requireProductModeration: boolean;
  paystackEnabled?: boolean;
  flutterwaveEnabled?: boolean;
  updatedAt: unknown;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorEmail?: string;
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
  createdAt: unknown;
}
