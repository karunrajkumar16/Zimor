# ZIMOR — Validation & Test Results

**Date:** December 24, 2026  
**Verification Scope:** Post-final-edit TypeScript checks, production builds, unit checks, live server route/API/security verification (`localhost:5001` connected to MongoDB Atlas + `localhost:3000` Next.js production server).

> **Safety Rule:** No real customer records, live paid Razorpay charges, or live Shiprocket shipments were created during verification.

---

## 1. TypeScript, Build & Static Checks

| Check | Command | Result |
|---|---|---|
| Backend TypeScript & Build | `cd backend && npx tsc --noEmit && npm run build` | **Passed** (Exit `0`) |
| Backend Index Script Check | `./backend/node_modules/.bin/tsc --noEmit --target ES2022 --module NodeNext --moduleResolution NodeNext --skipLibCheck backend/scripts/ensure-indexes.ts` | **Passed** (Exit `0`) |
| Frontend TypeScript | `cd frontend && npx tsc --noEmit` | **Passed** (Exit `0`) |
| Frontend Production Build | `cd frontend && npm run build` | **Passed** (Exit `0`; built-in Next `"Linting and checking validity of types"` passed; `46/46` routes generated; `/`, `/shop`, `/about`, `/contact`, `/category/*`, `/product/*`, `/llms.txt` configured at `2m` ISR) |
| Standalone ESLint (`next lint`) | — | **Not Run (`Skipped`)**: Project uses `next build` built-in type/lint pass; standalone `.eslintrc` is not configured in `frontend` (and installing ESLint packages was disallowed per constraints). |

---

## 2. Unit & Security Module Verification

| Suite | Command | Result |
|---|---|---|
| Serverless `readCache` (`VERCEL=1`) | `VERCEL=1 node -e '...readCache...'` | **Passed**: Confirmed `categories:all` & `content:homepage:default` cache briefly under `VERCEL=1`, `products:*` and `orders:*` do NOT persist (`undefined`), `invalidatePrefix` clears stored entries, and concurrent `dedupeInFlight` calls execute upstream only `1` time (`calls === 1`). |
| Direct Cloudinary CDN Resolver | `./backend/node_modules/.bin/tsx -e '...cloudinaryUrl...'` | **Passed**: `/media/image/...` -> `https://res.cloudinary.com/kbeyfu3d/image/upload/f_auto,q_auto,w_640,c_limit/...`, `/media/video/...` -> `https://res.cloudinary.com/kbeyfu3d/video/upload/f_mp4,vc_h264,q_auto/...`, `toPublicAbsoluteMediaUrl` outputs `https://res.cloudinary.com/...`, and foreign hosts (`https://evil.example.com/...`) are rejected (`FALLBACK`). |
| Rate Limiter, Review Upload & Route Guards | `USE_MOCK_DB=true ./backend/node_modules/.bin/tsx -e '...'` | **Passed**: `createRateLimitMiddleware` permits `2` requests and rejects the `3rd` with HTTP `429` + `Retry-After`; `reviewUpload` enforces `5 * 1024 * 1024` (5MB) max file size; Express route stacks confirm `requireAdminAuth` on `GET /api/media` and `GET /api/shipping/status` and `authenticateCustomerOrAdmin` on `GET /api/orders/:id`. |

---

## 3. Live Production Server Checks (`:5001` Backend & `:3000` Frontend)

| Endpoint / Check | Expected | Observed Result |
|---|---|---|
| `GET http://localhost:5001/api/health` | `200`, `mongodb`/`cloudinary`/`razorpay` | **Passed (`200`)** |
| `GET http://localhost:3000/api/products` | `200`, Edge public `s-maxage=15, stale-while-revalidate=60` | **Passed (`200`)** |
| `GET http://localhost:5001/api/media` (unauthenticated) | `401` | **Passed (`401`)** |
| `GET http://localhost:5001/api/shipping/status` (unauthenticated) | `401` | **Passed (`401`)** |
| `GET http://localhost:5001/api/orders/doesnotexist` (unauthenticated) | `401` | **Passed (`401`)** |
| `GET http://localhost:5001/api/orders/track` (missing `orderNumber`) | `400` | **Passed (`400`)** |
| `POST http://localhost:5001/api/checkout/create-payment` (`{"amount":1}`, no `items`) | `400` | **Passed (`400`, `"Valid checkout items are required"`)** |
| `GET http://localhost:3000/` (Homepage HTML) | `200`, direct `res.cloudinary.com`, zero `/media/(image\|video)` paths | **Passed (`200`)**: emitted `https://res.cloudinary.com/kbeyfu3d/...`; `0` `/media/(image\|video)` paths in HTML/RSC payload. |
| `GET http://localhost:3000/product/zimor-delo-tote` | `200`, direct `res.cloudinary.com` srcset | **Passed (`200`)**: emitted `https://res.cloudinary.com/kbeyfu3d/image/upload/f_auto,q_auto,w_256..640,c_limit/...` |
| Storefront & SEO Routes (`/shop`, `/category/tote-bags`, `/about`, `/contact`, `/faq`, `/robots.txt`, `/sitemap.xml`, `/llms.txt`) | `200` across all routes; `robots.txt` excludes `/media/` | **Passed (`200` on all)** |

---

## 4. Tests Not Executed & Reasons

| Test / Verification | Reason Not Executed |
|---|---|
| `backend/test-suite.ts` & interactive Razorpay/Shiprocket checkout flow | Intentionally not run against production MongoDB Atlas because it writes live test orders / payment mutations (`No real orders created` constraint). |
| `backend/scripts/ensure-indexes.ts` runtime execution against production MongoDB Atlas | Typechecked cleanly (`tsc --noEmit`); not executed against live Atlas to avoid mutating production cluster indexes without deployment window approval. |
| Browser E2E visual/OAuth walkthrough & Admin UI interactive click-through | Not run in headless browser after Phase 2–8; code paths, SSR output, security endpoints, and TypeScript builds verified directly. Manual post-deploy smoke checks documented in `ZIMOR_DEPLOYMENT_CHECKLIST.md`. |
