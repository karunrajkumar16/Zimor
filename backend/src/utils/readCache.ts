/**
 * Lightweight process-local TTL cache for single-instance runtimes.
 * Automatically bypassed in multi-instance serverless environments (e.g. Vercel)
 * so concurrent instances never serve inconsistent product/inventory/pricing state.
 */
interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const IS_MULTI_INSTANCE_SERVERLESS = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.VERCEL_ENV
);

class ReadCache {
  private store = new Map<string, CacheEntry<unknown>>();
  private readonly defaultTtlMs = 15_000;
  private readonly maxEntries = 500;

  get<T>(key: string): T | undefined {
    if (IS_MULTI_INSTANCE_SERVERLESS) return undefined;
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlMs = this.defaultTtlMs): void {
    if (IS_MULTI_INSTANCE_SERVERLESS) return;
    if (!this.store.has(key) && this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
    });
  }

  invalidatePrefix(prefix: string): void {
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
      }
    }
  }

  clear(): void {
    this.store.clear();
  }
}

export const readCache = new ReadCache();
