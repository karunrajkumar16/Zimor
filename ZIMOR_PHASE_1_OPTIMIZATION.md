# ZIMOR — Phase 1 CPU & Caching Optimization Report

**Date:** December 24, 2026  
**Scope:** Phase 1 optimizations only (cache-bypass cleanup, serverless `readCache` + in-flight deduplication, targeted ISR invalidation, duplicate frontend request removal, anonymous auth suppression)  
**Infrastructure Constraint:** Zero Redis or paid third-party cache added; authentication, authorization, inventory accuracy, and payment security preserved intact.

> **CPU Telemetry Disclaimer:** Actual Fluid Active CPU reduction can only be confirmed via Vercel Dashboard telemetry after deployment. This report documents verified code behavior, local build/test outcomes, and qualitative mechanism impact without claiming measured production CPU percentages.

---

## 1. Optimization Summary & Problem/Fix Breakdown

### 1.1 Optimization 1 — Remove Unnecessary `?fresh=1` Cache Bypasses & Hidden `15s` Homepage TTL
- **Existing Problem:**
  1. [serverStorefrontData.ts](file:///Users/karunrajkumarsingh/Desktop/zimor/frontend/src/lib/serverStorefrontData.ts) (`fetchJsonWithRevalidate`) unconditionally appended `&fresh=1` / `?fresh=1` to all SSR/ISR backend fetches, purging backend `readCache` and forcing `Cache-Control: private, no-store` on every background ISR refresh.
  2. `getShopByProfessionServer()` passed `revalidate: 15`, silently lowering `/` (`HomePage`) from `60s` down to **`15s`**.
  3. [ProductDetailView.tsx](file:///Users/karunrajkumarsingh/Desktop/zimor/frontend/src/components/product/ProductDetailView.tsx) called `apiFetch('/api/products/slug/${slug}?fresh=1', { cache: 'no-store' })` on every initial mount (duplicating SSR product data) and bound both `window.focus` and `document.visibilitychange` without throttling.
- **Proposed & Implemented Fix:**
  - Removed `?fresh=1` / `&fresh=1` from `fetchJsonWithRevalidate`, aligned `DEFAULT_REVALIDATE_SECONDS` and `getShopByProfessionServer()` to `120` seconds (`2m`), and raised `revalidate` on `/`, `/shop`, `/category/[slug]`, `/product/[slug]` to `120` seconds and `/about` to `300` seconds.
  - Updated `ProductDetailView.tsx` to rely on SSR-provided `product.stock` at initial mount and refresh stock on tab return via a `30,000ms` throttled listener calling `/api/products/slug/${slug}` **without** `?fresh=1` (checkout/cart still perform atomic server-side stock checks).
  - Preserved `?fresh=1` support in backend controllers and Admin pages so Admin mutations/edits remain immediately uncached.

### 1.2 Optimization 2 & 3 — Production Caching in `readCache.ts` & Safe In-Flight Deduplication
- **Existing Problem:**
  1. [readCache.ts](file:///Users/karunrajkumarsingh/Desktop/zimor/backend/src/utils/readCache.ts) bypassed `get()` and `set()` completely whenever `VERCEL`, `AWS_LAMBDA_FUNCTION_NAME`, or `VERCEL_ENV` was present (`0%` hit rate in production) and lacked in-flight promise coalescing (`single-flight`).
  2. Concurrent public reads inside [mongodb-provider.ts](file:///Users/karunrajkumarsingh/Desktop/zimor/backend/src/db/providers/mongodb-provider.ts) and [api/[[...path]]/route.ts](file:///Users/karunrajkumarsingh/Desktop/zimor/frontend/src/app/api/%5B%5B...path%5D%5D/route.ts) stampeded upstream with duplicate simultaneous queries/fetches.
- **Proposed & Implemented Fix:**
  - Added `dedupeInFlight(key, loader)` in `backend/src/utils/readCache.ts` (sharing active promises across concurrent requests and cleaning up both `store` and `inFlight` entries inside `invalidatePrefix`).
  - Enabled key-aware serverless TTLs in `readCache.ts` strictly for low-volatility non-inventory data (`categories:*` `60s`, `content:*` `30s`, `reviews:*` `15s`), while keeping `products:*` and `product:*` at `0ms` cross-request TTL under Vercel (`ttl = 0` + `dedupeInFlight`) so stock levels never lag across concurrent Fluid instances.
  - Wrapped `getProducts` (`!hasSearch`), `getProductBySlug`, `getCategories`, `getReviewsBySlug`, `getProductReviewStats`, and `getContent` inside `readCache.dedupeInFlight(...)` in `mongodb-provider.ts`.
  - Added `inFlightPublicGets` promise coalescing in `frontend/src/app/api/[[...path]]/route.ts` for concurrent identical `isCacheablePublicGet` `GET` requests (emitting `X-Proxy-Cache: COALESCED`), cleared cleanly on tag invalidation.

### 1.3 Optimization 4 — Targeted ISR Cache Tag & Path Invalidation
- **Existing Problem:**
  - [triggerStorefrontRevalidation](file:///Users/karunrajkumarsingh/Desktop/zimor/frontend/src/app/api/%5B%5B...path%5D%5D/route.ts) ran blanket `revalidatePath('/', '/shop', '/category/[slug]', '/product/[slug]', '/about', ...)` on every order creation, Razorpay payment verification, webhook, review submission, or CMS update—invalidating all pre-rendered product and category routes simultaneously.
- **Proposed & Implemented Fix:**
  - Added `extractMutatedSlugs()` to parse affected slugs from mutation JSON payloads (`product.slug`, `review.productSlug`, `order.items[].slug`, `validatedItems[].slug`).
  - Scoped `revalidatePath` calls by mutation domain while retaining `revalidateTag(...)`:
    - **Stock mutations** (`orders`, `checkout/verify-payment`, `payments/verify`, `payments/webhook`): `revalidateTag('api-products')`, targeted `/product/${slug}` for purchased slugs, and `/shop` (without purging unrelated products, `/category/[slug]`, `/about`, or `/`).
    - **Reviews** (`reviews*`): `revalidateTag('api-reviews')` and targeted `/product/${slug}` (without purging `/`, `/shop`, `/category/*`, or `/about`).
    - **Products / Categories**: Targeted `/`, `/shop`, `/category/[slug]`, affected `/product/${slug}` (or `'page'` on delete/unknown slug), `/sitemap.xml`, `/llms.txt` (without invalidating `/about`, `/policy`, `/faq`, `/contact`).
    - **CMS Content / Media**: Maps each `content/:page` or media endpoint solely to its owning route (`/about`, `/policy`, `/faq`, `/contact`, or `/`, `/shop`).

### 1.4 Optimization 5 — Eliminate Duplicate Frontend Requests When SSR Data Is Available
- **Existing Problem:**
  1. [page.tsx](file:///Users/karunrajkumarsingh/Desktop/zimor/frontend/src/app/page.tsx) passed `initialReels={data?.reels}`, causing [ShopByVideo.tsx](file:///Users/karunrajkumarsingh/Desktop/zimor/frontend/src/components/home/ShopByVideo.tsx) to re-fetch `/api/content/homepage` when SSR succeeded cleanly with empty/omitted `reels`.
  2. [AnnouncementBar.tsx](file:///Users/karunrajkumarsingh/Desktop/zimor/frontend/src/components/layout/AnnouncementBar.tsx) called `/api/content/announcements` on every page load.
  3. [ProductContext.tsx](file:///Users/karunrajkumarsingh/Desktop/zimor/frontend/src/context/ProductContext.tsx) eagerly fetched `/api/products` and `/api/categories` on non-catalog routes (`/about`, `/faq`, `/contact`, `/policy`, `/privacy-policy`, `/terms-of-service`, `/cart`, `/checkout`).
- **Proposed & Implemented Fix:**
  - Updated `page.tsx` to pass `data ? (Array.isArray(data.reels) ? data.reels : []) : undefined` so `ShopByVideo` trusts SSR homepage state.
  - Added a `120s` `sessionStorage` cache (`zimor_announcements_cache_v1`) to `AnnouncementBar.tsx` so repeat navigations/loads within a session avoid redundant `/api/content/announcements` calls.
  - Added `ensureCatalogLoaded()` to `ProductContext.tsx`, scoping automatic catalog fallback fetches to catalog/wishlist/account paths (`/`, `/shop`, `/category/*`, `/product/*`, `/wishlist`, `/account`) and triggering lazy load in [Header.tsx](file:///Users/karunrajkumarsingh/Desktop/zimor/frontend/src/components/layout/Header.tsx) only if the user opens Search or `MobileNav` on non-catalog pages.

### 1.5 Optimization 6 — Prevent Unnecessary Anonymous Authentication API Requests
- **Existing Problem:**
  - Because `zimor_customer_session` is `httpOnly: true`, [AuthContext.tsx](file:///Users/karunrajkumarsingh/Desktop/zimor/frontend/src/context/AuthContext.tsx) blindly executed `GET /api/auth/customer/me` on every storefront page load for 100% of anonymous visitors.
- **Proposed & Implemented Fix:**
  - Updated [authController.ts](file:///Users/karunrajkumarsingh/Desktop/zimor/backend/src/controllers/authController.ts) to issue a non-sensitive boolean indicator cookie `zimor_customer_hint=1` (`httpOnly: false`, zero PII or secrets) alongside `zimor_customer_session` across `googleAuthCallback`, `googleVerifyCredential`, `customerLogin`, and `customerRegister`, and clear it on `customerLogout` or rejected `customerMe` checks.
  - Updated `AuthContext.tsx` to call `/api/auth/customer/me` only when an OAuth URL token, storage token (`zimor_customer_token`), `zimor_customer_hint=1` cookie, or direct `/account` path visit is present—skipping anonymous `/me` invocations on public storefront pages while preserving full OAuth/session compatibility.

---

## 2. Complete List of Modified Files

| Layer | File | Summary of Change |
|---|---|---|
| Backend Cache | [backend/src/utils/readCache.ts](file:///Users/karunrajkumarsingh/Desktop/zimor/backend/src/utils/readCache.ts) | Added `dedupeInFlight()`, `invalidatePrefix()` in-flight cleanup, and key-aware serverless TTLs (`categories`, `content`, `reviews` cached briefly; `products` coalesced in-flight only). |
| Backend DB Provider | [backend/src/db/providers/mongodb-provider.ts](file:///Users/karunrajkumarsingh/Desktop/zimor/backend/src/db/providers/mongodb-provider.ts) | Wrapped `getProducts`, `getProductBySlug`, `getCategories`, `getReviewsBySlug`, `getProductReviewStats`, and `getContent` inside `readCache.dedupeInFlight(...)`. |
| Backend Auth | [backend/src/controllers/authController.ts](file:///Users/karunrajkumarsingh/Desktop/zimor/backend/src/controllers/authController.ts) | Added `setCustomerSessionCookies` / `clearCustomerSessionCookies` to manage `zimor_customer_hint=1` safely across OAuth, email login, registration, and logout. |
| Frontend SSR Data | [frontend/src/lib/serverStorefrontData.ts](file:///Users/karunrajkumarsingh/Desktop/zimor/frontend/src/lib/serverStorefrontData.ts) | Removed `&fresh=1` / `?fresh=1` SSR bypass; aligned `DEFAULT_REVALIDATE_SECONDS` & `getShopByProfessionServer` to `120s`. |
| Frontend Proxy & ISR | [frontend/src/app/api/[[...path]]/route.ts](file:///Users/karunrajkumarsingh/Desktop/zimor/frontend/src/app/api/%5B%5B...path%5D%5D/route.ts) | Added `inFlightPublicGets` deduplication and scoped `triggerStorefrontRevalidation` using `extractMutatedSlugs` & path-targeted invalidation. |
| Frontend ISR Pages | [page.tsx](file:///Users/karunrajkumarsingh/Desktop/zimor/frontend/src/app/page.tsx), [shop/page.tsx](file:///Users/karunrajkumarsingh/Desktop/zimor/frontend/src/app/shop/page.tsx), [category/\[slug\]/page.tsx](file:///Users/karunrajkumarsingh/Desktop/zimor/frontend/src/app/category/%5Bslug%5D/page.tsx), [product/\[slug\]/page.tsx](file:///Users/karunrajkumarsingh/Desktop/zimor/frontend/src/app/product/%5Bslug%5D/page.tsx), [about/page.tsx](file:///Users/karunrajkumarsingh/Desktop/zimor/frontend/src/app/about/page.tsx) | Raised `revalidate` (`120s` catalog, `300s` `/about`) and stabilized `initialReels` SSR prop on `HomePage`. |
| Frontend PDP | [frontend/src/components/product/ProductDetailView.tsx](file:///Users/karunrajkumarsingh/Desktop/zimor/frontend/src/components/product/ProductDetailView.tsx) | Removed mount `?fresh=1` re-fetch; added `30s` cooldown across `focus`/`visibilitychange` without `?fresh=1`. |
| Frontend Announcements | [frontend/src/components/layout/AnnouncementBar.tsx](file:///Users/karunrajkumarsingh/Desktop/zimor/frontend/src/components/layout/AnnouncementBar.tsx) | Added `120s` `sessionStorage` cache before calling `/api/content/announcements`. |
| Frontend Catalog Lazy Load | [frontend/src/context/ProductContext.tsx](file:///Users/karunrajkumarsingh/Desktop/zimor/frontend/src/context/ProductContext.tsx), [frontend/src/components/layout/Header.tsx](file:///Users/karunrajkumarsingh/Desktop/zimor/frontend/src/components/layout/Header.tsx) | Added `ensureCatalogLoaded()`; deferred catalog fetch on editorial/legal/cart/checkout pages until Search or `MobileNav` opens. |
| Frontend Auth Context | [frontend/src/context/AuthContext.tsx](file:///Users/karunrajkumarsingh/Desktop/zimor/frontend/src/context/AuthContext.tsx) | Checked `hasCustomerSessionHint()` (`token`, `zimor_customer_hint=1`, or `/account`) before calling `/api/auth/customer/me`; clears hint cookie on logout. |

---

## 3. Risks & Mitigations

| Risk | Mitigation / Tradeoff |
|---|---|
| **Pre-existing logged-in buyers before deploy lack `zimor_customer_hint=1`** | Any existing user with an `httpOnly` `zimor_customer_session` cookie visiting `/account` triggers the `/account` path fallback in `hasCustomerSessionHint()` cleanly, while all customers also have `zimor_customer_token` stored in `localStorage`. On next login, `zimor_customer_hint=1` is issued automatically. |
| **Up to 2-minute ISR delay on category badges (`Sold Out` / `Only X Left`) after stock mutations** | `STOCK_MUTATION_PREFIXES` continues triggering `revalidateTag('api-products')` + targeted `/product/${slug}` + `/shop`, while cart & checkout validate live inventory directly against MongoDB (`ProductModel.findById` / atomic `findOneAndUpdate`). |
| **Multi-instance `readCache` latency on CMS/category edits (`15s`–`60s`)** | Admin CMS pages fetch with `?fresh=1` (clearing cache on hit) and only non-inventory public keys (`categories`, `content`, `reviews`) hold short bounded TTLs in serverless containers (`15s–60s`). |
| **In-tab stock freshness on Product Detail Page** | `ProductDetailView` refreshes stock when returning to the tab after a `30s` cooldown using cache-friendly `/api/products/slug/:slug` (up to `30s` Edge `s-maxage`), while `addItem` / checkout validates authoritative DB stock. |

---

## 4. Test & Build Results

| Check | Command | Outcome |
|---|---|---|
| **Backend TypeScript** | `./backend/node_modules/.bin/tsc -p backend/tsconfig.json --noEmit` | **Passed** (Exit `0`) |
| **Frontend TypeScript** | `./frontend/node_modules/.bin/tsc -p frontend/tsconfig.json --noEmit` | **Passed** (Exit `0`) |
| **Frontend ESLint (`next lint`)** | `npm --prefix frontend run lint` | **Not Configured (`Skipped`)**: `next lint` prompts interactively to create an ESLint config (not added per audit constraints). `next build` ran built-in `"Linting and checking validity of types"` cleanly. |
| **Backend & Frontend Builds** | `npm --prefix backend run build && npm --prefix frontend run build` | **Passed** (Exit `0`, `42/42` pages built; `/` ISR `2m`, `/shop` `2m`, `/category/*` `2m`) |
| **`readCache` Serverless Unit Check** | `VERCEL=1 node -e ...` | **Passed**: Confirmed `3` concurrent `products:{}` reads coalesce into `1` execution, `products:*` stays uncached across completed requests under `VERCEL=1`, `content:` / `categories:` / `reviews:` cache within bounded TTL, and `invalidatePrefix` clears stored entries. |
| **`backend/test-oauth-origin-security.ts`** | `NODE_ENV=development tsx backend/test-oauth-origin-security.ts` | **Failed (Pre-Existing Unrelated)**: Fails on legacy assertion expecting `https://frontend-rho-gilt-51.vercel.app` (`originValidator.ts` was not modified). |
| **`backend/test-suite.ts`** | Inspected only (not run) | Intentionally not executed because it writes live test orders via `createOrder`. |
| **Live Integration Checks (`localhost:3000` / `:5001`)** | Node fetch harness against built `next start` + `node dist/server.js` | **Passed**: 3 concurrent `/api/content/announcements` requests returned `1 MISS` + `2 COALESCED` (`s-maxage=30, stale-while-revalidate=120`); 4th request returned `X-Proxy-Cache: HIT`; `/api/products?fresh=1` returned `Cache-Control: private, no-store, max-age=0`; anonymous `/api/auth/customer/me` returned `401` with `private, no-store`; unauthenticated `/api/orders` returned `401`; `/`, `/shop`, `/category/tote-bags`, `/product/zimor-delo-tote`, `/about`, and `/faq` all returned HTTP `200`. |

---

## 5. Remaining Concerns (Deferred Beyond Phase 1)

As scoped to Phase 1 only, the following items from [ZIMOR_PERFORMANCE_AUDIT.md](file:///Users/karunrajkumarsingh/Desktop/zimor/ZIMOR_PERFORMANCE_AUDIT.md) remain for subsequent phases:

1. **Fast Data Transfer (`20.37 GB`) via `/media/*` Vercel Rewrites:** Cloudinary images & autoplaying MP4 videos in `LifestyleDiscovery.tsx` (`preload="auto"`) and `ShopByVideo.tsx` (`videoEl.load()`) still reverse-proxy through Vercel (`next.config.mjs:33-58`).
2. **Backend Express & Mongoose Overhead (`2h 55m` Fluid CPU):** `server.ts` still runs the global `json replacer`, in-process Node zlib `compression()`, and `backend/vercel.json` `/(.*)` catch-all; `mongodb.ts` still omits `autoIndex: false`; `adminController.getStats`, `customerController.getCustomers`, `orderController.getOrders`, and `paymentController.getPayments` remain unpaginated full scans; `requireAdminAuth` still queries DB per admin call.
3. **Admin Polling & Meta CAPI Double-Hop:** `/admin` still polls `/api/admin/notifications` every `15s`/`60s`, client `/api/*` still traverses `frontend/src/app/api/[[...path]]/route.ts`, and `MetaPixel` posts every consented event through Next proxy -> Express.
4. **Security Rate-Limiting Gaps:** Unthrottled public `POST /api/orders`, `POST /api/checkout/create`, `GET /api/media`, `POST /api/reviews/upload-photo` (50MB Multer limit), and `customerRegister` failure counter remain unchanged until Phase 2/4.
