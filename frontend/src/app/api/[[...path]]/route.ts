import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';

const REVALIDATABLE_PREFIXES = [
  'products',
  'categories',
  'content',
  'about-media',
  'visual-media',
  'homepage-media',
  'reviews',
];

const STOCK_MUTATION_PREFIXES = [
  'orders',
  'checkout/verify-payment',
  'payments/verify',
  'payments/webhook',
];

// Strictly non-personalized public GET routes eligible for shared proxy & Edge CDN caching.
// Private/transactional/auth/admin/customer/payment/shipping/meta/media routes are intentionally excluded.
const PRIVATE_PROXY_PREFIXES = [
  'auth',
  'admin',
  'orders',
  'customers',
  'checkout',
  'payments',
  'shipping',
  'promotions',
  'meta',
  'media',
  'health',
];

interface PublicCachePolicy {
  maxAge: number;
  swr: number;
  tags: string[];
}

interface CachedProxyEntry {
  status: number;
  statusText: string;
  body: ArrayBuffer;
  headers: Array<[string, string]>;
  tags: string[];
  expiresAt: number;
}

const MAX_PROXY_CACHE_ENTRIES = 200;
const MAX_CACHEABLE_BODY_BYTES = 512 * 1024;
const proxyGetCache = new Map<string, CachedProxyEntry>();

function getPublicCachePolicy(subpath: string): PublicCachePolicy | null {
  const clean = subpath.replace(/^\/+/, '').toLowerCase();
  if (!clean) return null;

  const segments = clean.split('/').filter(Boolean);
  if (segments.length === 0) return null;
  if (segments.includes('admin')) return null;

  const root = segments[0];
  if (PRIVATE_PROXY_PREFIXES.includes(root)) return null;

  if (root === 'products') {
    // Keep inventory and price cache window brief and tag-invalidated on mutations
    return { maxAge: 15, swr: 60, tags: ['api-public', 'api-products'] };
  }
  if (root === 'categories') {
    return { maxAge: 60, swr: 300, tags: ['api-public', 'api-categories'] };
  }
  if (root === 'content') {
    return { maxAge: 30, swr: 120, tags: ['api-public', 'api-content'] };
  }
  if (
    clean === 'about-media' ||
    clean === 'homepage-media' ||
    clean === 'visual-media' ||
    clean === 'visual-media/homepage' ||
    clean === 'visual-media/profession'
  ) {
    return { maxAge: 30, swr: 120, tags: ['api-public', 'api-media-config'] };
  }
  if (clean === 'reviews' || clean === 'reviews/stats') {
    return { maxAge: 30, swr: 120, tags: ['api-public', 'api-reviews'] };
  }

  return null;
}

function invalidateProxyCacheByTags(tags: string[]) {
  if (tags.length === 0) return;
  for (const [key, entry] of proxyGetCache.entries()) {
    if (entry.tags.some((t) => tags.includes(t))) {
      proxyGetCache.delete(key);
    }
  }
}

function parseMaxAgeDirective(header: string | null): number | null {
  if (!header) return null;
  const sMaxMatch = header.match(/s-maxage=(\d+)/i);
  if (sMaxMatch) return Number(sMaxMatch[1]);
  const maxMatch = header.match(/max-age=(\d+)/i);
  return maxMatch ? Number(maxMatch[1]) : null;
}

function getTagsForMutationSubpath(subpath: string): string[] {
  const clean = subpath.toLowerCase();
  const tags = new Set<string>();
  if (clean.startsWith('products') || STOCK_MUTATION_PREFIXES.some((p) => clean.startsWith(p))) {
    tags.add('api-products');
  }
  if (clean.startsWith('categories')) {
    tags.add('api-categories');
  }
  if (clean.startsWith('content')) {
    tags.add('api-content');
  }
  if (
    clean.startsWith('about-media') ||
    clean.startsWith('visual-media') ||
    clean.startsWith('homepage-media')
  ) {
    tags.add('api-media-config');
    if (clean.startsWith('visual-media')) tags.add('api-content');
  }
  if (clean.startsWith('reviews') && clean !== 'reviews/upload-photo' && clean !== 'reviews/cleanup-photos') {
    tags.add('api-reviews');
  }
  return Array.from(tags);
}

function triggerStorefrontRevalidation(
  subpath: string,
  mutatedSlug?: string | null
): { attempted: boolean; revalidated: boolean; error?: string } {
  try {
    const clean = subpath.toLowerCase();
    if (clean === 'reviews/upload-photo' || clean === 'reviews/cleanup-photos') {
      return { attempted: false, revalidated: true };
    }

    const tags = getTagsForMutationSubpath(subpath);
    invalidateProxyCacheByTags(tags);
    for (const tag of tags) {
      revalidateTag(tag);
    }

    const isContentMutation = REVALIDATABLE_PREFIXES.some((prefix) => clean.startsWith(prefix));
    const isStockMutation = STOCK_MUTATION_PREFIXES.some((prefix) => clean.startsWith(prefix));
    if (!isContentMutation && !isStockMutation) {
      return { attempted: tags.length > 0, revalidated: true };
    }

    revalidatePath('/');
    revalidatePath('/shop');
    revalidatePath('/category/[slug]', 'page');
    revalidatePath('/product/[slug]', 'page');
    if (mutatedSlug) {
      revalidatePath(`/product/${mutatedSlug}`);
    }
    if (clean.startsWith('products')) {
      revalidatePath('/sitemap.xml');
      revalidatePath('/llms.txt');
    }
    if (isContentMutation) {
      revalidatePath('/about');
    }
    if (clean.startsWith('content')) {
      revalidatePath('/policy');
      revalidatePath('/faq');
      revalidatePath('/contact');
    }
    return { attempted: true, revalidated: true };
  } catch (err: any) {
    console.error(`[API Proxy Revalidation Error] Failed revalidating after ${subpath}:`, err?.message || err);
    return {
      attempted: true,
      revalidated: false,
      error: err?.message || 'Storefront cache revalidation failed',
    };
  }
}

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
]);

async function handleProxy(
  req: NextRequest,
  context: { params: Promise<{ path?: string[] }> }
) {
  let backendBase = (process.env.BACKEND_URL || 'http://127.0.0.1:5001').trim().replace(/\/+$/, '');
  if (backendBase.startsWith('http://localhost:')) {
    backendBase = backendBase.replace('http://localhost:', 'http://127.0.0.1:');
  }
  const resolvedParams = await context.params;
  const pathSegments = resolvedParams.path || [];
  const subpath = pathSegments.join('/');

  const search = req.nextUrl.search;
  const targetUrl = subpath
    ? `${backendBase}/api/${subpath}${search}`
    : `${backendBase}/api${search}`;

  // Forward incoming headers
  const forwardHeaders = new Headers();
  req.headers.forEach((val, key) => {
    const lowerKey = key.toLowerCase();
    if (!HOP_BY_HOP_HEADERS.has(lowerKey)) {
      forwardHeaders.set(key, val);
    }
  });

  // Ensure host header points to target
  try {
    const parsedTarget = new URL(targetUrl);
    forwardHeaders.set('host', parsedTarget.host);
  } catch {}

  // Request body handling
  const method = req.method.toUpperCase();
  const isIdempotent = method === 'GET' || method === 'HEAD';
  let body: BodyInit | undefined = undefined;
  if (!isIdempotent) {
    const arrayBuffer = await req.arrayBuffer();
    if (arrayBuffer.byteLength > 0) {
      body = arrayBuffer;
    }
  }

  const hasAuthHeader = Boolean(req.headers.get('authorization'));
  const hasAdminSession = Boolean(req.cookies.get('zimor_admin_session')?.value);
  const bypassRequested = req.nextUrl.searchParams.get('fresh') === '1';
  const publicPolicy = isIdempotent ? getPublicCachePolicy(subpath) : null;
  const isCacheablePublicGet =
    Boolean(publicPolicy) && !hasAuthHeader && !hasAdminSession && !bypassRequested;
  const proxyCacheKey = isCacheablePublicGet ? `${method}:${targetUrl}` : null;

  if (isCacheablePublicGet) {
    // Strip credentials before forwarding shared public catalog/content GET requests
    forwardHeaders.delete('cookie');
    forwardHeaders.delete('authorization');

    if (proxyCacheKey) {
      const cached = proxyGetCache.get(proxyCacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        const hitHeaders = new Headers(cached.headers);
        hitHeaders.set('X-Proxy-Cache', 'HIT');
        return new NextResponse(method === 'HEAD' ? null : cached.body.slice(0), {
          status: cached.status,
          statusText: cached.statusText,
          headers: hitHeaders,
        });
      }
      if (cached) {
        proxyGetCache.delete(proxyCacheKey);
      }
    }
  }

  const upstreamTimeoutMs = isIdempotent ? 12_000 : 22_000;
  const maxAttempts = isIdempotent ? 2 : 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), upstreamTimeoutMs);

    try {
      const upstreamRes = await fetch(targetUrl, {
        method,
        headers: forwardHeaders,
        body,
        redirect: 'manual', // Preserve 301/302/307 redirects for caller (e.g. Google OAuth)
        cache: 'no-store',
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (
        isIdempotent &&
        attempt < maxAttempts &&
        (upstreamRes.status === 502 || upstreamRes.status === 503 || upstreamRes.status === 504)
      ) {
        await new Promise((r) => setTimeout(r, 200));
        continue;
      }

      // Handle redirects (e.g. Google OAuth 302)
      if (upstreamRes.status >= 300 && upstreamRes.status < 400 && upstreamRes.headers.has('location')) {
        const location = upstreamRes.headers.get('location')!;
        const redirectResponse = NextResponse.redirect(location, upstreamRes.status);
        redirectResponse.headers.set('Cache-Control', 'private, no-store, max-age=0');
        if (typeof (upstreamRes.headers as any).getSetCookie === 'function') {
          const cookies = (upstreamRes.headers as any).getSetCookie();
          for (const cookie of cookies) {
            redirectResponse.headers.append('set-cookie', cookie);
          }
        }
        return redirectResponse;
      }

      // Forward response headers
      const responseHeaders = new Headers();
      upstreamRes.headers.forEach((val, key) => {
        const lowerKey = key.toLowerCase();
        if (!HOP_BY_HOP_HEADERS.has(lowerKey) && lowerKey !== 'content-encoding') {
          responseHeaders.set(key, val);
        }
      });

      // Forward set-cookie headers
      const setCookies =
        typeof (upstreamRes.headers as any).getSetCookie === 'function'
          ? ((upstreamRes.headers as any).getSetCookie() as string[])
          : [];
      if (setCookies.length > 0 && !isCacheablePublicGet) {
        responseHeaders.delete('set-cookie');
        for (const cookie of setCookies) {
          responseHeaders.append('set-cookie', cookie);
        }
      } else if (isCacheablePublicGet) {
        responseHeaders.delete('set-cookie');
      }

      const upstreamCc = (upstreamRes.headers.get('cache-control') || '').toLowerCase();
      const upstreamForbidsCache =
        upstreamCc.includes('private') ||
        upstreamCc.includes('no-store') ||
        upstreamCc.includes('no-cache');

      const shouldStorePublicCache =
        isCacheablePublicGet &&
        publicPolicy !== null &&
        upstreamRes.ok &&
        setCookies.length === 0 &&
        !upstreamForbidsCache;

      if (shouldStorePublicCache && publicPolicy) {
        const backendMaxAge = parseMaxAgeDirective(upstreamCc);
        const ttl =
          backendMaxAge !== null && backendMaxAge > 0
            ? Math.min(publicPolicy.maxAge, backendMaxAge)
            : publicPolicy.maxAge;
        const ccVal = `public, max-age=${ttl}, s-maxage=${ttl}, stale-while-revalidate=${publicPolicy.swr}`;
        responseHeaders.set('Cache-Control', ccVal);
        responseHeaders.set('Vary', 'Accept-Encoding');

        if (proxyCacheKey && ttl > 0 && method === 'GET') {
          const bodyBuf = await upstreamRes.arrayBuffer();
          if (bodyBuf.byteLength <= MAX_CACHEABLE_BODY_BYTES) {
            if (proxyGetCache.size >= MAX_PROXY_CACHE_ENTRIES) {
              const oldest = proxyGetCache.keys().next().value;
              if (oldest !== undefined) proxyGetCache.delete(oldest);
            }
            const cachedHeaders = Array.from(responseHeaders.entries());
            proxyGetCache.set(proxyCacheKey, {
              status: upstreamRes.status,
              statusText: upstreamRes.statusText,
              body: bodyBuf,
              headers: cachedHeaders,
              tags: publicPolicy.tags,
              expiresAt: Date.now() + ttl * 1000,
            });
          }
          responseHeaders.set('X-Proxy-Cache', 'MISS');
          return new NextResponse(bodyBuf, {
            status: upstreamRes.status,
            statusText: upstreamRes.statusText,
            headers: responseHeaders,
          });
        }
      } else {
        // Never allow public/CDN caching of errors, mutations, auth, admin, cart, checkout, or private endpoints
        const lowerSubpath = subpath.toLowerCase();
        if (lowerSubpath === 'auth/customer/me' && isIdempotent && upstreamRes.ok) {
          responseHeaders.set('Cache-Control', 'private, no-cache');
        } else {
          responseHeaders.set('Cache-Control', 'private, no-store, max-age=0');
        }
      }

      if (!isIdempotent && upstreamRes.ok) {
        const lowerSubpath = subpath.toLowerCase();
        let mutatedSlug: string | null = req.nextUrl.searchParams.get('slug');
        const isSlugEndpoint = lowerSubpath.startsWith('products') || lowerSubpath.startsWith('reviews');
        const isJsonResponse = upstreamRes.headers.get('content-type')?.includes('application/json');

        if (isSlugEndpoint && isJsonResponse) {
          const bodyBuf = await upstreamRes.arrayBuffer();
          try {
            const parsed = JSON.parse(new TextDecoder().decode(bodyBuf));
            mutatedSlug =
              parsed?.product?.slug ||
              parsed?.review?.productSlug ||
              parsed?.slug ||
              mutatedSlug;
          } catch {
            // Ignore non-JSON body parse failures
          }
          const revalResult = triggerStorefrontRevalidation(subpath, mutatedSlug);
          if (revalResult.attempted) {
            responseHeaders.set('X-Storefront-Revalidated', revalResult.revalidated ? 'true' : 'false');
            if (revalResult.error) {
              responseHeaders.set('X-Storefront-Revalidation-Error', revalResult.error.slice(0, 200));
            }
          }
          return new NextResponse(bodyBuf, {
            status: upstreamRes.status,
            statusText: upstreamRes.statusText,
            headers: responseHeaders,
          });
        }

        const revalResult = triggerStorefrontRevalidation(subpath, mutatedSlug);
        if (revalResult.attempted) {
          responseHeaders.set('X-Storefront-Revalidated', revalResult.revalidated ? 'true' : 'false');
          if (revalResult.error) {
            responseHeaders.set('X-Storefront-Revalidation-Error', revalResult.error.slice(0, 200));
          }
        }
      }

      return new NextResponse(upstreamRes.body, {
        status: upstreamRes.status,
        statusText: upstreamRes.statusText,
        headers: responseHeaders,
      });
    } catch (err: any) {
      clearTimeout(timer);
      if (isIdempotent && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 200));
        continue;
      }
      const isTimeout = err?.name === 'AbortError';
      console.error(`[API Proxy Error] Failed to proxy ${method} ${targetUrl}:`, err?.message || err);
      return NextResponse.json(
        {
          error: isTimeout
            ? 'Backend service timed out. Please try again.'
            : 'Backend service temporarily unavailable',
          details: err?.message,
        },
        { status: isTimeout ? 504 : 502 }
      );
    }
  }

  return NextResponse.json(
    { error: 'Backend service temporarily unavailable' },
    { status: 502 }
  );
}

export const GET = handleProxy;
export const POST = handleProxy;
export const PUT = handleProxy;
export const PATCH = handleProxy;
export const DELETE = handleProxy;
export const OPTIONS = handleProxy;
export const HEAD = handleProxy;
