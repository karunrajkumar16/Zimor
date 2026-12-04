// Centralized API Client for Zimor Storefront and Admin Portal
// In the browser: Requests use same-origin relative paths (/api/...) routed through Next.js server-side API proxy.
// On the server (SSR / Route Handlers): Requests directly call BACKEND_URL without public exposure.

export function resolveBackendUrl(): string {
  if (typeof window === 'undefined') {
    return (process.env.BACKEND_URL || 'http://localhost:5001').trim().replace(/\/+$/, '');
  }
  return '';
}

export const BACKEND_URL = resolveBackendUrl();

export function apiUrl(endpoint: string): string {
  const path = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const base = resolveBackendUrl();
  if (path.startsWith('/api')) {
    return `${base}${path}`;
  }
  return `${base}/api${path}`;
}

export interface ApiFetchOptions extends RequestInit {
  timeoutMs?: number;
}

export async function parseJsonSafe<T = any>(res: Response, fallback: T = {} as T): Promise<T> {
  try {
    return (await res.json()) as T;
  } catch {
    return fallback;
  }
}

export async function apiFetch(endpoint: string, options: ApiFetchOptions = {}): Promise<Response> {
  const url = apiUrl(endpoint);
  const { timeoutMs, signal: externalSignal, ...fetchOptions } = options;
  const headers = new Headers(fetchOptions.headers || {});

  if (typeof window !== 'undefined') {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error('You appear to be offline. Please check your internet connection and try again.');
    }

    try {
      const isAdminTarget =
        endpoint.includes('/admin') ||
        endpoint === '/api/auth/me' ||
        endpoint === '/api/auth/logout' ||
        window.location.pathname.startsWith('/admin');

      const adminToken = localStorage.getItem('zimor_admin_token');
      const customerToken =
        sessionStorage.getItem('zimor_customer_token') ||
        localStorage.getItem('zimor_customer_token');

      const token = isAdminTarget ? adminToken : (customerToken || adminToken);
      if (token && !headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${token}`);
      }
    } catch {
      // Ignore storage access errors in restricted contexts
    }
  }

  const effectiveTimeoutMs =
    typeof timeoutMs === 'number'
      ? timeoutMs
      : typeof window !== 'undefined'
        ? 18_000
        : 0;

  let controller: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let didTimeout = false;
  let onExternalAbort: (() => void) | null = null;

  if (effectiveTimeoutMs > 0 || externalSignal) {
    controller = new AbortController();
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort(externalSignal.reason);
      } else {
        onExternalAbort = () => controller?.abort(externalSignal.reason);
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }
    if (effectiveTimeoutMs > 0 && !externalSignal?.aborted) {
      timer = setTimeout(() => {
        didTimeout = true;
        controller?.abort();
      }, effectiveTimeoutMs);
    }
  }

  try {
    return await fetch(url, {
      ...fetchOptions,
      headers,
      signal: controller?.signal || externalSignal,
      credentials: fetchOptions.credentials || 'include',
    });
  } catch (err: any) {
    if (didTimeout) {
      throw new Error('Request timed out while contacting the server. Please try again.');
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
    if (externalSignal && onExternalAbort) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}
