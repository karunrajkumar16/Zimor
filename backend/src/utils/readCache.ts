/**
 * Lightweight process-local TTL cache and in-flight single-flight deduplicator.
 *
 * Under multi-instance serverless environments (Vercel Fluid Compute):
 * - In-flight promise deduplication collapses concurrent identical MongoDB queries
 *   inside the same container without holding stale values across responses.
 * - Low-volatility public catalog/CMS keys (`content:*`, `categories:*`, `reviews:*`)
 *   use short bounded TTLs to shield MongoDB Atlas from burst reads while preserving
 *   strict invalidation via `invalidatePrefix`.
 * - Inventory-sensitive `products:*` / `product:*` keys do NOT persist across requests in
 *   multi-instance serverless (`ttl = 0`) so stock counts never lag across instances, while
 *   still sharing concurrent in-flight lookups safely.
 */
interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const IS_MULTI_INSTANCE_SERVERLESS = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.VERCEL_ENV
);

function getServerlessSafeTtlMs(key: string, requestedTtlMs: number): number {
  if (requestedTtlMs <= 0) return 0;
  if (!IS_MULTI_INSTANCE_SERVERLESS) return requestedTtlMs;
  if (key.startsWith('categories:')) return Math.min(requestedTtlMs, 300_000);
  if (key.startsWith('content:')) return Math.min(requestedTtlMs, 180_000);
  if (key.startsWith('reviews:')) return Math.min(requestedTtlMs, 60_000);
  // Inventory/price sensitive keys (`products:*`, `product:*`): coalesce in-flight only in serverless
  return 0;
}

class ReadCache {
  private store = new Map<string, CacheEntry<unknown>>();
  private inFlight = new Map<string, Promise<unknown>>();
  private readonly defaultTtlMs = 20_000;
  private readonly maxEntries = 500;

  get<T>(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlMs = this.defaultTtlMs): void {
    const effectiveTtlMs = getServerlessSafeTtlMs(key, ttlMs);
    if (effectiveTtlMs <= 0) return;

    if (!this.store.has(key) && this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + effectiveTtlMs,
    });
  }

  async dedupeInFlight<T>(key: string, loader: () => Promise<T>): Promise<T> {
    if (!key) return loader();
    const existing = this.inFlight.get(key);
    if (existing) {
      return existing as Promise<T>;
    }

    const promise = loader().finally(() => {
      // Only clear if still pointing to this exact promise (not already invalidated)
      if (this.inFlight.get(key) === promise) {
        this.inFlight.delete(key);
      }
    });
    this.inFlight.set(key, promise);
    return promise;
  }

  invalidatePrefix(prefix: string): void {
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
      }
    }
    for (const key of this.inFlight.keys()) {
      if (key.startsWith(prefix)) {
        this.inFlight.delete(key);
      }
    }
  }

  clear(): void {
    this.store.clear();
    this.inFlight.clear();
  }
}

export const readCache = new ReadCache();
