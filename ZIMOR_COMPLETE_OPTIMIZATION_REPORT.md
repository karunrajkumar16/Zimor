# ZIMOR — Complete Performance & Security Optimization Report

**Date:** December 24, 2026  
**Scope:** Phases 1 through 8 across Backend (`zimor`) and Frontend (`zimor-frontend`)

> **Measurement Note:** Code-level correctness, security guards, build outputs, local production servers, and unit assertions are directly verified. Percentage reductions in production Vercel Fluid Active CPU and Fast Data Transfer are expected outcomes of the mechanisms below and cannot be asserted as measured percentages without post-deploy Vercel telemetry.

---

## 1. Backend Optimizations (Phases 1, 2, 7, 8)

### Express & Vercel Serverless (`backend/src/server.ts`, `backend/vercel.json`)
- **Removed global `app.set('json replacer', ...)`:** Eliminated the recursive key-by-key JSON visitor on every Express `res.json()` response (especially large catalog/orders/analytics payloads) and aligned API responses with direct Cloudinary CDN URLs.
- **Edge-aware compression gating:** Gated Express `compression()` with `if (!process.env.VERCEL)` so Node.js no longer spends Fluid Active CPU running zlib before Vercel Edge applies native edge compression (`br`/`gzip`), while preserving local/standalone compression.
- **Tightened `backend/vercel.json` rewrites:** Replaced catch-all `/(.*)` -> `/api` with explicit `/api/(.*)`, `/api`, `/health`, and `/`. Random 404/bot scanner paths now terminate at Vercel Edge instead of cold-starting Express lambdas.

### Caching, Auth & Controller CPU (`readCache.ts`, `auth.ts`, CMS & Reviews & Fulfillment)
- **Serverless `readCache.ts` + `dedupeInFlight`:** Added single-flight in-flight coalescing across concurrent requests (`mongodb-provider.ts`) and bounded key-aware serverless TTLs (`categories:*` 60s, `content:*` 30s, `reviews:*` 15s), keeping `products:*`/`product:*` at `0ms` cross-request TTL under Vercel so stock levels stay consistent across concurrent instances.
- **Admin auth 30s verified-record cache (`backend/src/middleware/auth.ts`):** Added `ADMIN_RECORD_CACHE_TTL_MS = 30_000` (capped at 50 entries) + `dedupeInFlight` around `db.getAdminByEmail()`, while still enforcing live JWT signature/expiration verification and `isApprovedAdminEmail()` on every single request. Exported `invalidateAdminAuthCache()`.
- **Eliminated GET-time MongoDB writes (`visualMediaController.ts`, `aboutMediaController.ts`, `shopByProfessionController.ts`):** `getVisualMedia`, `getAboutMedia`, and `readProfessionState(false)` merge defaults strictly in memory on `GET` requests instead of writing documents/keys to MongoDB during public reads.
- **Removed cold-start `$nin` review probe & $O(P \times R)$ sync (`reviewController.ts`, `reviewReconciliation.ts`):** Removed `ensureLegacyReviewsMigratedOnce()` from public `getReviews` / `getProductReviewStatsHandler` (kept on admin `getAdminReviewsHandler`), fixed `syncAllProductReviewStats` to deduplicate via $O(1)$ `Map`/`Set` in $O(P+R)$ time, and replaced `$regex` purchase check in `createReview` with indexed lowercase `customerEmail` lookup.
- **Parallelized `cancelOrder` restock (`orderController.ts`):** Replaced sequential `await ProductModel.findOneAndUpdate` + `InventoryMovementModel.create` loop with `Promise.all` + single `InventoryMovementModel.insertMany`.
- **Disabled serverless orphan timers (`mockShiprocketProvider.ts`):** Guarded `startAutomatedTimelineSimulation` with `if (process.env.VERCEL === '1') return;`.

### MongoDB Pooling, Projections, Analytics & Indexes (Phase 2B)
- **Serverless connection config (`backend/src/db/mongodb.ts`) & `backend/scripts/ensure-indexes.ts`:** Set `autoIndex: !config.isProduction`, `maxPoolSize: 5`, `maxIdleTimeMS: 60000`, and added `backend/scripts/ensure-indexes.ts` for explicit out-of-band `syncIndexes()`.
- **Schema index deduplication & TTL (`Order.ts`, `Product.ts`, `Review.ts`, `MediaItem.ts`, `WebhookEvent.ts`, `LoginAttempt.ts`):** Removed redundant single-field `index: true` properties already covered by `unique: true` or compound leading keys; added 30-day TTL index `{ createdAt: 1 }, { expireAfterSeconds: 2592000 }` on `WebhookEventSchema`.
- **Single-pass `adminController.getStats`:** Applies `?range=` (`7d`/`30d`/`90d`/`12m`/`all`) at MongoDB `createdAt` level, uses `CustomerModel.countDocuments()`, projects minimal fields on `ProductModel` and `OrderModel`, computes KPIs + rolling dynamic daily/weekly/monthly/quarterly/yearly series in a single $O(O)$ pass (eliminating nested loops and hardcoded `'2026'`/`Jun-Nov` dates).
- **Projected & paginated list queries (`orderController.ts`, `customerController.ts`, `paymentController.ts`, `mongodb-provider.ts`):** Project `-auditLogs -webhookEventsProcessed -shiprocketWebhookEventsProcessed` in `getOrders`, load only minimal order fields for matched customers in `getCustomers`, and support bounded `?page=&limit=` (`max 500`) across orders, customers, and payments while preserving `{ orders }`, `{ customers, summary }`, and `{ payments }` response keys.

### Security, Rate Limiting & Upload Hardening (Phase 7)
- **Atomic & distributed rate limiter (`backend/src/auth/rateLimiter.ts`):** Fixed `recordFailedLogin` read-then-write race via atomic MongoDB `findOneAndUpdate({ $inc: { count: 1 } })`, bounded in-memory `attemptStore` to `2000` entries, and added serverless-compatible `createRateLimitMiddleware` backed by `LoginAttemptModel` TTL counters across `orders`, `payments/checkout`, `promotions/validate`, `reviews*`, `shipping/serviceability`, `meta/events`, `auth/customer/register`, and `auth/google*`.
- **Fixed `customerRegister` counter (`authController.ts`):** Records failed attempts cleanly via `recordFailedLogin(rateKey)`, clears counters with `recordSuccessfulLogin(rateKey)` on success, and unifies cookies via `setCustomerSessionCookies`.
- **Route authorization & PII protection:** Protected `GET /api/media` (`mediaRoutes.ts`) and `GET /api/shipping/status` (`shippingRoutes.ts`) with `requireAdminAuth`; protected `GET /api/orders/:id` (`orderRoutes.ts` + `orderController.ts`) with `authenticateCustomerOrAdmin` and customer/admin ownership verification; hardened `GET /api/orders/track` to redact PII (returning non-PII summary fields needed by `/checkout/success`) unless verified by customer/admin session or matching `email`.
- **Checkout & Webhook hardening:** Rejected `createPaymentOrder` requests without valid catalog `items` (eliminating `clientAmount` bypass); removed client-controlled `orderData.shipping` override in `createOrder`; required `RAZORPAY_WEBHOOK_SECRET` when `config.isProduction` is true; tightened `cleanupReviewPhotosHandler` strictly to max 5 `zimor/reviews/` IDs; added 5MB / 1-file `reviewUpload` Multer middleware (`middleware/upload.ts`, `reviewRoutes.ts`) with filename sanitization.

---

## 2. Frontend Optimizations (Phases 1, 3, 4, 5, 6)

- **Direct Cloudinary CDN delivery (`frontend/src/lib/cloudinaryUrl.ts`, `frontend/src/lib/serverStorefrontData.ts`, `frontend/src/app/robots.ts`):** Rewrote `toPublicMediaUrl`, `optimizeCloudinaryImageUrl`, `optimizeCloudinaryVideoUrl`, `toPublicAbsoluteMediaUrl`, and default URLs so `imageLoader.ts` (`next/image`), `<video>` tags, and SSR props emit `https://res.cloudinary.com/kbeyfu3d/...` (`f_auto,q_auto[,w_...,c_limit]` and `f_mp4,vc_h264,q_auto`) directly instead of proxying bytes through Vercel `/media/*` rewrites. Retained `/media/*` rewrites in `next.config.mjs` solely for legacy links and removed `/media/` from `robots.ts` `allow`.
- **Proxy single-flight & targeted ISR (`frontend/src/app/api/[[...path]]/route.ts`):** Added `inFlightPublicGets` coalescing, fixed `api-media-config` tag invalidation key matching, and scoped `triggerStorefrontRevalidation` to mutated product/content slugs and paths (`revalidate: 120` on catalog routes, `300` on `/about`).
- **SSR & lazy loading (`contact/page.tsx`, `contact/ContactClient.tsx`, `ProductContext.tsx`, `ProductDetailView.tsx`, `AnnouncementBar.tsx`, `AuthContext.tsx`, `Header.tsx`):** Converted `/contact` to ISR (`120s`) eliminating client CMS mount fetch; introduced `zimor_customer_hint=1` to skip anonymous `/api/auth/customer/me` requests; deferred catalog loading on editorial/cart/checkout pages; cached announcements (`120s` `sessionStorage`); removed PDP `?fresh=1` mount fetch in favor of a `30s` focus cooldown; stabilized `HomePage` `initialReels`.
- **Video & Timer CPU reductions (`LifestyleDiscovery.tsx`, `ShopByVideo.tsx`, `HeroBanner.tsx`, `AnnouncementBar.tsx`):** Switched Crafted video to `preload="metadata"`, removed redundant `videoEl.load()` & `isPlaying` re-renders in `ShopByVideo`, and paused `HeroBanner` and `AnnouncementBar` rotation intervals when `document.visibilityState === 'hidden'`.
- **Admin Dashboard polling (`frontend/src/app/admin/layout.tsx`):** Switched polling from `15s` active / `60s` hidden full-list fetches to `60s` visibility-only `/api/admin/notifications/unread-count` checks, fetching the full `/api/admin/notifications?limit=25` list only on mount or when unread count rises, with zero polling in hidden tabs.
- **Meta CAPI double-hop reduction (`frontend/src/lib/metaPixel.ts`):** Added `skipServerCapi: true` inside `trackMetaPageView()` so page views execute cleanly via client `fbq('track', 'PageView')` while preserving consented Server CAPI + deduplication on high-intent funnel events (`ViewContent`, `Search`, `AddToCart`, `AddToWishlist`, `InitiateCheckout`, `AddPaymentInfo`) and server-verified `Purchase`.

---

## 3. Complete List of Modified / Created Files

**Backend (`backend/`):**
- `src/server.ts`, `vercel.json`, `scripts/ensure-indexes.ts` *(new)*
- `src/db/mongodb.ts`, `src/db/providers/interface.ts`, `src/db/providers/json-provider.ts`, `src/db/providers/mongodb-provider.ts`
- `src/db/models/Order.ts`, `Product.ts`, `Review.ts`, `MediaItem.ts`, `WebhookEvent.ts`, `LoginAttempt.ts`
- `src/middleware/auth.ts`, `src/middleware/upload.ts`, `src/auth/rateLimiter.ts`
- `src/utils/readCache.ts`, `src/utils/reviewReconciliation.ts`, `src/shipping/mockShiprocketProvider.ts`
- `src/controllers/adminController.ts`, `customerController.ts`, `orderController.ts`, `paymentController.ts`, `reviewController.ts`, `authController.ts`, `visualMediaController.ts`, `aboutMediaController.ts`, `shopByProfessionController.ts`
- `src/routes/index.ts`, `authRoutes.ts`, `mediaRoutes.ts`, `metaRoutes.ts`, `orderRoutes.ts`, `paymentRoutes.ts`, `promotionRoutes.ts`, `reviewRoutes.ts`, `shippingRoutes.ts`

**Frontend (`frontend/`):**
- `src/app/api/[[...path]]/route.ts`, `src/app/robots.ts`
- `src/app/page.tsx`, `shop/page.tsx`, `category/[slug]/page.tsx`, `product/[slug]/page.tsx`, `about/page.tsx`, `contact/page.tsx`, `contact/ContactClient.tsx` *(new)*
- `src/app/admin/layout.tsx`
- `src/lib/cloudinaryUrl.ts`, `src/lib/serverStorefrontData.ts`, `src/lib/metaPixel.ts`
- `src/context/AuthContext.tsx`, `src/context/ProductContext.tsx`
- `src/components/home/HeroBanner.tsx`, `LifestyleDiscovery.tsx`, `ShopByVideo.tsx`
- `src/components/layout/AnnouncementBar.tsx`, `Header.tsx`
- `src/components/product/ProductDetailView.tsx`

---

## 4. Behavioral & API Compatibility Notes
- Public API contracts remain compatible (`/api/orders`, `/api/customers`, `/api/payments` still return `{ orders }`, `{ customers, summary }`, `{ payments }` alongside additive `pagination`).
- `GET /api/media` and `GET /api/shipping/status` now require admin session (`401` unauthenticated) — all callers reside in `/admin/*`.
- `GET /api/orders/:id` now requires customer or admin authentication + ownership (`401`/`403`); guest confirmation uses `/api/orders/track?orderNumber=...` which redacts PII unless authenticated or email-verified.
- `POST /api/checkout/create-payment` now strictly requires valid `items` (`400` if omitted).
