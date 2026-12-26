# ZIMOR — Fluid Active CPU Root-Cause Analysis

**Date:** 2026-12-26  
**Team / Plan:** `Zimor` (`team_K5QIOcDsCIPj5R8Y4u3PJwdH`) — **Hobby Plan**  
**Projects Inspected:** `zimor` (`prj_6bUeT6ap49A5v2nwFMMZymfqsQZZ`) · `zimor-frontend` (`prj_1U7ZgCHM3Cidys6RzI9B4ozGOGTw`)  
**Live Deployment Baseline:** Commit `0718362` (`dpl_31g5S9tvwWXeGW4DFC2Ak99XsmqJ` backend, `dpl_FKBgoo8WocGL4VpxU3wsGym3ACt1` frontend)

---

## 1. Normal Hobby Plan Allowance vs. Measured Usage

| Resource | Normal Hobby Allowance (Shared) | Baseline Availability |
|---|---|---|
| Fluid Active CPU | **4 CPU-hours / mo** (`14,400 s` / mo) | 30-min live window measured via Vercel MCP |
| Fluid Provisioned Memory | **360 GB-hours / mo** | Not separately queried (Observability Plus) |
| Function Invocations | **1,000,000 / mo** | 30-min live window measured via Vercel MCP |
| CDN Requests | **1,000,000 / mo** | **Unavailable** (HTTP 402 — Observability Plus required) |
| ISR Reads / Writes | **1,000,000 / 200,000 units (8 KB) / mo** | **Unavailable** (HTTP 402 — Observability Plus required) |
| Fast Data / Origin Transfer | **100 GB / 10 GB / mo** | **Unavailable** (HTTP 402 — Observability Plus required) |
| Billing Charges API | N/A | **Unavailable** (`404 costs_not_found`) |
| Trace Retention (`get_project_trace`) | 1 hour on Hobby | Requested trace IDs returned `404 not_found` |

> **Observability Note:** Vercel Hobby limits `vercel.function_invocation` queries to the last 30 minutes and gates `cdn_request` / `isr_operation` queries behind Observability Plus. No historical 30-day totals or temporary support boosts are invented here.

---

## 2. Live Production Baseline (`2026-12-26T14:36:00Z` → `15:04:00Z`)

Captured literally **1 cold storefront visit + sitemap** (`14:37:05Z`) followed **2m27s later** by **1 hot reload / ISR revalidation** (`14:39:32Z`):

| Project | Route / Path | Start Type | Invocations | Active CPU (ms) | Avg Duration (ms) | Peak Mem (MB) | Avg Throttle % |
|---|---|---|---:|---:|---:|---:|---:|
| `zimor` | `/api/products` | `cold` | 2 | 410 (205 avg) | 4,669.5 | 257 | 0.62% |
| `zimor` | `/api/categories` | `cold` | 2 | 360 (180 avg) | 4,464.5 | 258 | 0.64% |
| `zimor` | `/api/content/homepage` | `cold` | 1 | 200 | 4,757.0 | 257 | 0.44% |
| `zimor` | `/api/visual-media/profession` | `cold` | 1 | 180 | 4,648.0 | 256 | 0.69% |
| `zimor` | `/api/products` | `hot` | 1 | 200 | 1,557.0 | 259 | 5.78% |
| `zimor` | `/api/categories` | `hot` | 1 | 160 | 1,352.0 | 261 | 6.43% |
| `zimor` | `/api/content/homepage` | `hot` | 1 | 150 | 1,719.0 | 258 | 2.97% |
| `zimor` | `/api/visual-media/profession` | `hot` | 1 | 160 | 1,539.0 | 262 | 9.75% |
| `zimor-frontend` | `/` | `cold` | 1 | 380 | 5,697.0 | 222 | 0.70% |
| `zimor-frontend` | `/sitemap.xml` | `cold` | 1 | 350 | 5,570.0 | 208 | 0.68% |
| `zimor-frontend` | `/sitemap.xml` | `prewarmed` | 1 | 140 | 163.0 | 199 | 20.25% |
| `zimor-frontend` | `/` | `hot` | 1 | 120 | 1,700.0 | 230 | 1.29% |

- **Totals (14 invocations):** Backend `zimor` = **1,820 ms Active CPU** (`30.74 s` elapsed wall duration); Frontend `zimor-frontend` = **990 ms Active CPU** (`13.13 s` elapsed wall duration). Combined: **2.81 s Active CPU** (`43.87 s` duration) for one cold visit + one warm reload + sitemap.
- **Runtime Errors (`7d`):** `zimor-frontend` = 0; `zimor` = 1 warning cluster (`MONGOOSE` deprecated `{ new: true }` option on `findOneAndUpdate`/`findOneAndReplace`).
- **Active CPU vs. Elapsed Duration:** Active CPU is 4–10% of elapsed time during cold/reconnect requests because ~1.2–4.5 s is spent waiting on MongoDB Atlas TLS/SCRAM handshakes across US East (`iad1`) ↔ India (`ap-south-1`).

---

## 3. Confirmed Root Causes (Ranked by CPU & Invocation Impact)

| Priority | Exact File / Function | Root Cause | Impact |
|---|---|---|---|
| **P0** | `frontend/src/app/page.tsx:24-28`, `shop/page.tsx`, `category/[slug]/page.tsx`, `product/[slug]/page.tsx`, `sitemap.ts`, `llms.txt/route.ts` + `backend/src/routes/index.ts` | **SSR request fan-out & no batched endpoint.** `/` fires 4 parallel backend calls, `/shop` & `/category/*` fire 3, `/product/*` fires 4, `/sitemap.xml` & `/llms.txt` fire 2 (including unused `/api/categories`). Live logs confirmed **6 simultaneous backend cold starts** at `14:37:05Z`, each opening its own MongoDB connection. | 4–6× backend invocations and CPU per cold burst. |
| **P0** | `backend/src/controllers/*` + `frontend/src/app/api/[[...path]]/route.ts:75-100` + page `revalidate` exports | **Short CDN `s-maxage`, SWR triggers & clamped ISR.** Backend TTLs (`profession`: 10s, `products`/`content`: 30s, `categories`: 60s), proxy caps (`15s`–`60s`), and ISR `revalidate = 120s` guaranteed **100% cache miss / SWR re-invocation** after the 147s gap even though on-demand `revalidateTag`/`revalidatePath` already runs on mutations. At steady traffic, `/` ISR alone (`720/day × 4 calls × 170ms`) can consume **~4.08 CPU-hours/mo**, exceeding Hobby's 4h limit. | Dominant recurring Active CPU driver. |
| **P0** | `backend/src/server.ts:62` | **Unconditional `cors()` emits `Vary: Origin` on no-origin SSR GETs**, fragmenting CDN cache keys. | Reduces edge cache hit rate. |
| **P1** | `backend/src/db/mongodb.ts:69` + `backend/src/utils/readCache.ts:24-29` | **Short `maxIdleTimeMS: 60000` & short `readCache` TTLs** (`categories` 60s, `content` 30s, `reviews` 15s). After the 147s gap, Atlas dropped sockets across all 4 warm containers, forcing ~1.35–1.72 s reconnects and 150–200 ms CPU per "hot" call. | Inflates warm request CPU & duration. |
| **P1** | `backend/src/services/invoiceService.ts`, `razorpay-provider.ts`, `auth/index.ts`, `cloudinary-provider.ts`, `mediaController.ts`, `visualMediaController.ts`, `config/index.ts` | **Heavy eager top-level imports & 3× `dotenv.config()`.** Every storefront cold start parsed `pdfkit` (~4.7 MB), `google-auth-library` (~1.1 MB), `bcryptjs` (~140 KB), `cloudinary` (~552 KB), and `razorpay` (~488 KB), hitting **256–262 MB peak RAM** and 180–205 ms CPU. | Inflates cold-start CPU & memory on every container. |
| **P1** | Vercel Project `resourceConfig` (both projects) | **`functionDefaultRegions: ["iad1"]` (US East) & `functionDefaultTimeout: 300s`.** Cross-region RTT (`iad1` ↔ India/Atlas) extends wall duration and Provisioned Memory; 300s timeout risks runaway hung sockets. | Higher latency, GB-hr drain, and timeout exposure. |
| **P2** | 8 backend production files (21 sites) | Deprecated Mongoose 9 `{ new: true }` option emits runtime warnings. | Log noise / minor overhead. |
| **P2** | `backend/src/controllers/{storefront,content,shopByProfession,aboutMedia,visualMedia}Controller.ts` | `setPublicCacheHeaders()` was called **before** `await db.*`, risking caching transient HTTP `500` errors on CDN (discovered during verification). | Availability/error-caching risk. |
| **P2** | `frontend/src/components/layout/AnnouncementBar.tsx` | 120s `sessionStorage` cache causes extra `/api/content/announcements` calls across fresh sessions/tabs. | Extra proxy + backend invocation per session. |
| **Compliance** | Vercel Team `Zimor` plan | Hobby plan is restricted to **non-commercial** use; commercial e-commerce (`zimorworld.com`) should plan migration to Pro. | Policy/pause risk independent of CPU quota. |
