# ZIMOR — Complete Performance, Fluid Active CPU, MongoDB & Vercel Infrastructure Audit

**Audit Date:** December 24, 2026  
**Scope:** Full read-only technical audit of `frontend/` (`zimor-frontend`, Next.js) and `backend/` (`zimor`, Express.js on Vercel)  
**Target Environment:** Vercel Hobby Plan (Fluid Compute), MongoDB Atlas, Cloudinary, Razorpay, Shiprocket, Meta CAPI  
**Observed Historical Dashboard Figures (Context Only — Not Direct Code Attribution):**
- **Backend (`zimor`):** Fluid Active CPU `2h 55m` | Function Invocations `29.7K` | Fluid Provisioned Memory `18.4 GB-Hrs`
- **Frontend (`zimor-frontend`):** Fluid Active CPU `1h 12m` | Function Invocations `40.6K` | Fluid Provisioned Memory `26.3 GB-Hrs` | CDN Requests `313K` | Fast Data Transfer `20.37 GB` | ISR Reads `124K` | ISR Writes `37.7K`

> **Methodology & Epistemic Note:** Zero source files, dependencies, or deployment configs were modified during this audit. Every code-level inefficiency documented below is directly observed in the repository. Where actual production share of `4h 07m` combined Fluid Active CPU depends on live traffic distribution, bot volume, or upstream API latency, it is explicitly separated into **Confirmed Code Issues**, **Probable Contributors**, and **Areas Requiring Production Telemetry**.

---

## 1. Executive Summary

The codebase reveals **structural amplification loops across caching, SSR/ISR, API proxying, MongoDB execution, and media delivery** that readily explain why both Vercel projects experience disproportionate Fluid Active CPU, Function Invocations (`70.3K` combined), ISR Writes (`37.7K`), and Fast Data Transfer (`20.37 GB`) relative to a boutique catalog storefront:

1. **Serverless caching is effectively short-circuited on both tiers.** On the backend, `readCache` (`backend/src/utils/readCache.ts`) disables itself unconditionally whenever `VERCEL` is set (`0%` hit rate in production), forcing cold and warm DB roundtrips. Meanwhile, `frontend/src/lib/serverStorefrontData.ts` appends `?fresh=1` to **every** SSR/ISR backend request, and `frontend/src/app/api/[[...path]]/route.ts` acts as a Node.js Fluid reverse proxy buffering responses into `ArrayBuffer`s with a container-local `Map`.
2. **Homepage (`/`), `/shop`, `/category/[slug]`, and `/product/[slug]` suffer from high ISR churn (`124K` reads / `37.7K` writes).** Despite `page.tsx` declaring `revalidate = 60`, `getShopByProfessionServer()` overrides the homepage ISR lifetime down to **15 seconds**. Worse, every checkout order, payment verification, webhook, or review calls blanket `revalidatePath('/', '/shop', '/category/[slug]', '/product/[slug]', '/about')` alongside `revalidateTag`, invalidating all product and category caches globally.
3. **Every anonymous page load triggers multiple uncached serverless invocations.** Global `<AuthProvider>` unconditionally calls `GET /api/auth/customer/me` (even with no cookie/token), global `<AnnouncementBar>` fetches `/api/content/announcements`, non-catalog pages trigger `ProductContext` (`/api/products` + `/api/categories`), `ProductDetailView` re-fetches `/api/products/slug/:slug?fresh=1` on mount **and** fires twice on tab switch (`focus` + `visibilitychange`), `MetaPixel` posts `POST /api/meta/events` per navigation/action, and `/admin` polls `/api/admin/notifications` every `15s`.
4. **Heavy Node.js CPU & Memory overhead in Express (`zimor` — `2h 55m` Active CPU).** `backend/src/server.ts` runs a global `app.set('json replacer', ...)` callback on every string inside every JSON response (defeating V8 native `JSON.stringify`) plus in-process zlib `compression`, while `mongodb.ts` leaves Mongoose `autoIndex: true` on cold starts across 13 models (~45+ indexes), `adminController.getStats` and `customerController.getCustomers` pull entire unbounded collections (including `auditLogs`) into memory for $O(P \times O)$ loops, and `backend/vercel.json` routes `/(.*)` including 404/bot probes through the monolithic Express function.
5. **Fast Data Transfer (`20.37 GB`) is amplified by Vercel media proxying.** `frontend/next.config.mjs` defines 6 external rewrites for `/media/image/*` and `/media/video/*`, forcing all Cloudinary images and autoplaying MP4 videos (`LifestyleDiscovery` `preload="auto"`, `ShopByVideo` `videoEl.load()`) to stream through Vercel instead of serving directly from `res.cloudinary.com`.

---

## 2. Project Architecture Overview

### Frameworks, Runtimes & Key Dependencies
| Layer | Stack & Versions (Verified from `package.json`) | Entrypoint / Runtime |
|---|---|---|
| **Frontend (`zimor-frontend`)** | Next.js `^15.1.7` (App Router, build logs show `15.5.29`), React `^19.0.0`, TypeScript `^5.7.3`, Tailwind CSS `^3.4.17`, `lenis` `^1.3.27`, `lucide-react` `^1.16.0`, `xlsx` `^0.18.5` | Vercel Next.js App Router; self-hosted `inter.woff2` font; custom Cloudinary image loader (`src/lib/imageLoader.ts`) |
| **Backend (`zimor`)** | Node.js ESM (`"type": "module"`), Express `^4.21.2`, Mongoose `^9.2.1`, TypeScript `^5.7.2`, `bcryptjs` `^3.0.3`, `compression` `^1.8.2`, `pdfkit` `^0.21.0`, `multer` `^1.4.5-lts.1`, `razorpay` `^2.9.6`, `cloudinary` `^2.9.0`, `google-auth-library` `^11.3.4` | Vercel Serverless Function (`backend/api/index.js` & `backend/api/[...all].js` -> `dist/serverless.js`) |
| **Database** | MongoDB Atlas via Mongoose (`MongoDatabaseProvider`), optional local JSON mock provider | Pooled Mongoose singleton (`maxPoolSize: 10`, `maxIdleTimeMS: 30000`) |
| **Integrations** | Cloudinary (images/videos), Razorpay (orders/capture/refunds/webhooks), Shiprocket (auth/pickup/serviceability/AWB/tracking), Google OAuth 2.0, Meta Conversions API (`graph.facebook.com`) & Pixel (`fbevents.js`) | Server-to-server HTTPS + client embeds |

### Complete Request Lifecycle Mapping

#### Pattern A — Storefront Initial Page Load (`/` example)
`Customer Browser` -> `Vercel Edge CDN`:
1. If ISR cache stale (`15s` on `/` due to `visual-media/profession`, `60s` on `/shop`, `/category/[slug]`, `/product/[slug]`, `/about`) -> invokes `zimor-frontend` Next.js Server Component:
   - Calls `serverStorefrontData.ts` -> appends **`?fresh=1`** -> direct HTTPS `fetch` to `BACKEND_URL` (`zimor` project).
2. `zimor` Backend (`backend/vercel.json` rewrite -> `dist/serverless.js`):
   - Runs `compression`, CORS, `cookieParser`, `express.json`, `console.log('[API] ...')`, route matching.
   - `cacheHeaders.ts` sees `?fresh=1` -> sets `private, no-store`; `readCache.ts` returns `undefined` (serverless bypassed).
   - `mongodb-provider.ts` connects (`connectToDatabase()`) -> queries MongoDB Atlas -> maps/sorts in JS -> `res.json()` runs global `json replacer` on every string -> `compression` gzips payload in Node CPU.
3. Next.js SSR serializes HTML + RSC payload and writes ISR entry (`ISR Write`).
4. On client hydration (`StorefrontLayoutWrapper.tsx`):
   - `AuthProvider` -> **`GET /api/auth/customer/me`** -> `frontend/src/app/api/[[...path]]/route.ts` -> `zimor` -> MongoDB (`Customer` + `Order` scan).
   - `AnnouncementBar` -> **`GET /api/content/announcements`** -> `api/[[...path]]/route.ts` -> `zimor` -> MongoDB `SiteContent`.
   - On non-catalog routes (`/about`, `/faq`, `/policy`, `/cart`, `/checkout`, `/contact`, `/account`, `/wishlist`): `ProductProvider` (`0ms` fallback timer) -> **`GET /api/products`** + **`GET /api/categories`** -> `api/[[...path]]/route.ts` -> `zimor`.
   - On `/product/[slug]`: `ProductDetailView` immediately fires **`GET /api/products/slug/:slug?fresh=1`** (bypassing proxy & backend caches) + duplicates on `focus` & `visibilitychange`.
   - Every image & MP4 video (`/media/image/*`, `/media/video/*`) hits Vercel Edge external rewrites (`next.config.mjs`) proxying Cloudinary bytes through Vercel Fast Data Transfer.
   - If Meta consent granted: `MetaPixel` fires `POST /api/meta/events` -> `api/[[...path]]/route.ts` -> `zimor` -> SHA-256 hashing + `fetch` to Facebook Graph API.

---

## 3. Root Cause Analysis (Telemetry Attribution vs. Confirmed Code Causes)

| Observed Metric | Confirmed / Probable Code-Level Drivers | Missing Telemetry Needed for Exact Attribution |
|---|---|---|
| **Backend Fluid Active CPU (`2h 55m` on `29.7K` invocations = ~353ms avg CPU/req)** | 1. **Confirmed:** `server.ts` global `json replacer` walking every string on every `res.json()` + in-process Node zlib `compression`.<br>2. **Confirmed:** `readCache` completely disabled in Vercel -> 100% cache misses on uncached/bypassed routes, running Mongoose hydration + JS sorting repeatedly.<br>3. **Confirmed:** Unbounded full-collection scans & nested loops in `/api/admin/stats`, `/api/customers`, `/api/orders`, `/api/payments`, `/api/reviews/admin`, and `reviewReconciliation`.<br>4. **Confirmed:** `autoIndex` checks across 13 models / ~45+ indexes on every cold start.<br>5. **Confirmed:** Pure-JS `bcryptjs` (`customerLogin`, `customerRegister`, `verifyAdminCredentials`), unawaited background `setTimeout`s (`MockShiprocketProvider`), and unindexed/regex MongoDB queries (`getProducts` search, `createReview` purchase lookup).<br>6. **Probable:** External HTTP wait/retry overhead (Razorpay without timeout, chained Shiprocket `8s` timeouts, Google OAuth double retry loop, Cloudinary Admin API) if upstream is slow. | Per-route invocation count, p50/p95 Active CPU ms, cold-start % on `zimor`, and `GET /*` 404/bot path distribution in Vercel Logs. |
| **Frontend Fluid Active CPU (`1h 12m` on `40.6K` invocations)** | 1. **Confirmed:** API catch-all `frontend/src/app/api/[[...path]]/route.ts` runs inside Vercel Node runtime on every browser `/api/*` request (buffering `ArrayBuffer`s, building headers, retries).<br>2. **Confirmed:** Forced per-visit invocations from `AuthContext` (`/api/auth/customer/me`), `AnnouncementBar` (`/api/content/announcements`), `ProductContext` (on non-catalog pages), `ProductDetailView` (`?fresh=1` + focus/visibility double fire), `MetaPixel` (`POST /api/meta/events`), and Admin `15s` notification polling.<br>3. **Confirmed:** Continuous SSR/ISR re-rendering (`15s` effective `/` revalidate, `?fresh=1` in `serverStorefrontData.ts`, blanket `revalidatePath` on orders/payments/reviews). | Split of `40.6K` invocations across `/api/[[...path]]`, SSR route renders, and `/_next/data` or `/sitemap.xml`. |
| **ISR Reads (`124K`) & ISR Writes (`37.7K`)** | 1. **Confirmed:** Hidden **15-second** `revalidate` on `/` (`serverStorefrontData.ts:143`), `60s` on `/shop`, `/category/[slug]`, `/product/[slug]`, `/about`.<br>2. **Confirmed:** `api/[[...path]]/route.ts:136-188` triggers `revalidateTag` + blanket `revalidatePath('/', '/shop', '/category/[slug]', '/product/[slug]', '/about')` on every order creation, Razorpay payment verification, webhook, review, and CMS mutation. `37.7K` writes / `124K` reads (~1 write per 3.3 reads) is a textbook symptom of short `15s–60s` TTLs combined with frequent programmatic `revalidatePath` purges. | Vercel ISR analytics breakdown by route path (`/`, `/product/[slug]`, `/shop`) and rate of `X-Storefront-Revalidated: true` events. |
| **Fast Data Transfer (`20.37 GB`) across `313K` CDN Requests** | 1. **Confirmed:** `next.config.mjs:33-58` rewrites all `/media/image/*` & `/media/video/*` assets to `res.cloudinary.com`, proxying all image & MP4 video bytes through Vercel Edge.<br>2. **Confirmed:** `LifestyleDiscovery.tsx:719` (`preload="auto"` autoplaying craftsmanship video) & `ShopByVideo.tsx:93-101` (`videoEl.load()` on up to 5 reels at `250px` rootMargin).<br>3. **Confirmed:** `robots.ts:8` allows bots on `/media/`. | Edge bandwidth breakdown by path prefix (`/media/video/*` vs `/media/image/*` vs `/_next/static/*` vs HTML/JSON). |

---

## 4. Backend Performance Findings

| Endpoint / Module | File & Symbol | Confirmed Finding |
|---|---|---|
| Global Express App | `backend/src/server.ts:19-37` | **1) Global `json replacer`** runs `(key, value)` JS callback on every property in every `res.json()`, blocking V8's fast C++ serialization path.<br>**2) In-process `compression`** gzips responses >= 512B on serverless CPU even though Vercel Edge already handles client compression.<br>**3) Dual router mount** (`L115-116`: `/api` and `/`) + **`backend/vercel.json:1-13`** catch-all `/(.*)` wakes Express for arbitrary non-API 404/bot paths. |
| Cache Layer | `backend/src/utils/readCache.ts:11-44` | `IS_MULTI_INSTANCE_SERVERLESS` disables `readCache.get()` and `readCache.set()` completely under Vercel. Zero in-memory coalescing or short-TTL protection inside warm Fluid instances. |
| Admin Auth Middleware | `backend/src/middleware/auth.ts:54-59` (`requireAdminAuth`) | Executes `await db.getAdminByEmail(normalizedEmail)` on **every** admin API request after HMAC token verification (unlike `authenticateCustomerOrAdmin` at L83–94 which trusts signed token + approved-email check). |
| `GET /api/admin/stats` | `backend/src/controllers/adminController.ts:31-387` (`getStats`) | Fetches **all** `Products`, `Orders`, and `Customers` (`Promise.all`, zero `.select()`, zero `.limit()`), pulling large `auditLogs` and `trackingHistory`. Accepts `?range=30d` (L39, L361) **without ever filtering orders by date**. Runs $O(P \times O)$ JS loops across 6 months (`L190-235`) + hardcoded `'2026'` strings. |
| `GET /api/customers` | `backend/src/controllers/customerController.ts:5-145` (`getCustomers`) | Unbounded `db.getCustomers()` + unbounded `db.getOrders()` (pulling full `Order` docs including `auditLogs`) with zero pagination. |
| `GET /api/orders` & `GET /api/payments` | `orderController.ts:31-42`, `mongodb-provider.ts:214-226`, `paymentController.ts:998-1063` | `getOrders` returns all historical orders with full nested `auditLogs` & `trackingHistory`, no `.select()` or `.limit()`. `getPayments` projects fields but lacks pagination/limits. |
| `GET /api/auth/customer/me` | `backend/src/controllers/authController.ts:618-678` (`customerMe`) | Sequential queries: `Customer` lookup then unbounded `OrderModel.find({ $or: [{ customerId }, { customerEmail }] }).select('-auditLogs').sort({ createdAt: -1 })`. |
| Review Reconciliation & Queries | `reviewController.ts:29-47`, `reviewReconciliation.ts:8-13,74-144`, `mongodb-provider.ts:361-569` | Cold-start `ReviewModel.exists($or/$nin)` probe on public review routes; `syncAllProductReviewStats` executes $O(P \times R)$ `.filter()` inside product loop despite pre-building a `Map`; `getAdminReviews` unconditionally runs full `ReviewModel.aggregate` + fetches all products + $O(R_{\text{page}} \times P)$ `.find()` fallback; `GET /api/reviews` without `slug` is unbounded. |
| `GET` Routes Mutating DB | `visualMediaController.ts:377-380`, `aboutMediaController.ts:90-107`, `shopByProfessionController.ts:282-294` | Write defaults back to `SiteContent` via `upsertContent` (`findOne` + `findOneAndUpdate` = 2 DB calls) during `GET` handling if keys are absent. |
| Sequential Write Loops | `orderController.ts:467-488` (`cancelOrder`), `L1033-1154`, `contentController.ts:39-62`, `rateLimiter.ts:119-157` | Sequential `await` inside `for..of` loops restoring stock & creating `InventoryMovement`; up to 5 sequential DB ops in `PUT /api/content/:page`; non-atomic read-then-write in `recordFailedLogin`. |
| Crypto Hashing (`bcryptjs`) | `backend/src/auth/index.ts:292`, `authController.ts:731,788,801` | Pure-JS `bcryptjs` (cost 10) blocks the Node event loop ~60–120ms per login/register call; `customerRegister` never calls `recordFailedLogin`, leaving registration hashing unthrottled. |
| Media & Invoice | `middleware/upload.ts:4-11`, `reviewController.ts:194-253`, `invoiceService.ts:7-382` | `multer.memoryStorage()` allows up to **50MB** in Node RAM before `uploadReviewPhoto` checks its 5MB limit; `GET /api/media` calls unauthenticated `cloudinary.api.resources(max_results: 500)`; `downloadOrderInvoice` builds `pdfkit` PDF uncached per download. |
| Upstream Timeouts & Timers | `mockShiprocketProvider.ts:164-200`, `razorpay-provider.ts:10-48`, `shiprocketService.ts:103-329`, `auth/index.ts:130-203` | `MockShiprocketProvider` schedules unawaited `setTimeout`s up to 50s post-response; `Razorpay` SDK has no timeout; `ShiprocketService` chains up to 24–32s of `8s` fetches (instance-local token lost on cold starts); Google OAuth nests `Gaxios` 3-retry inside a manual 3-attempt loop. |

---

## 5. MongoDB Performance Findings

### Connection Lifecycle & Cold-Start Indexing (`backend/src/db/mongodb.ts`)
- **Good:** Uses `global.mongooseCache` singleton with `readyState === 1` guard and listener cleanup (`disconnected`/`error`), preventing runaway connection proliferation inside a single warm container.
- **Problem 1 (`autoIndex: true` by default at `mongodb.ts:61-69`):** `opts` omits `autoIndex: false`. On every cold start importing all 13 models, Mongoose sends `createIndexes` commands for ~45+ declared indexes across MongoDB Atlas.
- **Problem 2 (`maxIdleTimeMS: 30000`):** Closes sockets after 30s idle inside warm Fluid containers, triggering fresh TLS + SCRAM-SHA-256 handshakes on intermittent traffic.
- **Problem 3 (Duplicate schema index declarations):** Multiple schemas declare both field-level `index: true` / `unique: true` AND explicit `Schema.index(...)` (e.g., `Product.ts` `sortOrder`/`sku`, `Order.ts` `status`/`paymentStatus`/`customerId`/`customerEmail`, `Review.ts` `productSlug`/`productId`/`status`/`customerId`/`customerEmail`, `Notification.ts` `read`, `MediaItem.ts` `folder`, `SiteContent.ts` `page`/`section`).

### Query Patterns, Missing Indexes & Write-Performance Tradeoffs

| Collection & Query Location | Current Query Pattern | Issue / Scan Type | Proposed Index / Query Refactor | Benefits vs. Write-Cost Tradeoff |
|---|---|---|---|---|
| `orders` (`reviewController.ts:335-359`) | `OrderModel.findOne({ $and: [{ $or: [{ customerId }, { customerEmail: $regex }] }, { $or: [{ 'items.slug' }, { 'items.productId' }] }] })` | **Unindexed subdocument scan** (`items.slug`, `items.productId` have no index) + case-insensitive `$regex` bypasses `{ customerEmail: 1 }`. | Normalize email lowercase (`customerEmail: emailLower` matches stored schema), add `{ customerId: 1, 'items.slug': 1 }` and `{ customerEmail: 1, 'items.slug': 1 }` (or move item match to app-level check over `{ customerEmail }` / `{ customerId }` projected to `{ items: 1 }`). | Querying `.find({ $or: [{ customerId }, { customerEmail: emailLower }] }, { 'items.slug': 1, 'items.productId': 1, status: 1 })` reuses existing `customerId`/`customerEmail` indexes with **zero extra write cost**. Adding multikey `items.slug` index speeds direct queries but adds ~1 index key write per line item. |
| `products` (`mongodb-provider.ts:62-84`) | `{ isFeatured: { $ne: true } }`, `{ isPublished: { $ne: false } }`, `new RegExp(search, 'i')`, JS `sortProductsByDisplayOrder` | **COLLSCAN** on search regex; `$ne` weakens compound index usage (`Product.ts:86-90`). | Convert regex search to bounded query / Atlas Search (or reuse cached storefront catalog client-side search like `Header.tsx` already does); normalize `isPublished`/`isFeatured` defaults in DB and query `{ isPublished: true }` equality. | Removing regex COLLSCAN avoids reading every product description on search; boolean equality eliminates unnecessary index entries scanned; zero extra write cost. |
| `reviews` (`mongodb-provider.ts:436-508`) | Unconditional `ReviewModel.aggregate([$group...])` + 6-field `new RegExp(search, 'i')` in `getAdminReviews`; unbounded `find({ status: 'approved' })` | Full collection aggregation on every admin reviews page load + COLLSCAN on search. | Maintain incremental review stats / cache summary counts + enforce `.limit()` on public `getReviewsBySlug`; replace multi-field regex where possible with `productSlug` / `status` equality filters. | Zero new indexes required; avoids scanning entire `reviews` collection per admin pagination click. |
| `mediaitems` (`mongodb-provider.ts:588-595`) | `MediaItemModel.find({ folder: new RegExp('^' + escaped) }).sort({ createdAt: -1 })` | Prefix regex range interferes with index sort `{ folder: 1, createdAt: -1 }`; unbounded return. | Match exact `folder` (when `folder` represents discrete buckets like `banners`, `products`, `reviews`) + add `{ folder: 1, createdAt: -1 }` compound index and `.limit()` pagination. | Eliminates blocking in-memory sort; minimal write cost on infrequent admin media uploads. |
| `webhookevents` (`WebhookEvent.ts:12-28`) | Logs every Razorpay webhook event forever (`timestamps: true`) | Unbounded collection growth over time; `paymentController.ts:749` also runs redundant `findOne` before `create`. | Add TTL index `{ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 30 }` (30 days) and rely solely on `eventId` unique key (`11000`) for idempotency. | Prevents unbounded storage/index bloat; minor background TTL purge overhead vs removing redundant `findOne` read on every webhook. |
| `notifications` (`Notification.ts` / `adminController.ts`) | Polled every `15s` via `GET /api/admin/notifications?limit=25` | Check composite index `{ read: 1, createdAt: -1 }` vs separate single-field scans (`admin` unread counts). | Use lightweight `/api/admin/notifications/unread-count` or `{ createdAt: -1 }` projection. | Eliminates sending full 25 notification payloads every `15s`. |

---

## 6. Frontend Performance Findings

1. **Unconditional Global API Requests (`StorefrontLayoutWrapper.tsx:34-71`):**
   - `AuthProvider` (`AuthContext.tsx:58-127`) executes `apiFetch('/api/auth/customer/me')` on **every** page load regardless of whether `zimor_customer_token` exists in storage or cookies look present. (Note: `zimor_customer_session` cookie may be `httpOnly`, so checking a non-sensitive boolean session-hint cookie or deferring `/me` until `/account`, `/checkout`, or session-hint cookie exists avoids invoking backend + MongoDB for 100% of anonymous landing traffic.)
   - `AnnouncementBar` (`AnnouncementBar.tsx:37-74`) fetches `/api/content/announcements` on every page load (never supplied via SSR props) and runs a `3.2s` `setInterval` + nested `250ms` `setTimeout` ticker on mobile (`lines 77-116`).
   - `ProductContext` (`ProductContext.tsx:76-132`) fires `GET /api/products` + `GET /api/categories` on every non-catalog route (`/about`, `/faq`, `/contact`, `/policy`, `/privacy-policy`, `/terms-of-service`, `/cart`, `/wishlist`, `/checkout`, `/account`) instead of fetching lazily when Search opens or using catalog data only on catalog pages.
   - `WishlistContext.tsx:23,55-73` subscribes to `useProducts()`, triggering downstream context updates across all `ProductCard` consumers when catalog loads.
2. **Double / Uncached Fetches on Product Pages (`ProductDetailView.tsx:82-111`):**
   - Fires `apiFetch('/api/products/slug/${slug}?fresh=1', { cache: 'no-store' })` immediately on mount (even though `ProductPage` just SSR'd it) **and** registers both `window.focus` and `document.visibilitychange` listeners (`L104-105`), firing **2 duplicate uncached backend requests** whenever a user returns to the browser tab.
3. **Client-Side Fetches on Static/Informational Pages (`contact/page.tsx:81-102`):**
   - `ContactPage` is `'use client'` and fetches `/api/content/contact` client-side on every visit instead of SSR/ISR with fallback.
4. **Homepage Render, Timers & Video Bandwidth:**
   - `HeroBanner.tsx:98-118`, `LifestyleDiscovery.tsx:163-213`, `AboutZimor.tsx:130-149`, and `ShopByVideo.tsx:222-241`: When SSR `getHomepageContentServer()` succeeds, 0 extra homepage content calls run; if SSR `getHomepageContentServer()` fails/returns `null`, all 4 mount simultaneous duplicate `GET /api/content/homepage` calls. `HeroBanner` also runs an unconditional `5000ms` carousel `setInterval` (`L171-175`) even when offscreen/hidden.
   - `LifestyleDiscovery.tsx:719` mounts the craftsmanship video with **`preload="auto"`** at `250px` rootMargin; `ShopByVideo.tsx:93-101` sets `preload="none"` in JSX (`L120`) **but immediately invokes `videoEl.load()` + `videoEl.play()`** inside `useEffect` as soon as `shouldMountVideo` becomes true (`250px` rootMargin), eagerly fetching MP4 streams for up to 5 cards and flipping unused `isPlaying` state (`L49`).
   - Parallax scroll listeners in `LifestyleDiscovery.tsx:354-415` & `AboutZimor.tsx:200-260` + overlapping `50ms x 25` DOM pollers in `SmoothScroll.tsx:233-348` and `ShopClient.tsx:419-467` + `useWhatsAppUrl` (`whatsapp.tsx:82-93`) running `window.location.href` state updates across 3–4 chrome components per navigation add avoidable client main-thread work.
5. **Admin Polling (`admin/layout.tsx:180-321`):**
   - Polls `GET /api/admin/notifications?limit=25` every **15s** (visible) / **60s** (hidden) + on `focus` / `visibilitychange` / `online`, creating new array state even when unchanged (~240 Fluid invocations/hr per open admin tab).
6. **Meta CAPI Client Proxy (`MetaPixel.tsx:13-30`, `metaPixel.ts:189-269`):**
   - Every consented `PageView`, `ViewContent`, `Search`, `AddToCart`, `AddToWishlist`, `InitiateCheckout`, and `AddPaymentInfo` sends a `POST /api/meta/events` request through Next.js `/api/[[...path]]` -> Express -> Facebook Graph API.
7. **Bundle & Image Optimizer Check:**
   - Custom `zimorImageLoader` (`frontend/src/lib/imageLoader.ts`) bypasses Next.js `/_next/image` server CPU cleanly (0 Next image-resize Fluid CPU). Only admin preview cards use `unoptimized`. `lucide-react` uses `optimizePackageImports`, `xlsx` is dynamically imported (`admin/payments/page.tsx:315`), and font `inter.woff2` (`88K`) is local.

---

## 7. ISR and Caching Analysis (`124K` ISR Reads / `37.7K` ISR Writes)

| Route / File | Configured `revalidate` | Effective Revalidate / Problem |
|---|---|---|
| `/` (`frontend/src/app/page.tsx:14`) | `60s` (`export const revalidate = 60`) | **Effectively `15s`:** Calls `getShopByProfessionServer()` (`serverStorefrontData.ts:143`) which passes `revalidate = 15`. Any visit after 15s triggers background ISR regeneration + 4 backend fetches (`homepage`, `products`, `categories`, `visual-media/profession`). |
| `/shop` (`frontend/src/app/shop/page.tsx:15`) | `60s` | Fetches `products`, `categories`, `homepage` on every 60s expiry. |
| `/category/[slug]` (`category/[slug]/page.tsx:17`) | `60s` (`dynamicParams = true`) | Fetches `products` + `categories` in **both** `generateMetadata()` and `CategoryPage()` (deduped per render pass if identical URL/options, plus `homepage` in page). `dynamicParams = true` exposes `/category/<any-bot-path>` to on-demand SSR/ISR evaluation (`404`/notFound checks still hit `generateMetadata` + `getStorefrontCatalogServer()`!). |
| `/product/[slug]` (`product/[slug]/page.tsx:18`) | `60s` (`dynamicParams = true`) | `ProductPage()` calls `getStorefrontCatalogServer()` (**full product & category list**) alongside `getProductBySlugServer(slug)` and `getProductReviewsServer(slug)` purely for "related products" & category nav! |
| `/about` (`frontend/src/app/about/page.tsx:10`) | `60s` | Fetches `content/about` + `about-media`. |
| `/sitemap.xml` & `/llms.txt` | `300s` | Fetches `getStorefrontCatalogServer()`. |

### Two Critical Multipliers Explaining `37.7K` ISR Writes
1. **Blanket `revalidatePath` on Transactional Orders & Reviews (`frontend/src/app/api/[[...path]]/route.ts:14-19, 136-188`):**
   - `STOCK_MUTATION_PREFIXES` (`orders`, `checkout/verify-payment`, `payments/verify`, `payments/webhook`) and `REVALIDATABLE_PREFIXES` (`products`, `categories`, `content`, `about-media`, `visual-media`, `homepage-media`, `reviews`) run `triggerStorefrontRevalidation()` on every successful `POST`/`PUT`/`PATCH`/`DELETE`.
   - Every single order/payment/webhook/review calls **both** `revalidateTag(...)` **and** blanket `revalidatePath('/')`, `revalidatePath('/shop')`, `revalidatePath('/category/[slug]', 'page')`, `revalidatePath('/product/[slug]', 'page')`, and `revalidatePath('/about')`. Invalidating `/product/[slug]` (`'page'`) and `/category/[slug]` (`'page'`) expires **every** pre-built product and category route simultaneously, turning routine orders or reviews into site-wide ISR Write storms.
2. **Forced `?fresh=1` Cache-Busting During SSR (`frontend/src/lib/serverStorefrontData.ts:46-54`):**
   - `fetchJsonWithRevalidate` appends `&fresh=1` on every SSR call to `BACKEND_URL`, disabling backend `readCache` and setting `Cache-Control: private, no-store` so even SSR background revalidations cannot share edge/origin responses.
3. **`api/[[...path]]/route.ts` Serverless Proxy Overhead:**
   - Because `frontend` proxies `/api/*` via a Next.js App Router catch-all (`frontend/src/app/api/[[...path]]/route.ts:276`), every upstream call uses `cache: 'no-store'`, buffers bodies (`arrayBuffer()` at `L358, L405`), and stores `proxyGetCache` only in container RAM (`Map`, max 200 entries, 15s–60s TTL). Also note `robots.ts` / Vercel Edge caching is bypassed whenever clients pass `?fresh=1` (`ProductDetailView.tsx:86` and all admin pages).

---

## 8. Vercel Configuration Findings

| Project / File | Current State | Performance & Fluid Compute Impact |
|---|---|---|
| `backend/vercel.json` | `{ "version": 2, "rewrites": [{ "source": "/api/(.*)", "destination": "/api" }, { "source": "/(.*)", "destination": "/api" }] }` | 1) No `functions` config (`memory`, `maxDuration`) or `regions` pinning near MongoDB Atlas (`ap-south-1` vs default `iad1`—cross-region Atlas RTT keeps Fluid Compute waiting longer if external calls hang, and cold-start bundle is monolithic).<br>2) No short-circuit at Edge for non-existent static files (`/favicon.ico`, `/robots.txt`, `/wp-*`) -> bot 404 scans execute full Express pipeline.<br>3) Monolithic entrypoint loads all 16 route modules, `pdfkit`, `cloudinary`, `razorpay`, `bcryptjs`, and `google-auth-library` on every cold start. |
| `frontend/vercel.json` & `frontend/src/middleware.ts` | **Neither file exists.** | Good: Zero Next.js Middleware overhead (middleware does not execute per CDN asset). Security/robots headers are handled statically in `next.config.mjs:99-206`. |
| `frontend/next.config.mjs:33-58` | 6 external rewrites from `/media/image/*` & `/media/video/*` -> `https://res.cloudinary.com/kbeyfu3d/...` | **Severe Fast Data Transfer cost:** External rewrites proxy every Cloudinary image and MP4 video byte through Vercel (`20.37 GB`), plus `Vary: Accept` (`L104`) splits Edge cache variants on `/media/image/*`. Meanwhile `res.cloudinary.com` is already permitted in CSP (`L14-16`) and `images.remotePatterns` (`L82-84`). |
| `frontend/src/app/robots.ts:8` | `allow: ['/', '/media/', '/llms.txt']` | Explicitly allows search/AI crawlers to download `/media/*` through Vercel's external rewrite proxy, adding bot traffic to Fast Data Transfer. |
| Two-Project Split (`zimor-frontend` <-> `zimor`) | `BACKEND_URL=https://zimor-mu.vercel.app` (`frontend/.env.production:3`) proxied by `api/[[...path]]/route.ts` | Every client `/api/*` request creates a **double Fluid Compute invocation** (First `zimor-frontend` `api/[[...path]]`, then `zimor` Express), multiplying Fluid Provisioned Memory (`26.3 + 18.4 GB-Hrs`) and invocation counts (`40.6K + 29.7K`), unless authenticated cookies require same-origin proxying or requests are routed directly/cached at Edge. |

---

## 9. Frontend-Backend Communication Issues

| Frontend Location | Endpoint | Trigger Condition | Issue / Redundancy |
|---|---|---|---|
| `AuthContext.tsx:68` | `GET /api/auth/customer/me` | Every storefront page mount (`StorefrontLayoutWrapper`) | Fires for 100% of anonymous visitors; always hits `zimor` + 2 MongoDB queries (`Customer` + unbounded `Order`). |
| `AnnouncementBar.tsx:41` | `GET /api/content/announcements` | Every storefront page mount | Duplicates CMS fetch per visit instead of passing via SSR/ISR or consolidating into homepage/cached config. |
| `ProductContext.tsx:79-82, 126-130` | `GET /api/products`, `GET /api/categories` | `0ms` fallback on `/about`, `/faq`, `/contact`, `/policy`, `/cart`, `/wishlist`, `/checkout`, `/account` | Fires 2 catalog requests on informational/account pages where catalog isn't rendered until user opens Search. |
| `ProductDetailView.tsx:86, 104-105` | `GET /api/products/slug/:slug?fresh=1` | Product mount + `window.focus` + `visibilitychange` | Always bypasses Edge/proxy/backend cache (`?fresh=1`), duplicating SSR data on mount and firing **twice** when returning to the tab. |
| `contact/page.tsx:81-102` | `GET /api/content/contact` | Every `/contact` mount | Client-only fetch on an informational page instead of ISR. |
| `HeroBanner`, `LifestyleDiscovery`, `AboutZimor`, `ShopByVideo` | `GET /api/content/homepage` | Only when SSR `getHomepageContentServer()` fails/is null | Cascade risk: if SSR times out (`6s`), all 4 sections simultaneously fire 4 identical client `GET /api/content/homepage` calls. |
| `MetaPixel.tsx:14-27`, `metaPixel.ts:200` | `POST /api/meta/events` | Every navigation + product interaction when consented | Uncacheable `POST` through Next proxy -> Express -> Graph API + SHA-256 on every `PageView`/`ViewContent`. |
| `admin/layout.tsx:194-319` | `GET /api/admin/notifications?limit=25` | `15s` active / `60s` hidden interval + focus/visibility/online | Continuous polling (~240 req/hr per open tab) hitting `requireAdminAuth` DB lookup + `NotificationModel` query. |
| `checkout/success/page.tsx:38, 50` | `GET /api/orders/track` + `refreshSession()` | When `order` not yet in `AuthContext` | Can race with `AuthContext` initial mount fetch, causing back-to-back `/api/auth/customer/me`. |

---

## 10. Security & Resource Consumption Risks

1. **Unauthenticated Stock Mutation (`POST /api/orders`, `orderRoutes.ts:30`, `orderController.ts:78`):** Public endpoint with **zero authentication and zero rate limiting** creates orders in MongoDB and atomically decrements `ProductModel.stock`, usable for inventory DoS or DB write inflation.
2. **Unauthenticated Order Enumeration & PII Exposure (`GET /api/orders/track`, `orderRoutes.ts:18`, `orderController.ts:68-70`):** Ignores `email` query parameter (`orderController.ts` destructures/never checks email ownership strictly in track lookup) and exposes order shipping details/history without throttling.
3. **50MB Unauthenticated Buffer on Public Photo Upload (`POST /api/reviews/upload-photo`, `upload.ts:4-11`, `reviewController.ts:194-253`):** `multer.memoryStorage()` allows up to **50MB** uploads into serverless RAM before rejecting >5MB payloads; paired with public `POST /api/reviews/cleanup-photos` (`L38`, triggering MongoDB `distinct` + Cloudinary `destroy`) and public `POST /api/reviews` (`L39`).
4. **Unauthenticated External Quota / CPU Amplification Endpoints:**
   - `GET /api/media` (`mediaRoutes.ts:12`, `mediaController.ts:161-170`): No `requireAdminAuth`; triggers Cloudinary Admin API `resources(max_results: 500)`.
   - `GET /api/shipping/status` & `POST /api/shipping/serviceability` (`shippingRoutes.ts:19-20`): Public, unthrottled Shiprocket `/auth/login` + `/serviceability` relays.
   - `POST /api/checkout/create` (`paymentRoutes.ts:13`): Public, unthrottled Razorpay `orders.create()`.
   - `POST /api/checkout/validate-promo` (`routes/index.ts:37`, `promotionRoutes.ts:12`): Public, unthrottled promo enumeration.
   - `POST /api/meta/events` (`metaRoutes.ts:7`): Public, unthrottled Facebook CAPI proxy.
5. **Broken Registration Rate Limit (`POST /api/auth/customer/register`, `authController.ts:769-776`):** Checks `checkLoginRateLimit` without calling `recordFailedLogin`, allowing unlimited `bcrypt.hash(..., 10)` CPU spikes; `/api/auth/google*` endpoints (`L22-24`) also lack rate limits.
6. **Webhook Secret Fallback & Bot Probes (`paymentController.ts:724`, `category/[slug]/page.tsx:18`, `product/[slug]/page.tsx:19`):** `handleWebhook` skips signature check if `RAZORPAY_WEBHOOK_SECRET` is unset; `dynamicParams = true` on `/category/[slug]` and `/product/[slug]` means random bot URLs invoke `generateMetadata` + backend catalog fetches before returning `notFound()`.
   *(Note on Mitigations: Apply per-IP sliding-window throttling on write/compute endpoints like `/orders`, `/checkout/*`, `/reviews/*`, `/auth/customer/register`, `/shipping/serviceability`, `/media` — and require `requireAdminAuth` on `GET /api/media` and `/api/reviews/cleanup-photos` — with generous thresholds on normal browsing/checkout so legitimate buyers are never blocked.)*

---

## 11. Critical and High-Priority Issues (Full Rubric)

### CRITICAL Issues

#### C1. All Cloudinary Image & MP4 Video Traffic Proxied Through Vercel Rewrites (`20.37 GB` Fast Data Transfer)
1. **Issue Title:** External Next.js rewrites proxy all Cloudinary images and videos through Vercel instead of serving directly from Cloudinary CDN
2. **Severity:** CRITICAL
3. **File Path:** `frontend/next.config.mjs` (L33–58, L74–76, L102–112), `frontend/src/lib/cloudinaryUrl.ts` (L127–199), `frontend/src/lib/imageLoader.ts` (L10–13), `frontend/src/components/home/LifestyleDiscovery.tsx` (L719), `frontend/src/components/home/ShopByVideo.tsx` (L93–101)
4. **Function / Component Name:** `nextConfig.rewrites()`, `zimorImageLoader()`, `toPublicMediaUrl()`, `ShoppableVideoCard`
5. **Current Implementation:** `zimorImageLoader` and `toPublicMediaUrl` convert every Cloudinary URL into `/media/image/...` or `/media/video/...`; `nextConfig.rewrites` reverse-proxies those paths back to `https://res.cloudinary.com/...`. `LifestyleDiscovery` loads video with `preload="auto"`, and `ShopByVideo` forces `videoEl.load()` at 250px rootMargin.
6. **Why It Is Inefficient:** Proxying external media through Vercel Edge consumes Vercel Fast Data Transfer (`20.37 GB`) and Edge CDN requests (`313K`), splits image cache by `Vary: Accept`, and competes with origin caching—all while Cloudinary already operates a global CDN with `f_auto,q_auto`.
7. **How It Contributes to Resource / CPU Usage:** Accounts directly for bulk media bandwidth in Vercel's `20.37 GB` Fast Data Transfer and `313K` CDN requests; bot crawlers allowed on `/media/` (`robots.ts:8`) compound this.
8. **Recommended Solution:** Serve `https://res.cloudinary.com/${CLOUDINARY_CLOUD_NAME}/...` directly from `zimorImageLoader`, `optimizeCloudinaryImageUrl`, and `optimizeCloudinaryVideoUrl` (using a clean CDN custom subdomain if brand masking is desired, or keeping `res.cloudinary.com`, which is already whitelisted in `next.config.mjs` CSP and `remotePatterns`). Change `LifestyleDiscovery` video to `preload="metadata"` and remove forced eager `videoEl.load()` on unclicked/offscreen cards in `ShopByVideo`.
9. **Expected Impact:** Eliminates virtually all media byte egress from Vercel Fast Data Transfer cleanly.
10. **Risk of Implementing:** Low — `res.cloudinary.com` is already allowed in `CONTENT_SECURITY_POLICY`; preserve `/media/*` rewrites temporarily with redirects/fallbacks for previously indexed OG/sitemap image URLs.
11. **Production Telemetry Needed:** Vercel Edge bandwidth breakdown by path (`/media/video/*` vs `/media/image/*`) to confirm exact GB share.

#### C2. Site-Wide ISR Churn (`124K` Reads / `37.7K` Writes) from `15s` Override, Blanket `revalidatePath`, & `?fresh=1`
1. **Issue Title:** Hidden 15-second ISR interval on `/`, blanket wildcard `revalidatePath` on every transaction, and `?fresh=1` SSR bypass
2. **Severity:** CRITICAL
3. **File Path:** `frontend/src/lib/serverStorefrontData.ts` (L46–54, L141–154), `frontend/src/app/api/[[...path]]/route.ts` (L14–19, L136–188), `frontend/src/app/page.tsx` (L14), `frontend/src/app/product/[slug]/page.tsx` (L64–69)
4. **Function / Component Name:** `getShopByProfessionServer()`, `fetchJsonWithRevalidate()`, `triggerStorefrontRevalidation()`, `ProductPage()`
5. **Current Implementation:** `getShopByProfessionServer` passes `revalidate = 15`, dropping `HomePage` from `60s` to **`15s`**. `fetchJsonWithRevalidate` forces `&fresh=1` on every SSR fetch. `triggerStorefrontRevalidation` fires `revalidateTag` **plus** `revalidatePath('/', '/shop', '/category/[slug]', '/product/[slug]', '/about')` on every order, payment verification, webhook, review, or CMS write. `ProductPage` also re-fetches `getStorefrontCatalogServer()` (entire catalog) every 60s per product.
6. **Why It Is Inefficient:** A single checkout or review purges the cached HTML for `/` AND every `/product/*` and `/category/*` route across Vercel, guaranteeing continuous background ISR writes (`37.7K`) and full backend re-fetches (since `?fresh=1` disables backend caching).
7. **How It Contributes to CPU Usage:** Drives continuous Next.js RSC rendering + Express API calls (`1h 12m` frontend Fluid CPU + heavy backend DB reads inside `2h 55m`).
8. **Recommended Solution:** Raise `revalidate` on static/semi-static storefront routes (`/` -> `300s`, `/shop`, `/category/[slug]`, `/product/[slug]` -> `300s–900s`, `/about` -> `3600s`, including `getShopByProfessionServer` aligned to `300s`). Remove `&fresh=1` from `fetchJsonWithRevalidate`. Scope `triggerStorefrontRevalidation` strictly: **do not** revalidate `/`, `/shop`, `/about`, or all `/product/[slug]` on normal orders/webhooks (live stock is already refreshed client-side when needed; if an item hits `stock <= 0`, revalidate only `/product/${mutatedSlug}` via targeted `revalidatePath` + `revalidateTag('api-products')` only when product/content admin edits occur).
9. **Expected Impact:** Dramatic reduction in ISR Writes (`37.7K`), ISR Reads, and both frontend/backend Fluid Active CPU.
10. **Risk of Implementing:** Low–Medium — newly sold-out badges could lag up to a few minutes on category grids unless `stock <= 0` triggers targeted `revalidateTag('api-products')`.
11. **Production Telemetry Needed:** Vercel ISR route breakdown and count of `STOCK_MUTATION_PREFIXES` (`orders`/`payments`) mutations per day.

#### C3. Global Serverless `readCache` Bypass (`0%` Hit Rate) + Double Serverless Proxy Hop (`/api/[[...path]]`)
1. **Issue Title:** Process-local `readCache` disabled in Vercel and all client API calls double-hopped through `api/[[...path]]`
2. **Severity:** CRITICAL
3. **File Path:** `backend/src/utils/readCache.ts` (L11–44), `frontend/src/app/api/[[...path]]/route.ts` (L205–457), `backend/src/db/providers/mongodb-provider.ts` (L54–100, L302–400, L598–615)
4. **Function / Component Name:** `ReadCache.get()`, `ReadCache.set()`, `handleProxy()`
5. **Current Implementation:** `readCache.ts` checks `IS_MULTI_INSTANCE_SERVERLESS` (`process.env.VERCEL`) and short-circuits every `get`/`set`. Meanwhile `frontend/src/app/api/[[...path]]/route.ts` runs as a Node.js Fluid serverless function on every client `/api/*` request, calling `fetch(..., { cache: 'no-store' })` upstream and buffering bodies via `arrayBuffer()`.
6. **Why It Is Inefficient:** Public, non-personalized storefront reads (`categories`, `content`, `visual-media`, `reviews`) hit MongoDB Atlas on every request to `zimor` and execute **two** serverless containers (`zimor-frontend` + `zimor`) for every browser fetch.
7. **How It Contributes to CPU Usage:** Multiplies invocation counts (`40.6K` frontend + `29.7K` backend) and Fluid Active CPU across both projects.
8. **Recommended Solution:** In `readCache.ts`, allow short-TTL (e.g., `10–30s`) in-memory caching + **in-flight promise deduplication** for immutable/low-churn public config (`content`, `categories`, `about-media`, `visual-media`, `reviews/stats`), leaving stock-critical mutations uncached or invalidated on write; adopt Redis/Upstash if cross-instance consistency is required. Increase Edge `s-maxage` (`60s–300s`) on public CDN GETs and allow public non-credentialed client GETs (`/api/products`, `/api/categories`, `/api/content/*`, `/api/reviews`) to hit `BACKEND_URL` directly (with proper CORS, eliminating the Next.js proxy Fluid hop) or route via Edge rewrites.
9. **Expected Impact:** Eliminates up to half of `zimor-frontend`'s `40.6K` invocations and substantially reduces MongoDB Atlas queries & Express Active CPU.
10. **Risk of Implementing:** Medium — direct browser -> `zimor-mu.vercel.app` requests require verifying cookie `SameSite`/custom domain (`api.zimorworld.com`) for credentialed routes, whereas non-credentialed public catalog/content GETs need no cookies.
11. **Production Telemetry Needed:** Breakdown of `40.6K` frontend invocations attributable to `api/[[...path]]` vs page routes.

#### C4. Unconditional Per-Page Client API Waterfall (`AuthContext`, `AnnouncementBar`, `ProductContext`, `ProductDetailView`)
1. **Issue Title:** Global providers and product view fire 2–4 uncached API calls per visitor/tab-switch
2. **Severity:** CRITICAL
3. **File Path:** `frontend/src/context/AuthContext.tsx` (L58–127), `frontend/src/components/layout/AnnouncementBar.tsx` (L37–74), `frontend/src/context/ProductContext.tsx` (L76–132), `frontend/src/components/product/ProductDetailView.tsx` (L82–111), `frontend/src/app/admin/layout.tsx` (L180–321)
4. **Function / Component Name:** `AuthProvider`, `AnnouncementBar`, `ProductProvider`, `ProductDetailView`, `AdminLayoutInner`
5. **Current Implementation:**
   - `AuthProvider` runs `GET /api/auth/customer/me` on every page load for anonymous visitors.
   - `AnnouncementBar` runs `GET /api/content/announcements` on every page load.
   - `ProductProvider` runs `GET /api/products` + `GET /api/categories` on every non-catalog page (`/faq`, `/policy`, `/about`, `/cart`, etc.).
   - `ProductDetailView` runs `GET /api/products/slug/:slug?fresh=1` on mount **and** fires it simultaneously on both `window.focus` and `document.visibilitychange`.
   - `AdminLayoutInner` polls `GET /api/admin/notifications?limit=25` every `15s`/`60s`.
6. **Why It Is Inefficient:** Multiplies uncacheable serverless invocations per user session and forces MongoDB reads (`Customer` + `Order` queries for `/me`, uncached product queries for `?fresh=1`) even when users are anonymously browsing static pages.
7. **How It Contributes to CPU Usage:** Directly inflates `40.6K` frontend + `29.7K` backend invocations and triggers both `api/[[...path]]` and Express Active CPU continuously.
8. **Recommended Solution:**
   - Gate `AuthProvider` `/api/auth/customer/me` behind a client-readable hint (e.g., `localStorage` flag / non-HttpOnly `zimor_logged_in=1` cookie set alongside login, or immediate run on `/account`/`/checkout`/OAuth callback) so anonymous visitors trigger **0** auth invocations.
   - Supply `AnnouncementBar` data from cached edge endpoint (`s-maxage=300`, no `?fresh=1`) or static/SSR hydration.
   - Defer `ProductContext`'s non-catalog fetch until the Header search input is focused/opened or `/wishlist` mounts.
   - In `ProductDetailView`, skip the duplicate mount `?fresh=1` when SSR age is fresh, deduplicate `focus`/`visibilitychange` behind a single `30s` throttle, and pass a lightweight `/stock` projection instead of full product document + `?fresh=1`.
   - Increase admin notification polling interval (`60s` visible, pause when hidden) and poll `/unread-count` only.
9. **Expected Impact:** Major reduction in function invocations across both Vercel projects and MongoDB load.
10. **Risk of Implementing:** Low — verify login state after Google OAuth redirect cleanly sets the hint cookie/storage flag (already present for `zimor_customer_token` in `AuthContext.tsx:96`).
11. **Production Telemetry Needed:** Request counts by path (`/api/auth/customer/me`, `/api/content/announcements`, `/api/products/slug/*`, `/api/admin/notifications`) in backend logs.

#### C5. Global Express `json replacer`, In-Process `compression`, and Unfiltered `/(.*)` Catch-All Routing
1. **Issue Title:** Express executes custom `JSON.stringify` replacer, Node zlib compression, and catch-all 404 boots inside serverless Fluid CPU
2. **Severity:** CRITICAL
3. **File Path:** `backend/src/server.ts` (L19–37, L115–116), `backend/vercel.json` (L1–13)
4. **Function / Component Name:** Express `json replacer`, `compression()`, `vercel.json` rewrites
5. **Current Implementation:** `app.set('json replacer', ...)` intercepts every string in every JSON payload; `compression({ threshold: 512 })` compresses in Node.js; `backend/vercel.json` rewrites both `/api/(.*)` and `/(.*)` to `/api`.
6. **Why It Is Inefficient:** Disables V8's C++ fast `JSON.stringify` path on large arrays (`orders`, `products`, `customers`, `stats`), burns Node CPU compressing bodies Vercel Edge re-compresses anyway, and boots the monolithic Express bundle on every scanner/404 path outside `/api`.
7. **How It Contributes to CPU Usage:** Pure synchronous Node.js CPU consumed inside `zimor`'s `2h 55m` Fluid Active CPU budget.
8. **Recommended Solution:** Remove `app.set('json replacer', ...)` and transform Cloudinary image/video URLs strictly where models are serialized (`normalizeMediaUrls` at read/write boundaries). Remove `compression()` on Vercel (`if (!process.env.VERCEL)` guard) so Vercel Edge handles Brotli/Gzip compression. Remove the broad `/(.*)` rewrite from `backend/vercel.json` (or constrain valid prefixes) and configure `maxDuration` / `regions` explicitly.
9. **Expected Impact:** Measurable drop in per-request Node.js CPU execution time across all JSON endpoints, largest on `/api/orders`, `/api/products`, `/api/customers`, `/api/admin/stats`.
10. **Risk of Implementing:** Low — audit any controller returning raw `res.cloudinary.com` strings directly from Mongoose `.lean()` without `toPublicMediaUrl()` before removing `json replacer`.
11. **Production Telemetry Needed:** Node CPU flamegraph / route latency comparison before vs. after removing `json replacer` & `compression`.

#### C6. Unbounded Full-Collection Scans & Nested $O(P \times O)$ Loops in Admin Endpoints
1. **Issue Title:** `/api/admin/stats`, `/api/customers`, `/api/orders`, and `/api/payments` pull full historical collections into memory without limits or projections
2. **Severity:** CRITICAL
3. **File Path:** `backend/src/controllers/adminController.ts` (L31–387), `backend/src/controllers/customerController.ts` (L5–145), `backend/src/controllers/orderController.ts` (L31–42), `backend/src/db/providers/mongodb-provider.ts` (L214–226), `backend/src/controllers/paymentController.ts` (L998–1063)
4. **Function / Component Name:** `getStats()`, `getCustomers()`, `getOrders()`, `getPayments()`
5. **Current Implementation:** `getStats` loads 100% of products, orders (including `auditLogs`/`trackingHistory`), and customers into RAM, ignores `?range`, and executes 7 passes over `productionOrders` inside `products.map()`. `getCustomers`, `getOrders`, and `getPayments` return entire unpaginated collections.
6. **Why It Is Inefficient:** Memory, BSON deserialization, network I/O, JS loop time, and `JSON.stringify` time scale $O(N^2)$ / linearly with total lifetime store history.
7. **How It Contributes to CPU Usage:** High burst CPU + memory spikes (`18.4 GB-Hrs`), worsened by `json replacer` walking every `auditLogs` entry.
8. **Recommended Solution:** Replace JS aggregation in `getStats` with MongoDB `$match` (actually filtering by `?range`) + `$group` pipelines + `.countDocuments()`. Add server-side `.skip()`/`.limit()` pagination and `.select('-auditLogs -trackingHistory')` projections to `getOrders`, `getCustomers`, and `getPayments` (loading `auditLogs`/`trackingHistory` only in single-order inspection).
9. **Expected Impact:** Orders-of-magnitude reduction in memory and CPU on admin dashboard/orders/customers/payments routes as store history grows.
10. **Risk of Implementing:** Medium — requires updating admin UI pagination/filter parameters where full client-side arrays are currently expected.
11. **Production Telemetry Needed:** Route-level duration & memory peak for `/api/admin/stats`, `/api/orders`, `/api/customers`, and `/api/payments`.

---

### HIGH-Priority Issues

#### H1. Mongoose `autoIndex` Enabled on Every Cold Start + `30s` Idle Socket Churn
1. **Issue Title:** Missing `autoIndex: false` triggers 45+ index checks per cold start; `maxIdleTimeMS: 30000` closes warm pools quickly
2. **Severity:** HIGH
3. **File Path:** `backend/src/db/mongodb.ts` (L61–69), `Order.ts`, `Product.ts`, `Review.ts`, `Notification.ts`, `MediaItem.ts`, `SiteContent.ts`
4. **Function / Component Name:** `connectToDatabase()`
5. **Current Implementation:** `mongoose.connect(uri, opts)` omits `autoIndex: false` and sets `maxIdleTimeMS: 30000`. Several schemas define duplicate single-field + compound indexes.
6. **Why It Is Inefficient:** Cold starts run index verification across all 13 models on Atlas, and 30s idle disconnect forces frequent TLS/auth reconnects under moderate traffic.
7. **How It Contributes to CPU Usage:** Increases cold-start Active CPU and connection handshake CPU in both `zimor` and MongoDB Atlas.
8. **Recommended Solution:** Set `autoIndex: process.env.NODE_ENV !== 'production'` in `mongodb.ts` (creating indexes via migration script instead), remove redundant single-field `index: true` already covered as prefix of compound indexes, and tune `maxIdleTimeMS: 60000–120000` with `maxPoolSize: 5` per serverless container.
9. **Expected Impact:** Faster cold starts and fewer Atlas TLS/SCRAM handshakes.
10. **Risk of Implementing:** Low — ensure migration/index creation runs when adding future schema indexes.
11. **Production Telemetry Needed:** Vercel cold-start percentage and Atlas connection rate graph.

#### H2. Missing & Bypassed MongoDB Indexes + $O(P \times R)$ Loop in Review Reconciliation
1. **Issue Title:** Full collection scans in `Order` verified-purchase lookup, `Product` search, `AdminReviews` search, `MediaItem` folder regex, plus redundant $O(P \times R)$ loop
2. **Severity:** HIGH
3. **File Path:** `backend/src/controllers/reviewController.ts` (L335–359, L29–47), `backend/src/db/providers/mongodb-provider.ts` (L62–84, L401–595), `backend/src/utils/reviewReconciliation.ts` (L74–144), `backend/src/db/models/Order.ts`
4. **Function / Component Name:** `createReview()`, `getProducts()`, `getAdminReviews()`, `getMediaItems()`, `syncAllProductReviewStats()`
5. **Current Implementation:** `createReview` queries `OrderModel` on unindexed `items.slug`/`items.productId` and `$regex` email. `getProducts` & `getAdminReviews` use unanchored `new RegExp(search, 'i')`. `ensureLegacyReviewsMigratedOnce` runs `$nin` `exists()` on cold starts. `syncAllProductReviewStats` throws away its Map and executes `.filter()` inside product loop.
6. **Why It Is Inefficient:** COLLSCANs scale poorly; cold-start migration check runs unnecessarily on public traffic; nested filters burn JS CPU.
7. **How It Contributes to CPU Usage:** Delays DB calls (holding Fluid async/CPU lifecycle open) and adds avoidable JS CPU per review reconciliation.
8. **Recommended Solution:** In `createReview`, query `OrderModel` by normalized `{ $or: [{ customerId }, { customerEmail: emailLower }] }` projected to `{ items: 1 }` and check slug/productId in JS. Fix `syncAllProductReviewStats` to read directly from the `bySlugOrId` Map ($O(P + R)$). Move legacy review status backfill to a one-time migration script instead of cold-start requests. Add `{ folder: 1, createdAt: -1 }` on `MediaItemSchema` and 30-day TTL on `WebhookEventSchema`.
9. **Expected Impact:** Eliminates unindexed scans and cold-start probe queries with minimal index write cost.
10. **Risk of Implementing:** Low.
11. **Production Telemetry Needed:** MongoDB Atlas Slow Query Profiler (`> 100ms` queries) and COLLSCAN alerts.

#### H3. `requireAdminAuth` Extra DB Lookup + Pure-JS `bcryptjs` + Broken Registration Rate Limit
1. **Issue Title:** Synchronous `bcryptjs` CPU cost on unthrottled registration and extra `AdminUser` DB lookup on every admin request
2. **Severity:** HIGH
3. **File Path:** `backend/src/middleware/auth.ts` (L54–59), `backend/src/auth/index.ts` (L292), `backend/src/controllers/authController.ts` (L731, L769–801)
4. **Function / Component Name:** `requireAdminAuth()`, `customerRegister()`, `verifyAdminCredentials()`
5. **Current Implementation:** `requireAdminAuth` runs `db.getAdminByEmail()` on every admin request (including `15s` notification polling). `customerRegister` calls `checkLoginRateLimit` without ever incrementing attempts (`recordFailedLogin` missing), allowing unrestricted `bcrypt.hash(..., 10)` calls.
6. **Why It Is Inefficient:** Every admin poll hits MongoDB twice; pure-JS `bcryptjs` blocks the single JS thread ~60–120ms per call.
7. **How It Contributes to CPU Usage:** Directly consumes Fluid Active CPU during `bcryptjs` loops and unnecessary auth roundtrips.
8. **Recommended Solution:** Fix registration throttling (sliding IP limit) and add lightweight per-IP throttling on auth endpoints. Cache approved admin status inside short-TTL container memory (e.g., 60s) or rely on signed HMAC token + `isApprovedAdminEmail()` like `authenticateCustomerOrAdmin` does (only checking DB on login/role change). Consider native `crypto.scrypt` or `bcrypt` if high login/register concurrency occurs.
9. **Expected Impact:** Cuts admin request DB calls by 50% and prevents `bcryptjs` CPU abuse.
10. **Risk of Implementing:** Low (if admin revocations happen rarely, 60s TTL or token revocation version keeps security tight).
11. **Production Telemetry Needed:** Invocation volume on `/api/auth/*` and `/api/admin/*`.

#### H4. Unprotected / Unthrottled Public Endpoints Triggering Heavy DB Writes, 50MB RAM Buffers, & External APIs
1. **Issue Title:** Unauthenticated / unthrottled public routes for orders, checkouts, media listing, review photo uploads (50MB RAM limit), Shiprocket status, and Meta CAPI
2. **Severity:** HIGH
3. **File Path:** `orderRoutes.ts` (L18, L30), `paymentRoutes.ts` (L13–14, L17), `reviewRoutes.ts` (L37–39), `middleware/upload.ts` (L4–11), `mediaRoutes.ts` (L12), `shippingRoutes.ts` (L19–20), `metaRoutes.ts` (L7)
4. **Function / Component Name:** `createOrder`, `trackOrder`, `createPaymentOrder`, `uploadReviewPhoto`, `cleanupReviewPhotosHandler`, `getMedia`, `getShippingStatus`, `checkServiceability`, `trackMetaClientEvent`
5. **Current Implementation:** `upload.ts` buffers 50MB into memory before checking `5MB` in `uploadReviewPhoto`; `GET /api/media` exposes Cloudinary Admin API publicly; `POST /api/orders` allows unauthenticated stock deductions; `POST /api/meta/events` executes CAPI fetch + SHA-256 on every browser event; `MockShiprocketProvider` runs unawaited 8s–50s `setTimeout`s.
6. **Why It Is Inefficient:** Any crawler, scraper, or automated probe triggers expensive MongoDB writes, huge Multer RAM allocations, or multi-second third-party API chains.
7. **How It Contributes to CPU Usage:** Inflates both Fluid Active CPU and Provisioned Memory (`18.4 GB-Hrs` backend + `26.3 GB-Hrs` frontend).
8. **Recommended Solution:** Add `requireAdminAuth` to `GET /api/media` and `POST /api/reviews/cleanup-photos`. Enforce `fileSize: 5 * 1024 * 1024` at Multer config for public review uploads. Apply gentle per-IP throttling + bot filtering on `POST /api/orders`, `POST /api/checkout/*`, `POST /api/reviews/*`, `POST /api/shipping/serviceability`, and `POST /api/meta/events`. Batch or client-only Meta Pixel where CAPI isn't needed for `PageView` (keeping CAPI focused on high-value conversion events like `Purchase`/`InitiateCheckout` server-side). Add explicit timeouts to Razorpay SDK (`timeout` / custom fetch) and replace unawaited `setTimeout`s in `MockShiprocketProvider`.
9. **Expected Impact:** Protects Fluid Compute RAM/CPU and third-party rate limits without blocking genuine shoppers.
10. **Risk of Implementing:** Low — test checkout, Razorpay flow, and admin media picker after scoping `GET /api/media` with auth.
11. **Production Telemetry Needed:** Vercel Edge / backend request counts per endpoint to quantify current public/bot call volume.

---

### MEDIUM & LOW-Priority Issues

| ID | Issue Title | Severity | File & Symbol | Current Implementation & Inefficiency | Recommended Solution & Expected Impact | Risk & Telemetry Needed |
|---|---|---|---|---|---|---|
| **M1** | Unbounded public `getReviewsBySlug()` & `GET`-time DB writes | MEDIUM | `mongodb-provider.ts:361-383`, `visualMediaController.ts:377`, `aboutMediaController.ts:90`, `shopByProfessionController.ts:282` | `GET /api/reviews` without `?slug` pulls all approved reviews unbounded; 3 `GET` endpoints call `upsertContent` (2 DB calls) when keys are missing. | Require/default `.limit()` on `GET /api/reviews`; move default seeding out of `GET` handlers into a pure read-only merge in memory. | Low risk. Confirm via Atlas query counts. |
| **M2** | Sequential DB roundtrips in `cancelOrder`, `contentController`, `rateLimiter`, `handleWebhook` | MEDIUM | `orderController.ts:467-488`, `contentController.ts:39-62`, `rateLimiter.ts:119-157`, `paymentController.ts:749-769` | `await` inside `for..of` loops for inventory/movements; `findOne` before unique-key `create` or `upsert`. | Use `Promise.all` / `bulkWrite` + `insertMany`, atomic `$inc`/`$set` updates, and catch `11000` directly. | Low risk. Track p95 mutation latency. |
| **M3** | Duplicate scroll listeners, overlapping pollers, & continuous timers | MEDIUM | `HeroBanner.tsx:171-175`, `AnnouncementBar.tsx:77-116`, `SmoothScroll.tsx:233-348`, `ShopClient.tsx:419-467`, `whatsapp.tsx:82-93` | 5s Hero carousel & 3.2s Announcement timers run offscreen; `SmoothScroll` + `ShopClient` both run `50ms x 25` `getElementById` loops; `useWhatsAppUrl` triggers 3–4 chrome re-renders on navigation. | Gate intervals with `IntersectionObserver` + `document.hidden`; consolidate section scrolling in one helper; resolve live URL lazily on click for WhatsApp links. | Low risk (pure client CPU/battery savings, no server telemetry needed). |
| **M4** | `ContactPage` client-side fetch & `ShopByVideo` unused state | LOW | `contact/page.tsx:81-102`, `ShopByVideo.tsx:49,68-97` | `ContactPage` runs client fetch on every load; `ShopByVideo` toggles unused `isPlaying` state causing extra card re-renders. | Convert `/contact` fetch to SSR/ISR (`revalidate = 3600`); remove unused `isPlaying` state in `ShopByVideo`. | Negligible risk. |
| **L1** | Google OAuth stacked retry loops & uncached PDF generation | LOW | `auth/index.ts:130-203`, `invoiceService.ts:7-382` | `Gaxios` 3 retries wrapped inside 3 manual retries; `pdfkit` builds invoice PDF from scratch per download. | Use single retry layer (max 2 attempts, bounded 5s total); cache deterministic paid invoice PDF briefly or leave on-demand if volume is low. | Low risk; needs route call count telemetry. |

---

## 12. Recommended Optimization Roadmap

### Phase 1 — Critical Bandwidth, ISR & Double-Hop Elimination (Highest Measurable Relief)
1. **Direct Cloudinary Delivery (`next.config.mjs`, `cloudinaryUrl.ts`, `imageLoader.ts`):** Stop routing `/media/image/*` and `/media/video/*` through Vercel rewrites (serve directly from `res.cloudinary.com`), change `LifestyleDiscovery` video to `preload="metadata"`, and stop forced eager `videoEl.load()` in `ShopByVideo`.
2. **Fix ISR Churn (`serverStorefrontData.ts`, `api/[[...path]]/route.ts`, `page.tsx`, `product/[slug]/page.tsx`):**
   - Align `getShopByProfessionServer` and storefront pages to realistic TTLs (`300s`–`3600s` instead of `15s`/`60s`).
   - Remove `&fresh=1` from `fetchJsonWithRevalidate`.
   - Stop running blanket `revalidatePath('/', '/shop', '/category/[slug]', '/product/[slug]', '/about')` on every order/payment/webhook/review; limit `product/[slug]` SSR to product + category data instead of full catalog where feasible.
3. **Eliminate Global Anonymous API Waterfalls (`AuthContext`, `AnnouncementBar`, `ProductContext`, `ProductDetailView`, `AdminLayout`):**
   - Skip `/api/auth/customer/me` for unauthenticated visitors via lightweight client session flag.
   - Cache announcements via SSR/edge (`300s`), defer non-catalog product fetches, deduplicate `ProductDetailView` `focus`/`visibilitychange` `?fresh=1` calls, and slow admin notification polling (`60s` visible, paused when hidden, `/unread-count` only).
   - Allow public unauthenticated CDN-cached GETs (`/api/products`, `/api/categories`, `/api/content/*`, `/api/reviews`) to bypass `api/[[...path]]` double-hop where CORS permits.

### Phase 2 — Backend CPU & MongoDB Optimization (`zimor`)
1. **Remove Express Overhead (`server.ts`, `vercel.json`):** Replace global `app.set('json replacer', ...)` with explicit URL normalization on write/DTO helpers; disable `compression()` when `process.env.VERCEL` is set; restrict `backend/vercel.json` rewrites away from `/(.*)` 404/bot catch-all.
2. **Restore Serverless Short-TTL + Single-Flight Caching (`readCache.ts`):** Enable bounded (e.g. `10–30s`) container-local caching + promise coalescing for low-volatility public reads (`SiteContent`, `Categories`, `VisualMedia`, `ReviewsStats`) invalidated on writes.
3. **Fix Mongoose Lifecycle & Indexes (`mongodb.ts`, `Order.ts`, `MediaItem.ts`, `WebhookEvent.ts`):** Set `autoIndex: false` in production, clean duplicate schema index definitions, tune pool idle settings (`maxPoolSize: 5`, `maxIdleTimeMS: 60000`), add `WebhookEvent` 30-day TTL and `MediaItem` `{ folder: 1, createdAt: -1 }`, refactor `createReview` purchase lookup and `syncAllProductReviewStats` $O(P + R)$ Map usage, and remove cold-start `ReviewModel.exists` migration probe.
4. **Paginate & Aggregate Admin Endpoints (`adminController.ts`, `customerController.ts`, `orderController.ts`, `paymentController.ts`):** Move `getStats` into MongoDB `$match` + `$group` (enforcing `?range`), add pagination & `.select('-auditLogs -trackingHistory')` on list views.

### Phase 3 — Frontend Rendering & Client Interactions
1. Convert `/contact` fetch to ISR (`revalidate = 3600`).
2. Pause `HeroBanner` `5s` carousel & `AnnouncementBar` `3.2s` ticker when hidden/offscreen; consolidate overlapping `SmoothScroll`/`ShopClient` section scroll pollers; eliminate per-route `useWhatsAppUrl` re-renders; remove unused `ShopByVideo` `isPlaying` state.

### Phase 4 — Infrastructure, Security & Third-Party Hardening
1. Enforce `requireAdminAuth` on `GET /api/media` and `POST /api/reviews/cleanup-photos`.
2. Fix broken `customerRegister` rate limiting, drop Multer memory limit on `/api/reviews/upload-photo` from 50MB to 5MB, and apply sane per-IP rate limits on `POST /api/orders`, `POST /api/checkout/*`, `POST /api/shipping/serviceability`, and `POST /api/meta/events`.
3. Configure explicit timeouts on Razorpay SDK and Shiprocket token caching/lookups; replace `MockShiprocketProvider` unawaited `setTimeout`s; reduce `MetaPixel` CAPI `PageView` relaying to high-signal server conversions.
4. Pin Vercel `backend/vercel.json` function region (`bom1` / Mumbai matching Indian shoppers & Atlas `ap-south-1` if applicable) and `maxDuration`.

### Phase 5 — Production Verification
1. Deploy Phase 1–2 changes to Preview/Production on Vercel.
2. Monitor Fluid Active CPU, Invocations, ISR Reads/Writes, and Fast Data Transfer over 24–72 hours using Vercel Observability + MongoDB Atlas Profiler (see Section 14).

---

## 13. Files Requiring Modification (Action Checklist for Implementation)

| Priority | File Path | Planned Change |
|---|---|---|
| **P0** | `frontend/next.config.mjs`, `frontend/src/lib/cloudinaryUrl.ts`, `frontend/src/lib/imageLoader.ts` | Serve Cloudinary images/videos directly from `res.cloudinary.com` instead of `/media/*` Vercel external rewrites; tune headers. |
| **P0** | `frontend/src/lib/serverStorefrontData.ts`, `frontend/src/app/page.tsx`, `frontend/src/app/shop/page.tsx`, `frontend/src/app/category/[slug]/page.tsx`, `frontend/src/app/product/[slug]/page.tsx`, `frontend/src/app/api/[[...path]]/route.ts` | Remove `15s` `revalidate` override & `?fresh=1`; increase ISR TTLs; replace blanket `revalidatePath` with targeted tag/path invalidation; optionally remove public GET proxy double-hop. |
| **P0** | `frontend/src/context/AuthContext.tsx`, `frontend/src/context/ProductContext.tsx`, `frontend/src/components/layout/AnnouncementBar.tsx`, `frontend/src/components/product/ProductDetailView.tsx`, `frontend/src/app/admin/layout.tsx` | Eliminate anonymous `/api/auth/customer/me`, unhydrated global fetches, duplicate `focus`/`visibilitychange` `?fresh=1` fires, and aggressive 15s admin polling. |
| **P0** | `backend/src/server.ts`, `backend/vercel.json` | Remove global `json replacer`, disable Node `compression` on Vercel, drop `/(.*)` catch-all rewrite, configure region/function options. |
| **P0** | `backend/src/controllers/adminController.ts`, `customerController.ts`, `orderController.ts`, `paymentController.ts` | Convert `getStats` to DB aggregation honoring `?range`; add pagination and projections (`-auditLogs -trackingHistory`). |
| **P1** | `backend/src/utils/readCache.ts`, `backend/src/db/mongodb.ts`, `Order.ts`, `Product.ts`, `Review.ts`, `MediaItem.ts`, `WebhookEvent.ts` | Enable short-TTL + single-flight `readCache` for public non-inventory config; set `autoIndex: false` in prod; fix duplicate indexes, add TTL/compound indexes, refactor `createReview` & `syncAllProductReviewStats`. |
| **P1** | `backend/src/middleware/auth.ts`, `authController.ts`, `auth/index.ts`, `upload.ts`, `mediaRoutes.ts`, `reviewRoutes.ts`, `paymentController.ts`, `mockShiprocketProvider.ts`, `razorpay-provider.ts` | Protect `/api/media` & `/reviews/cleanup-photos`, drop Multer limit to 5MB on review photos, fix `customerRegister` rate limit, add timeouts & safe throttling. |
| **P2** | `frontend/src/components/home/LifestyleDiscovery.tsx`, `ShopByVideo.tsx`, `HeroBanner.tsx`, `SmoothScroll.tsx`, `ShopClient.tsx`, `frontend/src/app/contact/page.tsx`, `frontend/src/lib/whatsapp.tsx` | Change video preloading (`preload="metadata"`, remove eager `.load()`), gate hidden timers, deduplicate scroll pollers, convert `/contact` to ISR. |

---

## 14. Production Monitoring & Telemetry Needed

Because source inspection alone cannot measure exact production call mix or upstream latency distributions, gather the following telemetry in **Vercel Dashboard (Observability / Logs)** and **MongoDB Atlas** before and after Phase 1–2:

1. **Vercel `zimor-frontend` Telemetry:**
   - Top paths by **Function Invocations** and **Fluid Active CPU** (confirm exact share of `/api/[[...path]]` vs SSR pages `/`, `/shop`, `/product/[slug]`, `/category/[slug]`).
   - Top paths by **Fast Data Transfer** (`/media/video/*` vs `/media/image/*` vs `/_next/static/*`).
   - **ISR Analytics:** Breakdown of `37.7K` ISR Writes by route and frequency of on-demand `revalidatePath` calls vs timed expiries.
2. **Vercel `zimor` Backend Telemetry:**
   - Top routes by **Invocation Count**, **Average CPU Time**, and **p95 Duration** (`/api/products`, `/api/auth/customer/me`, `/api/content/*`, `/api/admin/*`, `/api/meta/events`, `/api/orders`, `404` scanner paths).
   - **Cold Start Ratio** (`Init Duration` share across the `29.7K` invocations).
3. **MongoDB Atlas Metrics & Profiler:**
   - Enable **Database Profiler** (`slowms: 50`) and **Performance Advisor** to confirm exact `COLLSCAN` queries (`getProducts` regex, `getAdminReviews`, `createReview`), index hit ratios, average document bytes returned on `orders`, and connection/handshake spike frequency under `maxIdleTimeMS: 30000`.
4. **Vercel Region Alignment Check:**
   - Verify deployed Vercel Serverless Function region vs. MongoDB Atlas cluster region (same region minimizes DB roundtrip time and Active memory-hours).

---

## 15. Final Conclusions

ZIMOR's Fluid Active CPU (`4h 07m` combined), ISR Write churn (`37.7K`), Function Invocations (`70.3K` combined), and Fast Data Transfer (`20.37 GB`) stem from **interacting architectural multipliers** rather than a single isolated bug:

- On the **Frontend**, Vercel external rewrites reverse-proxy Cloudinary media bandwidth, SSR pages refresh every `15s`–`60s` while disabling backend caches (`&fresh=1`) and triggering blanket `revalidatePath` sweeps on every checkout/review, and global layouts fire uncached `/api/*` requests through a double-hop Next.js Node proxy on every anonymous visitor and tab switch.
- On the **Backend & Database**, Express inspects every serialized string via a global `json replacer` and compresses responses in Node CPU, `readCache` is disabled in Vercel, `autoIndex` checks run on cold starts, and admin routes scan full unbounded collections in memory.

Addressing **Phase 1** (direct Cloudinary media delivery, ISR TTL + targeted revalidation fixes, and eliminating global anonymous/double-hop fetches) alongside **Phase 2** (removing `json replacer`/Node `compression`, enabling `readCache` single-flighting, fixing MongoDB `autoIndex`/scans, and paginating admin queries) targets the root drivers behind every elevated dashboard metric while preserving all e-commerce functionality, security invariants, and UI design.
