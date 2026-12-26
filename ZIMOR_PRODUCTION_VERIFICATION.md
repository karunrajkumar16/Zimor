# ZIMOR — Production Verification & Pre-Deployment Report

**Date:** 2026-12-26  
**Safety Compliance:** Zero production deployments, zero env var changes, zero billing changes, zero commits/pushes, zero live orders/payments created.

---

## 1. Local Verification Results

| Check | Command / Method | Result |
|---|---|---|
| Backend TypeScript & Build | `cd backend && npx tsc --noEmit && npm run build` | **Passed** (Exit `0`, 0 errors) |
| Frontend TypeScript & Build | `cd frontend && npx tsc --noEmit && npm run build` | **Passed** (Exit `0`, `42/42` routes generated; `/` `10m`, `/shop` `10m`, `/category/[slug]` `10m`, `/about` `1h`, `/contact` `1h`, `/sitemap.xml` `1h`, `/llms.txt` `1h`, `/product/[slug]` `SSG/10m`) |
| Cold Import Check (Node 26.13.1) | `VERCEL=1 node --input-type=module` importing `dist/server.js` | **Passed** (`120.0 ms`, `54.9 MB RSS`, `25.2 MB heapUsed`) |
| `readCache` Serverless TTLs (`VERCEL=1`) | In-process check | **Passed** (`categories: true`, `content: true`, `reviews: true`, `productsPersisted: false`) |
| Batched Endpoints & Cache Headers | In-process Express invocation (`NODE_ENV=development USE_MOCK_DB=true`) | **Passed** — `GET /api/storefront/home` (`200`, `public, max-age=120, s-maxage=120, stale-while-revalidate=60`, **no `Vary: Origin`** without `Origin`; sets `ACAO: https://zimorworld.com` + `Vary: Origin` with `Origin`). `/api/products?published=true&fields=seo`, `/api/categories`, `/api/about-media` (`s-maxage=600`); `/api/content/homepage`, `/api/visual-media/profession` (`s-maxage=300`). |
| 500 Error Cache-Safety Check | In-process Express invocation (no Atlas network) | **Passed** — `GET /api/storefront/home`, `/api/content/homepage`, `/api/visual-media/profession`, `/api/about-media` all returned `status: 500, Cache-Control: NONE` (errors are never publicly cached). |
| Security Route Guards | In-process Express invocation | **Passed** — `GET /api/media` (`401`), `GET /api/shipping/status` (`401`), `GET /api/orders/123` (`401`), `GET /api/auth/customer/me` (`private, no-cache`). |
| Deprecated Mongoose `{ new: true }` | `grep -rn "new: true" backend/src/` | **Passed** — `0` remaining production sites (only 3 in `db/seed/seed-legal-and-social.ts`). |

### Checks Not Passed / Blocked by Environment
- `backend/test-admin-security.ts`: Failed with `querySrv ECONNREFUSED _mongodb._tcp.cluster0.ro0fmvq.mongodb.net` (sandbox blocks outbound DNS/Atlas).
- `backend/test-oauth-origin-security.ts`: Failed on a pre-existing stale domain assertion (`https://frontend-rho-gilt-51.vercel.app` vs current `https://zimor-frontend.vercel.app`); untouched because unrelated to CPU optimization.
- `POST /api/checkout/create-payment` in-process check: Hit Atlas rate-limiter lookup (`ECONNREFUSED` in offline sandbox); code path itself was untouched.
- Frontend build-time ISR fetches logged expected `fetch failed (EPERM)` in the offline sandbox and fell back cleanly.

---

## 2. Deployment Order (Critical — Do Not Reverse)

1. **Confirm MongoDB Atlas Region** in the Atlas console (`cluster0.ro0fmvq.mongodb.net`). If Atlas is `ap-south-1` (Mumbai), optionally add `"regions": ["bom1"]` to `backend/vercel.json` and Vercel Dashboard for both projects (co-locates frontend proxy, backend API, and Atlas in Mumbai, eliminating ~180–250 ms cross-region RTT). **Do not switch to `bom1` if Atlas is in `us-east-1` (`iad1`).**
2. **Deploy Backend (`zimor`) First** (`backend/vercel.json` + new `/api/storefront/home` and `/api/storefront/product/:slug`). Stage first with `vercel deploy --prod --skip-domain`, verify `GET /api/health` and `GET /api/storefront/home` return `200`, then `vercel promote`.
3. **Deploy Frontend (`zimor-frontend`) Second** (depends on `/api/storefront/home` and `/api/storefront/product/:slug`). Stage with `vercel deploy --prod --skip-domain`, smoke test `/`, `/shop`, `/product/<slug>`, `/sitemap.xml`, then `vercel promote`.
4. **Verify Unrelated Dirty Files:** Exclude `frontend/src/app/admin/orders/page.tsx` and deleted `ZIMOR VISUAL IDENTITY & GUIDELINES.pdf` unless intended.

---

## 3. Post-Deploy Smoke Checks (Non-Destructive)
- `GET https://zimor-mu.vercel.app/api/storefront/home` (no `Origin`) → `200`, `s-maxage=120`, no `Vary: Origin`.
- `GET https://zimor-mu.vercel.app/api/storefront/product/zimor-delo-tote` → `200`, `s-maxage=120`.
- Load `https://www.zimorworld.com/`, `/shop`, `/category/tote-bags`, `/product/zimor-delo-tote`, `/about`, `/contact`, `/sitemap.xml`, `/llms.txt` → all `200`, images/videos directly from `res.cloudinary.com`.
- Confirm customer Google OAuth, `/account`, admin login, `/admin/orders`, and cart/checkout calculation (no real payment).
- Verify Razorpay webhook reaches `zimor-mu.vercel.app` cleanly without SSO `401/403` interception.

---

## 4. Remaining Risks & Pre-Approval Items
1. **Hobby Plan Commercial Terms (High):** Live e-commerce violates Vercel Hobby non-commercial terms; plan upgrade to **Pro** (and Observability Plus if historical >30m metrics are needed).
2. **Hardcoded `ADMIN_JWT_SECRET` Fallback (High):** `backend/src/config/index.ts` falls back to a literal string if `ADMIN_JWT_SECRET` is missing. Verify `ADMIN_JWT_SECRET` is set in Vercel Prod/Preview before hardening to fail-closed.
3. **Region Mismatch (`iad1`):** Both projects remain on `iad1` until Atlas region (`ap-south-1` vs `us-east-1`) is confirmed.
4. **Direct Webhooks Bypass Next.js Proxy:** Razorpay/Shiprocket stock mutations bypass proxy `revalidatePath`; mitigated by `s-maxage=120`, `revalidate=600`, and atomic MongoDB stock checks at checkout.
5. **Rollback Targets (Commit `0718362`):**
   - `zimor`: `vercel rollback dpl_31g5S9tvwWXeGW4DFC2Ak99XsmqJ`
   - `zimor-frontend`: `vercel rollback dpl_FKBgoo8WocGL4VpxU3wsGym3ACt1`
