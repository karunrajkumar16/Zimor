import { EventEmitter } from 'events';
import mongoose from 'mongoose';
import { Request, Response } from 'express';
import { NotificationModel, NotificationType, NotificationDocument } from '../db/models/Notification.js';
import { connectToDatabase } from '../db/mongodb.js';

class NotificationEmitter extends EventEmitter {}
export const notificationEmitter = new NotificationEmitter();
// Increase limit for concurrent admin connections
notificationEmitter.setMaxListeners(50);

export interface CreateNotificationParams {
  type: NotificationType;
  title: string;
  message: string;
  entityId?: string;
  entityType?: 'order' | 'product' | 'payment' | 'shipping' | 'refund' | 'review';
  metadata?: Record<string, any>;
  dedupKey?: string;
  isDemo?: boolean;
}

/**
 * Creates and persists a genuine business notification, with strict deduplication
 * and real-time push to all connected admin SSE clients.
 */
export async function createNotification(
  params: CreateNotificationParams
): Promise<NotificationDocument | null> {
  try {
    await connectToDatabase();

    // 1. Event Deduplication Check
    if (params.dedupKey) {
      const existing = await NotificationModel.findOne({ dedupKey: params.dedupKey });
      if (existing) {
        // Notification for this exact business event has already been recorded
        return existing;
      }
    }

    // 2. Persist in database
    const notification = await NotificationModel.create({
      type: params.type,
      title: params.title,
      message: params.message,
      entityId: params.entityId,
      entityType: params.entityType || 'order',
      metadata: params.metadata || {},
      dedupKey: params.dedupKey,
      isDemo: Boolean(params.isDemo),
      read: false,
    });

    // 3. Broadcast to all active admin SSE connections
    if (notificationEmitter.listenerCount('notification') > 0) {
      const broadcastPayload = {
        _id: notification._id.toString(),
        id: notification._id.toString(),
        type: notification.type,
        title: notification.title,
        subtitle: notification.message,
        message: notification.message,
        entityId: notification.entityId,
        entityType: notification.entityType,
        read: notification.read,
        readAt: notification.readAt,
        isDemo: notification.isDemo,
        createdAt: notification.createdAt,
      };
      notificationEmitter.emit('notification', broadcastPayload);
    }

    // Update unread count only if SSE listeners are actively subscribed
    if (notificationEmitter.listenerCount('unread_count') > 0) {
      const unreadCount = await NotificationModel.countDocuments({ read: false });
      notificationEmitter.emit('unread_count', { unreadCount, count: unreadCount });
    }

    return notification;
  } catch (err: any) {
    // If Mongo unique constraint collision on dedupKey (concurrency / retry burst)
    if (err?.code === 11000) {
      if (params.dedupKey) {
        return NotificationModel.findOne({ dedupKey: params.dedupKey });
      }
      return null;
    }
    console.error('[NotificationService Error]', err.message);
    return null;
  }
}

/**
 * Get paginated notifications and total unread count
 */
export async function getNotifications(params?: {
  limit?: number;
  page?: number;
  unreadOnly?: boolean;
  since?: string | Date;
}) {
  await connectToDatabase();

  const limit = Math.min(params?.limit || 20, 50);
  const page = Math.max(params?.page || 1, 1);
  const filter: any = {};

  if (params?.unreadOnly) {
    filter.read = false;
  }

  if (params?.since) {
    const sinceDate = new Date(params.since);
    if (!isNaN(sinceDate.getTime())) {
      filter.createdAt = { $gt: sinceDate };
    }
  }

  const [notifications, unreadCount, total] = await Promise.all([
    NotificationModel.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    NotificationModel.countDocuments({ read: false }),
    NotificationModel.countDocuments(filter),
  ]);

  return {
    notifications: notifications.map((n) => ({
      _id: (n._id as any).toString(),
      id: (n._id as any).toString(),
      type: n.type,
      title: n.title,
      subtitle: n.message,
      message: n.message,
      entityId: n.entityId,
      entityType: n.entityType,
      read: n.read,
      readAt: n.readAt,
      isDemo: n.isDemo,
      createdAt: n.createdAt,
    })),
    unreadCount,
    total,
    page,
    totalPages: Math.ceil(total / limit) || 1,
  };
}

/**
 * Get total unread notifications count
 */
export async function getUnreadNotificationCount() {
  await connectToDatabase();
  return NotificationModel.countDocuments({ read: false });
}

/**
 * Mark a single notification as read
 */
export async function markNotificationAsRead(id: string) {
  await connectToDatabase();

  const updated = mongoose.isValidObjectId(id)
    ? await NotificationModel.findByIdAndUpdate(
        id,
        { read: true, readAt: new Date() },
        { returnDocument: 'after' }
      )
    : null;

  const unreadCount = await NotificationModel.countDocuments({ read: false });
  if (notificationEmitter.listenerCount('unread_count') > 0) {
    notificationEmitter.emit('unread_count', { unreadCount });
  }

  return { success: Boolean(updated), unreadCount };
}

/**
 * Mark all notifications as read
 */
export async function markAllNotificationsAsRead() {
  await connectToDatabase();

  await NotificationModel.updateMany(
    { read: false },
    { read: true, readAt: new Date() }
  );

  notificationEmitter.emit('unread_count', { unreadCount: 0 });

  return { success: true, unreadCount: 0 };
}

/**
 * Real-time Server-Sent Events (SSE) stream handler for administrators.
 * In serverless environments (Vercel/Lambda), closes connection gracefully to prevent hanging functions.
 * In local development, automatically pushes live events and unread counts with keep-alive pings.
 */
export async function handleNotificationStream(req: Request, res: Response) {
  const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.VERCEL_ENV);

  if (isServerless) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'close');
    res.write(
      `event: fallback\ndata: ${JSON.stringify({
        mode: 'polling',
        message: 'SSE stream migrated to visibility-aware polling for serverless compatibility',
      })}\n\n`
    );
    res.end();
    return;
  }

  try {
    await connectToDatabase();
    if (res.writableEnded || res.destroyed) return;

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const safeWrite = (chunk: string) => {
      if (!res.writableEnded && !res.destroyed) {
        res.write(chunk);
      }
    };

    const initialUnread = await NotificationModel.countDocuments({ read: false });
    safeWrite(
      `event: init\ndata: ${JSON.stringify({
        status: 'connected',
        unreadCount: initialUnread,
        timestamp: new Date().toISOString(),
      })}\n\n`
    );

    const onNotification = (data: any) => {
      safeWrite(`event: notification\ndata: ${JSON.stringify(data)}\n\n`);
    };

    const onUnreadCount = (data: any) => {
      safeWrite(`event: unread_count\ndata: ${JSON.stringify(data)}\n\n`);
      safeWrite(`event: count\ndata: ${JSON.stringify(data)}\n\n`);
    };

    notificationEmitter.on('notification', onNotification);
    notificationEmitter.on('unread_count', onUnreadCount);

    const heartbeatTimer = setInterval(() => {
      safeWrite(': ping\n\n');
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeatTimer);
      notificationEmitter.off('notification', onNotification);
      notificationEmitter.off('unread_count', onUnreadCount);
    });
  } catch (err: any) {
    console.error('[SSE NotificationStream Error]', err?.message || err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Notification stream unavailable' });
    } else if (!res.writableEnded && !res.destroyed) {
      res.end();
    }
  }
}
