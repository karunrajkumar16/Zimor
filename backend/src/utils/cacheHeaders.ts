import { Request, Response } from 'express';

/**
 * Sets bfcache-compatible cache headers on public storefront reads while ensuring
 * authenticated admin requests or explicit `?fresh=1` checks bypass shared caches.
 */
export function setPublicCacheHeaders(
  req: Request,
  res: Response,
  maxAgeSeconds = 10,
  staleWhileRevalidateSeconds = 30
): void {
  const hasSessionCookie = Boolean(req.cookies?.zimor_admin_session || req.cookies?.zimor_customer_session);
  const bypass = req.query.fresh === '1' || Boolean(req.headers.authorization) || hasSessionCookie;
  if (bypass) {
    res.setHeader('Cache-Control', 'private, no-cache');
    return;
  }
  res.setHeader(
    'Cache-Control',
    `public, max-age=${maxAgeSeconds}, s-maxage=15, stale-while-revalidate=${staleWhileRevalidateSeconds}`
  );
}
