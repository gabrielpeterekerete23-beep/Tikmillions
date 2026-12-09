# Security Specification & Payload-First TDD Plan

## 1. Data Invariants
1. **Identity & Privilege Escalation**: A user creating `/users/{uid}` MUST NOT assign themselves `seller`, `support`, `admin`, or `super_admin` roles (`role == 'customer'`, `status == 'active'`). Only verified admins can elevate roles or create `/admins/{uid}` records.
2. **PII Isolation**: Private user data (`email`, `phone`, addresses) resides in `/users/{uid}/private/{docId}` and `/users/{uid}/addresses/{addressId}` and is strictly readable/writable only by `request.auth.uid == uid` or verified admins.
3. **Seller Approval Gate**: Products under `/products/{productId}` can only be created by a user whose `sellerId` references an existing active `/sellers/{sellerId}` document where `ownerId == request.auth.uid`, and `sellerOwnerId == request.auth.uid`.
4. **Seller Order Isolation**: Sellers can only read and update fulfillment fields (`fulfillmentStatus`, `trackingNumber`, `carrierName`, `estimatedDelivery`, `updatedAt`) on `/sellerOrders/{sellerOrderId}` where `sellerOwnerId == request.auth.uid`. Sellers can never modify `paymentStatus`, `subtotalKobo`, `commissionKobo`, or `netEarningsKobo`.
5. **Financial Ledger Immutability**: `/ledgerTransactions/{txId}` and `/auditLogs/{logId}` are append-only and cannot be updated or deleted by any client user.
6. **Temporal & ID Integrity**: All document IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), all strings enforce bounded `.size()` limits, and `createdAt` / `updatedAt` timestamps must match `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Self-Admin Escalation**: Customer writes `/users/{uid}` with `{ role: 'super_admin' }`.
2. **Admin Record Forgery**: Non-admin creates `/admins/{uid}` with `{ role: 'admin' }`.
3. **PII Cross-Read**: User A attempts `get` on `/users/{userB}/private/profile` or `/users/{userB}/addresses/addr1`.
4. **Shadow Field Injection on User Update**: User A updates `/users/{userA}` with `{ displayName: 'New', role: 'admin' }`.
5. **Unapproved Seller Product Creation**: User A creates `/products/p1` pointing to a `sellerId` owned by User B or a non-existent seller.
6. **Cross-Seller Product Tampering**: Seller A attempts to update price/stock on Seller B's product.
7. **Seller Financial Tampering**: Seller A updates `/sellerOrders/so1` attempting to alter `netEarningsKobo` or `paymentStatus: 'paid'`.
8. **Customer Order Price Forgery**: Customer updates `/orders/ord1` attempting to lower `totalKobo` after creation.
9. **Cross-Customer Order Snooping**: Customer A queries `/orders` or reads `/orders/ord_userB`.
10. **Ledger Deletion / Modification**: Any user attempts `update` or `delete` on `/ledgerTransactions/tx1`.
11. **Self-Approval of Seller Application**: Applicant updates `/sellerApplications/app1` setting `status: 'approved'`.
12. **ID Poisoning / Unbounded String**: Client attempts to write a 2KB document ID or 50KB description string exceeding `maxLength`.
