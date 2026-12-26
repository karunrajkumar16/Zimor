/**
 * Focused regression tests for Zimor Fluid CPU optimization fixes:
 * 1. Public review sanitization (strips customerEmail, customerId, orderId, moderatedBy, moderatedAt, moderationNote)
 * 2. readCache.ts serverless TTL clamp (preserves 0 opt-out & respects shorter caller TTLs)
 * 3. CORS & Vary: Origin headers across no-Origin and Origin requests
 * 4. Storefront batched endpoint & ?fresh=1 stock/price freshness bypass
 */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';

process.env.USE_MOCK_DB = 'true';
process.env.USE_MOCK_MEDIA = 'true';
process.env.USE_MOCK_PAYMENT = 'true';
process.env.NODE_ENV = 'development';
process.env.VERCEL = '1';

const { sanitizePublicReview } = await import('./src/controllers/reviewController.js');
const { readCache } = await import('./src/utils/readCache.js');
const { app } = await import('./src/server.js');

function invoke(method: string, url: string, headers: Record<string, string> = {}) {
  return new Promise<{ status: number; headers: Record<string, string>; body: string }>((resolve) => {
    const req = new EventEmitter() as any;
    req.method = method;
    req.url = url;
    req.originalUrl = url;
    req.path = url.split('?')[0];
    req.headers = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
    req.socket = { remoteAddress: '127.0.0.1' };
    req.connection = req.socket;
    req.cookies = {};

    const resHeaders: Record<string, string> = {};
    const chunks: Buffer[] = [];
    const res = new EventEmitter() as any;
    res.statusCode = 200;
    res.headersSent = false;
    res.locals = {};
    res.setHeader = (k: string, v: any) => { resHeaders[k.toLowerCase()] = String(v); };
    res.getHeader = (k: string) => resHeaders[k.toLowerCase()];
    res.getHeaders = () => resHeaders;
    res.hasHeader = (k: string) => k.toLowerCase() in resHeaders;
    res.removeHeader = (k: string) => { delete resHeaders[k.toLowerCase()]; };
    res.writeHead = (code: number, h?: Record<string, string>) => {
      res.statusCode = code;
      if (h) for (const [k, v] of Object.entries(h)) resHeaders[k.toLowerCase()] = String(v);
      res.headersSent = true;
    };
    res.status = (code: number) => { res.statusCode = code; return res; };
    res.json = (obj: any) => { resHeaders['content-type'] = 'application/json'; res.end(JSON.stringify(obj)); return res; };
    res.send = (d: any) => { res.end(d); return res; };
    res.write = (c: any) => { chunks.push(Buffer.from(c)); return true; };
    res.end = (c?: any) => {
      if (c) chunks.push(Buffer.from(c));
      res.headersSent = true;
      resolve({ status: res.statusCode, headers: resHeaders, body: Buffer.concat(chunks).toString('utf8') });
    };
    app.handle(req, res, (err: any) => {
      resolve({ status: err?.status || 500, headers: resHeaders, body: JSON.stringify({ error: err?.message }) });
    });
  });
}

// 1. Review sanitization
const sanitized = sanitizePublicReview({
  id: 'rev-1',
  productSlug: 'zimor-delo-tote',
  customerName: 'Asha',
  customerEmail: 'asha@example.com',
  customerId: 'cust-123',
  orderId: 'ord-456',
  moderatedBy: 'admin@zimorworld.com',
  moderatedAt: '2026-12-26T00:00:00Z',
  moderationNote: 'internal note',
  rating: 5,
  comment: 'Great tote',
  status: 'approved',
  verifiedPurchase: true,
  createdAt: '2026-12-26T00:00:00Z',
});
assert.equal(sanitized.customerEmail, undefined, 'customerEmail must be stripped');
assert.equal(sanitized.customerId, undefined, 'customerId must be stripped');
assert.equal(sanitized.orderId, undefined, 'orderId must be stripped');
assert.equal(sanitized.moderatedBy, undefined, 'moderatedBy must be stripped');
assert.equal(sanitized.moderatedAt, undefined, 'moderatedAt must be stripped');
assert.equal(sanitized.moderationNote, undefined, 'moderationNote must be stripped');
assert.equal(sanitized.customerName, 'Asha');
assert.equal(sanitized.rating, 5);
console.log('✓ [PASS] Review sanitization strips all private/internal fields');

// 2. readCache TTL clamp under VERCEL=1
readCache.clear();
readCache.set('categories:optout', ['x'], 0);
assert.equal(readCache.get('categories:optout'), undefined, 'TTL 0 must opt out of caching');

readCache.set('content:short', { v: 1 }, 50);
assert.deepEqual(readCache.get('content:short'), { v: 1 });
await new Promise((r) => setTimeout(r, 70));
assert.equal(readCache.get('content:short'), undefined, 'Shorter caller TTL (50ms) must be respected, not bumped to 180s');

readCache.set('products:all', [{ id: '1' }], 60_000);
assert.equal(readCache.get('products:all'), undefined, 'products:* must not persist cross-request in serverless');
console.log('✓ [PASS] readCache preserves TTL=0 opt-out, respects shorter TTLs, and keeps products:* uncached');

// 3. CORS & Vary: Origin + ?fresh=1 freshness bypass
const homeNoOrigin = await invoke('GET', '/api/storefront/home');
assert.equal(homeNoOrigin.status, 200);
assert.ok(homeNoOrigin.headers['cache-control']?.includes('s-maxage=60'), 'Expected bounded s-maxage=60');
assert.ok(homeNoOrigin.headers['vary']?.toLowerCase().includes('origin'), 'Vary must include Origin');

const homeWithOrigin = await invoke('GET', '/api/storefront/home', { Origin: 'https://zimorworld.com' });
assert.equal(homeWithOrigin.status, 200);
assert.equal(homeWithOrigin.headers['access-control-allow-origin'], 'https://zimorworld.com');
assert.ok(homeWithOrigin.headers['vary']?.toLowerCase().includes('origin'));

const homeFresh = await invoke('GET', '/api/storefront/home?fresh=1');
assert.equal(homeFresh.status, 200);
assert.equal(homeFresh.headers['cache-control'], 'private, no-store, max-age=0');
console.log('✓ [PASS] CORS Vary: Origin and ?fresh=1 cache-bypass headers verified');
