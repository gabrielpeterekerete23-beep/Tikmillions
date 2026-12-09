# Meridian Marketplace — Firestore Database Schema

All Firestore collections are formally defined in `/firebase-blueprint.json` and enforced by `/firestore.rules`. Monetary values use integer minor units (`*Kobo`, e.g., `₦1,000 = 100000`) to avoid floating-point drift.

## Collections Overview

1. `/admins/{userId}` — Protected admin role whitelist (`uid`, `email`, `role`).
2. `/users/{userId}` — Public-safe shopper/merchant display record (`displayName`, `photoURL`, `role`, `status`).
   - `/users/{userId}/private/{docId}` — Private PII (`email`, `phone`, `defaultAddressId`, currency preferences).
   - `/users/{userId}/addresses/{addressId}` — Nigerian (`state`, `lga`, `landmark`, optional `postalCode`) & international delivery addresses.
   - `/users/{userId}/cart/{itemId}` — Cloud-synced cart items merged upon sign-in.
   - `/users/{userId}/wishlist/{productId}` — Saved favorite product references.
3. `/sellerApplications/{applicationId}` — Seller KYC submissions (identity summary, bank payout account, optional Storage doc link, review status).
4. `/sellers/{sellerId}` — Approved vendor storefronts (`storeName`, `slug`, `commissionRateBps`, `status`).
5. `/categories/{categoryId}` — Marketplace category hierarchy and display order.
6. `/products/{productId}` — Multi-vendor products with `variants[]`, `specifications[]`, `imageUrls[]`, `stock`, `status` (`pending_review | active | rejected | archived`).
7. `/orders/{orderId}` — Unified customer parent order referencing `sellerOrderIds[]`.
8. `/sellerOrders/{sellerOrderId}` — Vendor-isolated fulfillment sub-orders tracking `subtotalKobo`, `commissionKobo`, `netEarningsKobo`, `fulfillmentStatus`, and tracking fields.
9. `/payments/{paymentId}` — Payment verification records tied to Paystack/Flutterwave references.
10. `/ledgerTransactions/{txId}` — Immutable append-only financial ledger (`customer_payment`, `seller_gross_sale`, `platform_commission`, `net_seller_earning`, `payout`).
11. `/payouts/{payoutId}` — Seller withdrawal requests & settlement tracking.
12. `/reviews/{reviewId}` — Verified product reviews aggregated atomically onto `/products/{productId}`.
13. `/coupons/{couponId}` & `/promotions/{promotionId}` — Promotional banners, flash deals, and discount codes.
14. `/notifications/{notificationId}` — User/seller/admin alerts.
15. `/supportTickets/{ticketId}` & `/disputes/{disputeId}` — Customer service & escrow dispute arbitration threads.
16. `/countries/{countryId}` & `/platformSettings/{settingId}` — Currency/shipping configuration and marketplace policies.
17. `/auditLogs/{logId}` — Immutable log of admin actions.
18. `/newsletterSubscribers/{subId}` — Storefront newsletter signups.
