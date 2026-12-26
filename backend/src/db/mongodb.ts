// /src/lib/db/mongodb.ts
// Cached Mongoose connection for Next.js App Router and Vercel serverless

import mongoose from 'mongoose';
import { config } from '../config/index.js';

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
  listenersAttached?: boolean;
}

declare global {
  // eslint-disable-next-line no-var
  var mongooseCache: MongooseCache | undefined;
}

let cached = global.mongooseCache;

if (!cached) {
  cached = global.mongooseCache = { conn: null, promise: null, listenersAttached: false };
}

function attachConnectionLifecycleListeners() {
  if (cached?.listenersAttached) return;
  cached!.listenersAttached = true;

  mongoose.connection.on('disconnected', () => {
    if (cached) {
      cached.conn = null;
      cached.promise = null;
    }
  });

  mongoose.connection.on('error', (err) => {
    console.error('[MongoDB Connection Error]', err?.message || err);
    if (cached) {
      cached.conn = null;
      cached.promise = null;
    }
  });
}

export async function connectToDatabase(): Promise<typeof mongoose> {
  const uri = process.env.MONGODB_URI || config.mongoUri;
  if (!uri) {
    throw new Error('Please define the MONGODB_URI environment variable inside backend/.env');
  }

  attachConnectionLifecycleListeners();

  // Reuse cached connection only while active/connected (readyState === 1)
  if (cached!.conn && mongoose.connection.readyState === 1) {
    return cached!.conn;
  }

  // Clear stale disconnected or disconnecting handles left behind after serverless idle periods
  if (mongoose.connection.readyState === 0 || mongoose.connection.readyState === 3) {
    cached!.conn = null;
    cached!.promise = null;
  }

  if (!cached!.promise) {
    const opts = {
      bufferCommands: false,
      autoIndex: !config.isProduction,
      maxPoolSize: 5,
      serverSelectionTimeoutMS: 8000,
      connectTimeoutMS: 8000,
      socketTimeoutMS: 20000,
      maxIdleTimeMS: 300000,
    };

    cached!.promise = mongoose.connect(uri, opts).then((m) => {
      console.log('[MongoDB] Successfully connected to cluster');
      return m;
    });
  }

  try {
    cached!.conn = await cached!.promise;
  } catch (e) {
    cached!.conn = null;
    cached!.promise = null;
    throw e;
  }

  return cached!.conn;
}
