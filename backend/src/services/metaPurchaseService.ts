import crypto from 'crypto';
import { config } from '../config/index.js';
import { OrderModel } from '../db/models/Order.js';
import {
  sendMetaConversionEvent,
  type MetaCapiResult,
  type MetaCustomerInput,
  type SendMetaEventOptions,
} from './metaConversionsService.js';

export const DEFAULT_META_CLAIM_LEASE_MS = 15_000;

export interface MetaPurchaseAuditEntry {
  timestamp: string;
  actor: string;
  action: 'META_CAPI_PURCHASE_SENT' | 'META_CAPI_PURCHASE_SKIPPED' | 'META_CAPI_PURCHASE_FAILED';
  message: string;
  metadata: {
    eventId: string;
    outcome: 'sent' | 'skipped' | 'failed';
    reason?: string;
    eventsReceived?: number;
    fbtraceId?: string;
    testEventCodeIncluded: boolean;
  };
}

export interface MetaPurchaseClaimStore {
  claimPurchaseLock: (params: {
    orderId: string;
    eventId: string;
    claimToken: string;
    now: Date;
    staleBefore: Date;
  }) => Promise<boolean>;
  markPurchaseDelivered: (params: {
    orderId: string;
    eventId: string;
    claimToken: string;
    sentAt: Date;
    auditEntry: MetaPurchaseAuditEntry;
  }) => Promise<void>;
  releasePurchaseClaim: (params: {
    orderId: string;
    claimToken: string;
    auditEntry: MetaPurchaseAuditEntry;
  }) => Promise<void>;
  recordSkippedAudit?: (params: {
    orderId: string;
    auditEntry: MetaPurchaseAuditEntry;
  }) => Promise<void>;
}

const defaultMongoPurchaseStore: MetaPurchaseClaimStore = {
  async claimPurchaseLock({ orderId, eventId, claimToken, now, staleBefore }) {
    const claimed = await OrderModel.findOneAndUpdate(
      {
        _id: orderId,
        paymentStatus: 'Paid',
        status: { $nin: ['Cancelled', 'Failed'] },
        metaTrackingConsentGranted: { $ne: false },
        metaPurchaseSentAt: null,
        $or: [
          { metaPurchaseClaimedAt: null },
          { metaPurchaseClaimedAt: { $lt: staleBefore } },
        ],
      },
      {
        $set: {
          metaPurchaseEventId: eventId,
          metaPurchaseClaimedAt: now,
          metaPurchaseClaimToken: claimToken,
        },
      },
      { returnDocument: 'after' }
    );
    return Boolean(claimed);
  },

  async markPurchaseDelivered({ orderId, eventId, claimToken, sentAt, auditEntry }) {
    await OrderModel.updateOne(
      {
        _id: orderId,
        metaPurchaseSentAt: null,
        metaPurchaseClaimToken: claimToken,
      },
      {
        $set: {
          metaPurchaseEventId: eventId,
          metaPurchaseSentAt: sentAt,
        },
        $unset: {
          metaPurchaseClaimedAt: 1,
          metaPurchaseClaimToken: 1,
        },
        $push: {
          auditLogs: auditEntry,
        },
      }
    );
  },

  async releasePurchaseClaim({ orderId, claimToken, auditEntry }) {
    await OrderModel.updateOne(
      {
        _id: orderId,
        metaPurchaseSentAt: null,
        metaPurchaseClaimToken: claimToken,
      },
      {
        $unset: {
          metaPurchaseClaimedAt: 1,
          metaPurchaseClaimToken: 1,
        },
        $push: {
          auditLogs: auditEntry,
        },
      }
    );
  },

  async recordSkippedAudit({ orderId, auditEntry }) {
    await OrderModel.updateOne(
      { _id: orderId },
      { $push: { auditLogs: auditEntry } }
    );
  },
};

export interface VerifiedPurchaseOrderInput {
  _id?: any;
  id?: string;
  orderNumber: string;
  status?: string;
  paymentStatus?: string;
  amountPaid?: number;
  total: number;
  customerEmail?: string;
  customerId?: string;
  metaPurchaseSentAt?: Date | string | null;
  metaTrackingConsentGranted?: boolean;
  shippingAddress?: {
    fullName?: string;
    phone?: string;
    city?: string;
    state?: string;
    pincode?: string;
  };
  items?: Array<{
    productId: string;
    name: string;
    price: number;
    quantity: number;
  }>;
}

export interface DispatchPurchaseOptions {
  order: VerifiedPurchaseOrderInput;
  actor: string;
  consentDenied?: boolean;
  fbp?: string;
  fbc?: string;
  clientIpAddress?: string;
  clientUserAgent?: string;
  testEventCode?: string;
  claimLeaseMs?: number;
  store?: MetaPurchaseClaimStore;
  sendEvent?: (opts: SendMetaEventOptions) => Promise<MetaCapiResult>;
}

export interface DispatchPurchaseOutcome {
  sent: boolean;
  skipped: boolean;
  reason?: string;
  eventId: string;
  eventsReceived?: number;
  fbtraceId?: string;
  testEventCodeIncluded: boolean;
  error?: string;
  auditEntry?: MetaPurchaseAuditEntry;
}

function resolveHasTestEventCode(explicitCode?: string): boolean {
  return Boolean(
    (
      explicitCode ??
      process.env.META_TEST_EVENT_CODE ??
      config.meta.testEventCode ??
      ''
    ).trim()
  );
}

/**
 * Coordinates atomic, retry-safe Meta CAPI `Purchase` dispatch for a verified paid order.
 * - Records `metaPurchaseSentAt` ONLY when `sendMetaConversionEvent()` returns `result.sent === true`.
 * - Uses an atomic lease (`metaPurchaseClaimedAt` + `metaPurchaseClaimToken`) so concurrent
 *   payment verification and webhook requests cannot emit duplicate Purchase events.
 * - Releases the lease when skipped/failed so transient issues stay safely retryable.
 * - Logs structured telemetry & records non-PII audit entries on the order.
 */
export async function dispatchVerifiedOrderMetaPurchase(
  options: DispatchPurchaseOptions
): Promise<DispatchPurchaseOutcome> {
  const {
    order,
    actor,
    consentDenied = false,
    claimLeaseMs = DEFAULT_META_CLAIM_LEASE_MS,
    store = defaultMongoPurchaseStore,
    sendEvent = sendMetaConversionEvent,
  } = options;

  const orderId = String(order._id || order.id || '');
  const eventId = `purchase_${order.orderNumber}`;
  const testEventCodeIncluded = resolveHasTestEventCode(options.testEventCode);
  const now = new Date();

  const buildAudit = (
    outcome: 'sent' | 'skipped' | 'failed',
    details: { reason?: string; eventsReceived?: number; fbtraceId?: string; error?: string }
  ): MetaPurchaseAuditEntry => {
    const action =
      outcome === 'sent'
        ? 'META_CAPI_PURCHASE_SENT'
        : outcome === 'skipped'
          ? 'META_CAPI_PURCHASE_SKIPPED'
          : 'META_CAPI_PURCHASE_FAILED';

    const message =
      outcome === 'sent'
        ? `Meta CAPI Purchase (${eventId}) delivered (eventsReceived: ${details.eventsReceived ?? 1}, testEventCode: ${testEventCodeIncluded}${details.fbtraceId ? `, fbtrace_id: ${details.fbtraceId}` : ''}).`
        : outcome === 'skipped'
          ? `Meta CAPI Purchase (${eventId}) skipped (reason: ${details.reason || 'skipped'}, testEventCode: ${testEventCodeIncluded}).`
          : `Meta CAPI Purchase (${eventId}) delivery failed (reason: ${details.reason || 'failed'}, testEventCode: ${testEventCodeIncluded}${details.fbtraceId ? `, fbtrace_id: ${details.fbtraceId}` : ''}).`;

    return {
      timestamp: new Date().toISOString(),
      actor,
      action,
      message,
      metadata: {
        eventId,
        outcome,
        ...(details.reason ? { reason: details.reason } : {}),
        ...(typeof details.eventsReceived === 'number'
          ? { eventsReceived: details.eventsReceived }
          : {}),
        ...(details.fbtraceId ? { fbtraceId: details.fbtraceId } : {}),
        testEventCodeIncluded,
      },
    };
  };

  if (!orderId || !order.orderNumber) {
    return {
      sent: false,
      skipped: true,
      reason: 'invalid_order',
      eventId,
      testEventCodeIncluded,
    };
  }

  if (order.paymentStatus !== 'Paid' || order.status === 'Cancelled' || order.status === 'Failed') {
    const auditEntry = buildAudit('skipped', { reason: 'order_not_paid' });
    console.warn(
      '[Meta CAPI Purchase]',
      JSON.stringify({
        outcome: 'skipped',
        orderNumber: order.orderNumber,
        eventId,
        reason: 'order_not_paid',
        testEventCodeIncluded,
      })
    );
    return {
      sent: false,
      skipped: true,
      reason: 'order_not_paid',
      eventId,
      testEventCodeIncluded,
      auditEntry,
    };
  }

  if (consentDenied || order.metaTrackingConsentGranted === false) {
    const auditEntry = buildAudit('skipped', { reason: 'consent_denied' });
    console.warn(
      '[Meta CAPI Purchase]',
      JSON.stringify({
        outcome: 'skipped',
        orderNumber: order.orderNumber,
        eventId,
        reason: 'consent_denied',
        testEventCodeIncluded,
      })
    );
    await store.recordSkippedAudit?.({ orderId, auditEntry }).catch(() => {});
    return {
      sent: false,
      skipped: true,
      reason: 'consent_denied',
      eventId,
      testEventCodeIncluded,
      auditEntry,
    };
  }

  const claimToken = crypto.randomUUID();
  const staleBefore = new Date(now.getTime() - claimLeaseMs);

  const claimed = await store.claimPurchaseLock({
    orderId,
    eventId,
    claimToken,
    now,
    staleBefore,
  });

  if (!claimed) {
    const reason = order.metaPurchaseSentAt ? 'already_sent' : 'claim_conflict_or_already_sent';
    console.info(
      '[Meta CAPI Purchase]',
      JSON.stringify({
        outcome: 'skipped',
        orderNumber: order.orderNumber,
        eventId,
        reason,
        testEventCodeIncluded,
      })
    );
    return {
      sent: false,
      skipped: true,
      reason,
      eventId,
      testEventCodeIncluded,
    };
  }

  const orderItems = Array.isArray(order.items) ? order.items : [];
  const totalQty = orderItems.reduce((sum, it) => sum + Number(it.quantity || 1), 0);
  const customer: MetaCustomerInput = {
    email: order.customerEmail,
    phone: order.shippingAddress?.phone,
    fullName: order.shippingAddress?.fullName,
    city: order.shippingAddress?.city,
    state: order.shippingAddress?.state,
    pincode: order.shippingAddress?.pincode,
    externalId: order.customerId,
  };

  let result: MetaCapiResult;
  try {
    result = await sendEvent({
      eventName: 'Purchase',
      eventId,
      eventSourceUrl: `${config.clientUrl}/checkout/success?orderId=${encodeURIComponent(order.orderNumber)}`,
      customer,
      customData: {
        currency: 'INR',
        value: Number(order.amountPaid || order.total || 0),
        order_id: order.orderNumber,
        content_type: 'product',
        content_ids: orderItems.map((it) => it.productId),
        content_name: orderItems.map((it) => it.name).join(', '),
        contents: orderItems.map((it) => ({
          id: it.productId,
          quantity: Number(it.quantity || 1),
          item_price: Number(it.price || 0),
        })),
        num_items: totalQty,
      },
      fbp: options.fbp,
      fbc: options.fbc,
      clientIpAddress: options.clientIpAddress,
      clientUserAgent: options.clientUserAgent,
      testEventCode: options.testEventCode,
    });
  } catch (err: any) {
    result = {
      sent: false,
      reason: 'unexpected_error',
      eventId,
      eventName: 'Purchase',
      testEventCodeIncluded,
      error: err?.message || 'Unexpected CAPI dispatch error',
    };
  }

  const effectiveTestIncluded = Boolean(result.testEventCodeIncluded ?? testEventCodeIncluded);

  if (result.sent) {
    const auditEntry = buildAudit('sent', {
      eventsReceived: result.eventsReceived ?? 1,
      fbtraceId: result.fbtraceId,
    });
    await store.markPurchaseDelivered({
      orderId,
      eventId,
      claimToken,
      sentAt: new Date(),
      auditEntry,
    });
    return {
      sent: true,
      skipped: false,
      eventId,
      eventsReceived: result.eventsReceived ?? 1,
      fbtraceId: result.fbtraceId,
      testEventCodeIncluded: effectiveTestIncluded,
      auditEntry,
    };
  }

  const outcome = result.skipped ? 'skipped' : 'failed';
  const reason = result.reason || (outcome === 'skipped' ? 'skipped' : 'delivery_failed');
  const auditEntry = buildAudit(outcome, {
    reason,
    fbtraceId: result.fbtraceId,
    error: result.error,
  });

  await store.releasePurchaseClaim({
    orderId,
    claimToken,
    auditEntry,
  });

  return {
    sent: false,
    skipped: Boolean(result.skipped),
    reason,
    eventId,
    fbtraceId: result.fbtraceId,
    testEventCodeIncluded: effectiveTestIncluded,
    error: result.error,
    auditEntry,
  };
}
