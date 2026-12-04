import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';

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

function triggerStorefrontRevalidation(subpath: string, mutatedSlug?: string | null) {
  try {
    const clean = subpath.toLowerCase();
    if (clean === 'reviews/upload-photo' || clean === 'reviews/cleanup-photos') {
      return;
    }
    const isContentMutation = REVALIDATABLE_PREFIXES.some((prefix) => clean.startsWith(prefix));
    const isStockMutation = STOCK_MUTATION_PREFIXES.some((prefix) => clean.startsWith(prefix));
    if (!isContentMutation && !isStockMutation) return;

    revalidatePath('/');
    revalidatePath('/shop');
    revalidatePath('/product/[slug]', 'page');
    if (mutatedSlug) {
      revalidatePath(`/product/${mutatedSlug}`);
    }
    if (isContentMutation) {
      revalidatePath('/about');
    }
    if (clean.startsWith('content')) {
      revalidatePath('/policy');
      revalidatePath('/faq');
      revalidatePath('/contact');
    }
  } catch {
    // Best-effort ISR revalidation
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
      if (typeof (upstreamRes.headers as any).getSetCookie === 'function') {
        const cookies = (upstreamRes.headers as any).getSetCookie();
        if (cookies.length > 0) {
          responseHeaders.delete('set-cookie');
          for (const cookie of cookies) {
            responseHeaders.append('set-cookie', cookie);
          }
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
          triggerStorefrontRevalidation(subpath, mutatedSlug);
          return new NextResponse(bodyBuf, {
            status: upstreamRes.status,
            statusText: upstreamRes.statusText,
            headers: responseHeaders,
          });
        }

        triggerStorefrontRevalidation(subpath, mutatedSlug);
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
