# ZIMOR — Fluid Active CPU Optimization Report

**Date:** 2026-12-26  
**Scope:** One-pass root-cause fixes across `zimor` (backend) and `zimor-frontend` (Next.js frontend).  
**Status:** Implemented and locally verified; **not yet committed, pushed, or deployed to production**.

---

## 1. Summary of Implemented Fixes

### A. Batched Storefront Endpoints & Fan-Out Collapse (P0)
- **Added `backend/src/controllers/storefrontController.ts`** and mounted in `backend/src/routes/index.ts`:
  - `GET /api/storefront/home` — returns `{ homepage, products, categories, professionCards, orderVersion }` in **1** invocation sharing **1** warm MongoDB connection (`Promise.all`).
  - `GET /api/storefront/product/:slug` — returns `{ product, products, categories, reviews, orderVersion }` in **1** invocation.
- **Updated `frontend/src/lib/serverStorefrontData.ts`**:
  - Added React `cache()`-wrapped `getStorefrontHomeServer()` and `getStorefrontProductPageServer(slug)` so `generateMetadata` and Page share a single HTTP call per render.
  - Added `getPublishedProductsForSeoServer()` querying `GET /api/products?published=true&fields=seo`.
- **Updated frontend pages**:
  - `page.tsx`: 4 backend calls → **1**
  - `shop/page.tsx`: 3 backend calls → **1**
  - `category/[slug]/page.tsx`: 3 backend calls (plus metadata) → **1**
  - `product/[slug]/page.tsx`: 4 backend calls (plus metadata) → **1**
  - `sitemap.ts` & `llms.txt/route.ts`: 2 full calls → **1** projected SEO call (dropped unused `/api/categories`).
- **Added `?fields=seo` projection** in `productController.ts`, `mongodb-provider.ts`, `json-provider.ts`, and `interface.ts`.

### B. CDN Caching, Proxy Alignment & ISR Intervals (P0)
- **Raised backend `Cache-Control` headers** (matched to existing on-demand invalidation, shorter SWR to cut background origin hits):
  - `categoryController.ts`, `aboutMediaController.ts`: `public, max-age=600, s-maxage=600, stale-while-revalidate=300`
  - `contentController.ts`, `visualMediaController.ts`, `shopByProfessionController.ts`: `300 / 300` (profession was `10 / 30`!)
  - `productController.ts` & `storefrontController.ts`: `120 / 60` (`?fields=seo`: `600 / 300`)
- **Fixed 500-error caching bug:** Moved `setPublicCacheHeaders(...)` **after** `await db.*` succeeds in `storefrontController.ts`, `contentController.ts`, `shopByProfessionController.ts`, `aboutMediaController.ts`, and `visualMediaController.ts`.
- **Stopped `Vary: Origin` CDN fragmentation:** `backend/src/server.ts` skips `cors()` header decoration when no `Origin` header is present (browser CORS and `OPTIONS` preflights remain intact).
- **Un-clamped proxy cache caps** in `frontend/src/app/api/[[...path]]/route.ts` (`storefront`: `120/60`, `products`: `120/60`, `categories`: `600/300`, `content`/`media-config`: `300/120`, `reviews`: `60/60`) with `api-reviews` tag included on `storefront/product/*`.
- **Raised ISR `revalidate`** (backed by existing admin mutation `revalidateTag`/`revalidatePath`):
  - `/`, `/shop`, `/category/[slug]`, `/product/[slug]`: `120s` → **`600s` (10m)**
  - `/about`, `/contact`, `/sitemap.xml`, `/llms.txt`: `120s`–`300s` → **`3600s` (1h)**
- **Extended `AnnouncementBar.tsx` cache:** `sessionStorage` `120s` → `localStorage` `600s`.

### C. MongoDB Socket Persistence, `readCache`, Cold-Start Lazy Loading & Config (P1–P2)
- `backend/src/db/mongodb.ts`: `maxIdleTimeMS: 60000` → **`300000` (5 min)**.
- `backend/src/utils/readCache.ts`: Serverless TTLs bumped to `categories:*` **300s**, `content:*` **180s**, `reviews:*` **60s** (`products:*`/`product:*` remain `0ms` in-flight-only for multi-instance stock accuracy).
- **Lazy-loaded heavy modules** (~6.9 MB excluded from non-admin/non-checkout storefront cold starts):
  - `pdfkit` (`invoiceService.ts`)
  - `razorpay` (`razorpay-provider.ts`)
  - `google-auth-library`, `gaxios`, `bcryptjs` (`auth/index.ts`, `authController.ts`)
  - `cloudinary` (`cloudinary-provider.ts`, `mediaController.ts`, `visualMediaController.ts`)
- `backend/src/config/index.ts`: Guarded 3× `dotenv.config()` calls with `if (!process.env.VERCEL)`.
- `backend/vercel.json`: Added `$schema` and capped `api/index.js` `maxDuration` from `300s` → **`45s`**. Deleted redundant `backend/api/[...all].js`.
- `frontend/src/app/api/[[...path]]/route.ts`: Exported `maxDuration = 30` (matches 12s/22s upstream `AbortController` timeouts).
- **Eliminated all 21 production `{ new: true }` warnings** → `{ returnDocument: 'after' }` across `mongodb-provider.ts`, `rateLimiter.ts`, `paymentController.ts`, `orderController.ts`, `promotionController.ts`, `fulfillmentEngine.ts`, `notificationService.ts`, and `metaPurchaseService.ts`.

---

## 2. Modified / Created / Deleted Files

**Backend (`backend/`):**
- `src/controllers/storefrontController.ts` *(new)*
- `src/routes/index.ts`, `src/server.ts`, `src/config/index.ts`, `vercel.json`
- `api/[...all].js` *(deleted)*
- `src/db/mongodb.ts`, `src/utils/readCache.ts`
- `src/db/providers/interface.ts`, `json-provider.ts`, `mongodb-provider.ts`
- `src/services/invoiceService.ts`, `notificationService.ts`, `metaPurchaseService.ts`
- `src/payments/providers/razorpay-provider.ts`, `src/media/providers/cloudinary-provider.ts`
- `src/auth/index.ts`, `src/auth/rateLimiter.ts`, `src/shipping/fulfillmentEngine.ts`
- `src/controllers/authController.ts`, `productController.ts`, `categoryController.ts`, `contentController.ts`, `shopByProfessionController.ts`, `aboutMediaController.ts`, `visualMediaController.ts`, `mediaController.ts`, `orderController.ts`, `paymentController.ts`, `promotionController.ts`

**Frontend (`frontend/`):**
- `src/lib/serverStorefrontData.ts`
- `src/app/page.tsx`, `src/app/shop/page.tsx`, `src/app/category/[slug]/page.tsx`, `src/app/product/[slug]/page.tsx`, `src/app/about/page.tsx`, `src/app/contact/page.tsx`, `src/app/sitemap.ts`, `src/app/llms.txt/route.ts`
- `src/app/api/[[...path]]/route.ts`
- `src/components/layout/AnnouncementBar.tsx`

---

## 3. Expected vs. Measured CPU Reduction

| Metric | Measured Baseline (Live) | Post-Fix Local / Expected Post-Deploy |
|---|---|---|
| Backend cold-start calls per `/` + sitemap | **6** concurrent cold starts | **2** max (1 `storefront/home` + 1 `products?fields=seo`) — **~67% fewer** *(architectural, verified)* |
| Backend calls per `/product/[slug]` | **4** calls | **1** call — **75% fewer** *(architectural, verified)* |
| ISR revalidation ceiling (`/` only) | `720/day × 4 calls = 2,880/day` (**~4.08 CPU-hrs/mo** at 170ms) | `144/day × 1 call = 144/day` (**~0.12 CPU-hrs/mo** at 100ms, lower with CDN hits) — **~95%+ lower** *(estimate — must confirm post-deploy)* |
| Backend cold module import (Node 26.13.1) | 256–262 MB peak RAM (live Vercel) | **120 ms / 54.9 MB RSS** local cold import *(not directly comparable to Vercel container RSS; confirm post-deploy)* |
| Public `s-maxage` hits after 147s gap | **0%** (all expired or SWR) | **Expected hit** on `categories`/`content`/`about-media`/`profession` (`300–600s`); `home`/`product` (`120s` CDN + `600s` ISR) *(confirm post-deploy)* |

> **Honesty Note:** Actual production percentage reduction in Fluid Active CPU **cannot be claimed until post-deploy Vercel metrics** are measured under real traffic.

---

## 4. Security & Functionality Preserved
- Auth, Google OAuth, admin allowlist, Razorpay signature/webhook verification, rate limiting, and private `no-store` / `no-cache` headers on `/api/auth`, `/api/admin`, `/api/orders`, `/api/checkout`, `/api/payments`, `/api/shipping`, `/api/customers`, `/api/meta` are completely unchanged.
- Existing uncommitted unrelated workspace files (`frontend/src/app/admin/orders/page.tsx`, deleted `ZIMOR VISUAL IDENTITY & GUIDELINES.pdf`) were **not** touched or reverted.
