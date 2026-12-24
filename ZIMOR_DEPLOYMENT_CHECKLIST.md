# ZIMOR — Production Deployment Checklist

## 1. Required Environment Variables
Verify both Vercel projects have the following configured before deployment:

**Backend (`zimor`):**
- `NODE_ENV=production`
- `MONGODB_URI` (MongoDB Atlas URI)
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, **`RAZORPAY_WEBHOOK_SECRET` (now mandatory in production for webhook signature verification)**
- `SESSION_SECRET` / JWT signing secrets, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ADMIN_ALLOWED_EMAILS`
- `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`, `SHIPROCKET_MUTATIONS_ENABLED` (and `SHIPROCKET_WEBHOOK_TOKEN` if using Shiprocket webhooks)
- `META_PIXEL_ID`, `META_CONVERSIONS_API_TOKEN`

**Frontend (`zimor-frontend`):**
- `NEXT_PUBLIC_API_URL` (and backend proxy origin env pointing to `zimor` backend Vercel URL)
- `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME=kbeyfu3d` (defaults to `kbeyfu3d` if omitted)
- `NEXT_PUBLIC_RAZORPAY_KEY_ID`

---

## 2. Database Index Migration (Run Once Before/During Deployment)
Because `autoIndex` is now `false` when `NODE_ENV=production`, run the index synchronization script against production MongoDB Atlas from a trusted machine/CI environment holding `MONGODB_URI`:

```bash
cd backend
npm ci
./node_modules/.bin/tsx scripts/ensure-indexes.ts
```

This syncs compound indexes across all Mongoose models, drops removed redundant single-field indexes cleanly, and activates the 30-day TTL index on `WebhookEventModel.createdAt`.

---

## 3. Vercel Configuration Verification
- **Backend (`backend/vercel.json`):** Confirm tight rewrites (`/api/(.*)`, `/api`, `/health`, `/`) deploy cleanly and arbitrary 404 probes do not trigger Express lambdas.
- **Vercel Dashboard Region:** Verify both `zimor` and `zimor-frontend` serverless function regions match MongoDB Atlas cluster region (`ap-south-1` / Mumbai) to minimize RTT and Active CPU wait/serialization overhead.
- **Optional Platform Protection:** Enable Vercel Attack Challenge Mode / rate limiting in Project Firewall if bot scraping spikes against public routes.

---

## 4. Recommended Deployment Order
1. **Sync MongoDB Atlas Indexes:** Execute `./node_modules/.bin/tsx scripts/ensure-indexes.ts` cleanly.
2. **Deploy Backend (`zimor`) First:** Confirm `GET /api/health` returns `200` (`database: "mongodb"`, `media: "cloudinary"`, `payment: "razorpay"`).
3. **Deploy Frontend (`zimor-frontend`) Second:** Wait for `next build` & Edge deployment to finish so SSR/ISR fetches pull from the updated backend.

---

## 5. Post-Deployment Smoke Tests (Non-Destructive)
- **Storefront & Media CDN:** Load `/`, `/shop`, `/category/tote-bags`, `/product/zimor-delo-tote`, `/about`, `/contact`. Inspect browser DevTools Network tab (`Img` and `Media` filters): confirm images and videos load directly from `https://res.cloudinary.com/kbeyfu3d/...` and zero storefront images/videos route through `/media/*`.
- **Anonymous Auth Check:** Open `/` in an Incognito window; verify `GET /api/auth/customer/me` and `GET /api/content/contact` do **not** fire on initial page load.
- **Customer & Admin Sessions:** Sign in as customer (`zimor_customer_hint=1` set), verify `/account` & wishlist work; log out and confirm `/account` prompts login cleanly. Sign in as admin, verify `/admin` dashboard stats (`?range=30d`/`all`), notification bell (`60s` visible-only `/unread-count`), `/admin/orders`, `/admin/customers`, `/admin/payments`, and visual media upload work.
- **Security Checks:** Confirm unauthenticated `GET /api/media` (`401`), `GET /api/shipping/status` (`401`), `GET /api/orders/123` (`401`), `POST /api/checkout/create-payment` with empty `items` (`400`), and `GET /robots.txt` / `/sitemap.xml` / `/llms.txt` (`200`).
- **Checkout Check (Safe Mode):** Proceed through checkout calculation (pincode serviceability, promo validation) without submitting a live production payment; verify review photo upload rejects files `> 5MB`.

---

## 6. Rollback Procedure
1. **Immediate Vercel Rollback:** Use Vercel Dashboard -> Deployments -> **Promote previous deployment to Production** on `zimor-frontend` and/or `zimor`.
2. **Code Rollback:** `git revert <commit>` on affected PR commits. Note that `WebhookEvent` TTL and removed duplicate indexes in MongoDB are harmless if older code is restored, or can be re-synced via `ensure-indexes.ts` after revert.

---

## 7. Post-Deployment Monitoring (First 24–72 Hours)
- Monitor **Vercel Usage -> Fluid Active CPU**, **Function Invocations**, **Fast Data Transfer**, and **ISR Reads / Writes** across both projects.
- Check **Vercel Runtime Logs** on `zimor` for any `401`/`403`/`429` spikes, `[MongoDB]` connection warnings, or Razorpay webhook signature `500` errors (which indicate a missing `RAZORPAY_WEBHOOK_SECRET` env var).
- Check **MongoDB Atlas Metrics** (`Connections`, `Scanned Objects / Returned`, `IOPS`).
