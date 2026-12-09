# Meridian Multi-Vendor Marketplace

An AliExpress-style multi-vendor e-commerce platform built with React, TypeScript, Tailwind CSS, Express, Firebase Authentication, Cloud Firestore, Firebase Storage, and Paystack/Flutterwave payment adapters — architected for Nigeria first (`NGN` / kobo integer pricing) with multi-country currency expansion.

## Core Interfaces

1. **Customer Storefront**: Responsive catalog discovery, keyword search, category/price/rating/stock filters, flash deals, product detail view with variant SKU/stock/price switching, zoomable gallery, verified reviews, Schema.org JSON-LD product SEO, multi-vendor cart drawer, and unified checkout splitting parent orders into independent `sellerOrders`.
2. **Customer Account**: Order history with per-vendor tracking & escrow disputes, wishlist, saved Nigerian/international delivery addresses, support tickets, notifications, and profile settings.
3. **Seller Dashboard**: KYC onboarding application with bank settlement info & optional Firebase Storage document upload, store profile/policies editor, product inventory CRUD with variant builder & Storage photo uploads, isolated sub-order fulfillment updates, earnings analytics, ledger history, and payout requests.
4. **Administrator Console**: Protected behind verified email + `/admins/{uid}` rules (`tikmillions@gmail.com` bootstrapped). Manage users/roles/status, approve KYC seller applications, moderate product listings, settle seller payouts, configure categories/banners/coupons, resolve disputes, inspect immutable audit logs, and explicitly trigger development seed data.

## Environment Variables & Payment Gateways

Copy `.env.example` to `.env` for local or server deployments:
- `PAYSTACK_SECRET_KEY` / `PAYSTACK_PUBLIC_KEY` (optional in local development; when omitted, checkout uses HMAC-signed **Test Sandbox Mode** with clear UI status).
- `FLUTTERWAVE_SECRET_KEY` / `FLUTTERWAVE_PUBLIC_KEY` / `FLUTTERWAVE_WEBHOOK_HASH` (optional in local development; required for live Flutterwave redirect & webhook verification).
- `PAYMENT_SIGNING_SECRET` (optional stable HMAC secret for sandbox mode).

## Firebase Setup Notes

- Google Sign-In works immediately via Firebase Auth.
- To enable Email/Password registration & login in production, ensure **Email/Password** is enabled under **Firebase Console -> Authentication -> Sign-in method**.
- Firestore Security Rules (`/firestore.rules`) enforce strict PII isolation, verified email checks for writes, immutable ledger records, and atomic checkout/review guards.

## Verification Scripts

- `npm test` — Run Vitest unit & Firestore rules static audit tests.
- `npm run lint` — TypeScript check (`tsc --noEmit`).
- `npm run build` — Production Vite bundle.
- `npx eslint firestore.rules` — Official `@firebase/eslint-plugin-security-rules` security lint.
