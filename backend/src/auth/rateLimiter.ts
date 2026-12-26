// Distributed Login Rate Limiting & Brute-Force Protection
// Backed by persistent MongoDB Atlas storage with automatic TTL index expiration,
// synchronized atomic updates, and in-memory fail-secure fallback.

import { LoginAttemptModel } from '../db/models/LoginAttempt.js';
import { connectToDatabase } from '../db/mongodb.js';
import { config } from '../config/index.js';

interface AttemptRecord {
  count: number;
  firstAttempt: number;
  lockedUntil: number;
}

export const MAX_FAILED_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes lockout
export const WINDOW_DURATION_MS = 15 * 60 * 1000; // 15 minutes attempt window
const MAX_MEMORY_ATTEMPTS = 2000;

// In-memory store used as fast-path cache and fail-secure fallback
const attemptStore = new Map<string, AttemptRecord>();

function setBoundedMemoryAttempt(key: string, record: AttemptRecord) {
  if (!attemptStore.has(key) && attemptStore.size >= MAX_MEMORY_ATTEMPTS) {
    const oldestKey = attemptStore.keys().next().value;
    if (oldestKey) attemptStore.delete(oldestKey);
  }
  attemptStore.set(key, record);
}

// Periodic in-memory garbage collection
if (typeof setInterval !== 'undefined') {
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, record] of attemptStore.entries()) {
      if (now > record.lockedUntil && now - record.firstAttempt > WINDOW_DURATION_MS) {
        attemptStore.delete(key);
      }
    }
  }, 10 * 60 * 1000);
  if (timer.unref) timer.unref();
}

export function getClientIp(req: any): string {
  const forwarded = req.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string') {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown-ip';
}

/**
 * Checks if a client/account is currently rate limited or locked out.
 * Queries distributed MongoDB storage first, with in-memory fallback.
 */
export async function checkLoginRateLimit(
  key: string
): Promise<{ isLimited: boolean; remainingLockoutSeconds?: number }> {
  const now = Date.now();

  // 1. Fast in-memory check (fail-secure)
  const memRecord = attemptStore.get(key);
  if (memRecord && now < memRecord.lockedUntil) {
    const remainingSeconds = Math.ceil((memRecord.lockedUntil - now) / 1000);
    return { isLimited: true, remainingLockoutSeconds: remainingSeconds };
  }

  // 2. Distributed MongoDB Atlas check
  try {
    if (!config.useMockDb && (process.env.MONGODB_URI || config.mongoUri)) {
      await connectToDatabase();
      const record = await LoginAttemptModel.findOne({ key }).lean();

      if (record) {
        const lockedUntilMs = record.lockedUntil ? new Date(record.lockedUntil).getTime() : 0;
        if (now < lockedUntilMs) {
          const remainingSeconds = Math.ceil((lockedUntilMs - now) / 1000);
          // Mirror into in-memory store for fail-secure redundancy
          setBoundedMemoryAttempt(key, {
            count: record.count,
            firstAttempt: new Date(record.firstAttempt).getTime(),
            lockedUntil: lockedUntilMs,
          });
          return { isLimited: true, remainingLockoutSeconds: remainingSeconds };
        }

        // Check if window is still active
        const firstAttemptMs = new Date(record.firstAttempt).getTime();
        if (now - firstAttemptMs <= WINDOW_DURATION_MS && record.count >= MAX_FAILED_ATTEMPTS) {
          const remainingSeconds = Math.ceil(LOCKOUT_DURATION_MS / 1000);
          return { isLimited: true, remainingLockoutSeconds: remainingSeconds };
        }
      }
    }
  } catch (err) {
    console.warn('[RATE LIMITER WARNING] Failed to query MongoDB rate limit; using fail-secure fallback:', err);
    // If DB is unreachable, rely on in-memory store (fail-secure: already checked above)
  }

  return { isLimited: false };
}

/**
 * Records a failed authentication attempt with atomic increment and automatic lockout.
 * Backed by atomic MongoDB findOneAndUpdate and MongoDB TTL index cleanup.
 */
export async function recordFailedLogin(
  key: string
): Promise<{ isLocked: boolean; remainingLockoutSeconds?: number }> {
  const now = Date.now();
  const nowDate = new Date(now);

  // 1. Update bounded in-memory fallback
  let memRecord = attemptStore.get(key);
  if (!memRecord || now - memRecord.firstAttempt > WINDOW_DURATION_MS) {
    memRecord = { count: 1, firstAttempt: now, lockedUntil: 0 };
  } else {
    memRecord.count += 1;
    if (memRecord.count >= MAX_FAILED_ATTEMPTS) {
      memRecord.lockedUntil = now + LOCKOUT_DURATION_MS;
    }
  }
  setBoundedMemoryAttempt(key, memRecord);

  // 2. Atomic MongoDB update (race-free $inc within active window, upsert on new/expired window)
  try {
    if (!config.useMockDb && (process.env.MONGODB_URI || config.mongoUri)) {
      await connectToDatabase();
      const windowThreshold = new Date(now - WINDOW_DURATION_MS);

      const incremented = await LoginAttemptModel.findOneAndUpdate(
        { key, firstAttempt: { $gte: windowThreshold } },
        { $inc: { count: 1 } },
        { returnDocument: 'after' }
      );

      if (!incremented) {
        await LoginAttemptModel.findOneAndUpdate(
          { key },
          {
            $set: {
              count: 1,
              firstAttempt: nowDate,
              lockedUntil: null,
              expiresAt: new Date(now + WINDOW_DURATION_MS),
            },
          },
          { upsert: true, returnDocument: 'after' }
        );
        return { isLocked: false };
      }

      const isLocked = incremented.count >= MAX_FAILED_ATTEMPTS;
      if (isLocked) {
        const lockoutUntil = new Date(now + LOCKOUT_DURATION_MS);
        await LoginAttemptModel.updateOne(
          { key },
          {
            $set: {
              lockedUntil: lockoutUntil,
              expiresAt: lockoutUntil,
            },
          }
        );
        const remainingSeconds = Math.ceil(LOCKOUT_DURATION_MS / 1000);
        return { isLocked: true, remainingLockoutSeconds: remainingSeconds };
      }
      return { isLocked: false };
    }
  } catch (err) {
    console.warn('[RATE LIMITER WARNING] Failed to record attempt in MongoDB; using in-memory state:', err);
  }

  // Fallback return
  if (memRecord.count >= MAX_FAILED_ATTEMPTS) {
    const remainingSeconds = Math.ceil(LOCKOUT_DURATION_MS / 1000);
    return { isLocked: true, remainingLockoutSeconds: remainingSeconds };
  }

  return { isLocked: false };
}

/**
 * Serverless-compatible Express rate limiting middleware backed by atomic MongoDB TTL counters
 * with bounded in-memory fail-safe fallback.
 */
export function createRateLimitMiddleware(options: {
  prefix: string;
  maxRequests: number;
  windowMs: number;
  message?: string;
}) {
  const { prefix, maxRequests, windowMs, message } = options;

  return async (req: any, res: any, next: any) => {
    const ip = getClientIp(req);
    const key = `rl:${prefix}:${ip}`;
    const now = Date.now();
    const nowDate = new Date(now);
    const windowThreshold = new Date(now - windowMs);
    const expiresAt = new Date(now + windowMs);

    // 1. Update bounded in-memory counter
    let mem = attemptStore.get(key);
    if (!mem || now - mem.firstAttempt > windowMs) {
      mem = { count: 1, firstAttempt: now, lockedUntil: now + windowMs };
    } else {
      mem.count += 1;
    }
    setBoundedMemoryAttempt(key, mem);

    // 2. Distributed atomic increment in MongoDB if enabled
    let activeCount = mem.count;
    try {
      if (!config.useMockDb && (process.env.MONGODB_URI || config.mongoUri)) {
        await connectToDatabase();
        const incremented = await LoginAttemptModel.findOneAndUpdate(
          { key, firstAttempt: { $gte: windowThreshold } },
          { $inc: { count: 1 } },
          { returnDocument: 'after' }
        );

        if (!incremented) {
          const resetDoc = await LoginAttemptModel.findOneAndUpdate(
            { key },
            {
              $set: {
                count: 1,
                firstAttempt: nowDate,
                lockedUntil: null,
                expiresAt,
              },
            },
            { upsert: true, returnDocument: 'after' }
          );
          activeCount = resetDoc?.count || 1;
        } else {
          activeCount = incremented.count;
        }
      }
    } catch {
      // Fall back safely to bounded in-memory counter
    }

    if (activeCount > maxRequests) {
      const retrySeconds = Math.max(1, Math.ceil(windowMs / 1000));
      res.setHeader('Retry-After', String(retrySeconds));
      return res.status(429).json({
        success: false,
        error: message || 'Too many requests. Please try again in a few minutes.',
      });
    }

    return next();
  };
}

/**
 * Clears rate limiting on successful login for the given key across both
 * distributed MongoDB storage and local in-memory cache.
 */
export async function recordSuccessfulLogin(key: string): Promise<void> {
  attemptStore.delete(key);

  try {
    if (!config.useMockDb && (process.env.MONGODB_URI || config.mongoUri)) {
      await connectToDatabase();
      await LoginAttemptModel.deleteOne({ key });
    }
  } catch (err) {
    console.warn('[RATE LIMITER WARNING] Failed to delete MongoDB rate limit record:', err);
  }
}
