# ZIMOR — Fluid Active CPU Monitoring & Alerting Guide

**Target Traffic:** ≥ 500 daily users (~15,000 sessions/month) safely inside normal Hobby quotas (4 CPU-hours/mo shared across `zimor` + `zimor-frontend`).

---

## 1. Daily & Monthly CPU Budget Math (Hobby Plan)

| Metric | Monthly Hobby Limit | Safe Daily Budget (70% Cap) | Pause Risk Threshold (85%+) |
|---|---:|---:|---:|
| **Fluid Active CPU** (shared) | **4.00 CPU-hrs** (`14,400 s`) | **≤ 336 s/day** (`5.6 min/day`) | `> 408 s/day` (`6.8 min/day`) |
| **Fluid Provisioned Memory** | **360 GB-hrs/mo** | **≤ 8.4 GB-hrs/day** | `> 10.2 GB-hrs/day` |
| **Function Invocations** | **1,000,000/mo** | **≤ 23,000/day** | `> 28,000/day` |
| **CDN Requests** | **1,000,000/mo** | **≤ 23,000/day** | `> 28,000/day` |
| **ISR Writes** (8 KB units) | **200,000/mo** | **≤ 4,600/day** | `> 5,600/day` |
| **Fast Origin Transfer** | **10 GB/mo** | **≤ 230 MB/day** | `> 280 MB/day` |

**Per-visit budget target (post-fix):**
- Cold uncached `/` visit: **~1 backend call** (`storefront/home`) instead of 4.
- Warm repeat visit within `120s` (backend CDN) / `600s` (ISR): **0 backend CPU** and **0 SSR CPU**.
- At 500 users/day (~1.5× safety margin if bots/crawlers add load), keep combined Active CPU **< 120–200 s/day** (`1.0–1.7 CPU-hrs/mo`).

---

## 2. Where to Check Post-Deploy (Free / No Paid Add-Ons Required)

1. **Vercel Dashboard → Team `Zimor` → Usage** (free on Hobby):
   - Track rolling 30-day **Fluid Active CPU**, **Function Invocations**, **Provisioned Memory**, **ISR Reads/Writes**, and **Fast Data / Origin Transfer**.
2. **Vercel Dashboard → Project → Firewall** (Hobby allows 3 custom rules + 1 rate-limit rule):
   - Block common scanner paths (`/wp-admin*`, `/wp-login*`, `/.env*`, `/xmlrpc.php`, `/*.php`) at Edge so bots never wake Fluid Functions.
   - Add the 1 allowed Fixed Window rate-limit rule against aggressive scraping of `/api/storefront/*` or `/api/products*`.
3. **Vercel Runtime Logs (1-hour Hobby window)** / **MCP `query_observability_metrics`** (last 30 minutes only on Hobby):
   - Check `zimor` logs for:
     - Repeated `[MongoDB] Successfully connected to cluster` lines (indicates cold-start storms or dropped sockets).
     - `401`/`403`/`429`/`500` bursts.
     - Confirm **zero** `MONGOOSE ... new option is deprecated` warnings remain.
4. **MongoDB Atlas Metrics (Free Tier):**
   - Monitor **Connections**, **Network I/O**, and **Scanned Objects / Returned** (`< 10:1` ratio on catalog/order routes).

---

## 3. Recommended Alert Thresholds & Response Playbook

| Signal | Warning | Action Required |
|---|---|---|
| Rolling monthly Fluid Active CPU | `≥ 2.0 hrs` (50%) by day 15 | Inspect top `route` + `functionStartType` in last 30m metrics + Firewall logs for bots. |
| Rolling monthly Fluid Active CPU | `≥ 3.2 hrs` (80%) | Enable Vercel Attack Challenge Mode temporarily; raise `storefront/home` `s-maxage` from `120` → `300`; verify no admin polling tab left open. |
| Single warm backend request CPU | `> 150 ms` avg | Check if Atlas sockets are still dropping (`[MongoDB] Successfully connected` on warm hits) and confirm Atlas region matches Vercel region. |
| Concurrent cold starts per page load | `> 2` | Check if any component bypassed `getStorefrontHomeServer()` / `getStorefrontProductPageServer()` or re-introduced client mount fetches. |
| Backend peak memory | `> 240 MB` steadily | Confirm lazy imports (`pdfkit`, `razorpay`, `cloudinary`, `google-auth-library`, `bcryptjs`) stayed dynamic. |
| `5xx` errors on `/api/storefront/*` | Any sustained burst | Confirm `Cache-Control` stays unset/private on `500` responses; inspect Atlas connectivity & deploy logs. |

---

## 4. What Requires Upgrade to Measure Directly
- **>30-minute function history, `cdn_request` hit ratios, `isr_operation` counts, and per-route latency charts** require **Observability Plus** (paid add-on, not enabled automatically).
- **Multi-region failover, higher rate-limit rules, and commercial e-commerce compliance** require **Vercel Pro**.
- Until upgrading, compare a **20-minute post-deploy `query_observability_metrics` snapshot** against the baseline in [ZIMOR_FLUID_CPU_ROOT_CAUSE.md](file:///Users/karunrajkumarsingh/Desktop/zimor/ZIMOR_FLUID_CPU_ROOT_CAUSE.md) and monitor Dashboard **Usage** daily for the first 7 days.
