import type { Request, Response } from 'express';
import {
  CUSTOMER_COOKIE_NAME,
  verifyCustomerSessionToken,
} from '../auth/index.js';
import { config } from '../config/index.js';
import {
  extractClientIpFromRequest,
  isTrackingConsentDenied,
  sendMetaConversionEvent,
  type MetaCustomerInput,
  type MetaStandardEventName,
} from '../services/metaConversionsService.js';

const RELAYABLE_CLIENT_EVENTS = new Set<MetaStandardEventName>([
  'PageView',
  'ViewContent',
  'Search',
  'AddToWishlist',
  'AddToCart',
  'InitiateCheckout',
  'AddPaymentInfo',
]);

function resolveOptionalCustomerSession(req: Request): {
  id?: string;
  email?: string;
  name?: string;
} | null {
  try {
    let customerToken = req.cookies?.[CUSTOMER_COOKIE_NAME];
    if (!customerToken && req.headers.authorization?.startsWith('Bearer ')) {
      customerToken = req.headers.authorization.split(' ')[1];
    }
    if (!customerToken && typeof req.headers['x-customer-token'] === 'string') {
      customerToken = req.headers['x-customer-token'];
    }
    if (!customerToken) return null;
    const session = verifyCustomerSessionToken(customerToken);
    if (!session) return null;
    return {
      id: session.id,
      email: session.email,
      name: session.name,
    };
  } catch {
    return null;
  }
}

/**
 * POST /api/meta/events
 * Relays browser-paired non-Purchase Meta events to Meta Conversions API (server-side)
 * with matching event_id for deduplication and SHA-256 hashed actual customer identifiers.
 * Note: `Purchase` events are strictly triggered server-side only after Razorpay payment verification.
 */
export async function trackMetaClientEvent(req: Request, res: Response) {
  try {
    const body = req.body || {};
    const eventName = String(body.eventName || '').trim() as MetaStandardEventName;

    if (!RELAYABLE_CLIENT_EVENTS.has(eventName)) {
      return res.status(400).json({
        success: false,
        error:
          eventName === 'Purchase'
            ? 'Purchase events are exclusively dispatched server-side after Razorpay payment verification.'
            : 'Unsupported Meta event name.',
      });
    }

    if (isTrackingConsentDenied(req, body.trackingConsent)) {
      return res.status(200).json({
        success: true,
        sent: false,
        skipped: true,
        reason: 'consent_denied',
      });
    }

    const eventId = String(body.eventId || '').trim();
    if (!eventId || eventId.length > 128) {
      return res.status(400).json({
        success: false,
        error: 'A valid eventId is required for Meta event deduplication.',
      });
    }

    const authCustomer = resolveOptionalCustomerSession(req);
    const bodyCustomer =
      body.customer && typeof body.customer === 'object'
        ? (body.customer as MetaCustomerInput)
        : undefined;

    const mergedCustomer: MetaCustomerInput | undefined =
      authCustomer || bodyCustomer
        ? {
            email: bodyCustomer?.email || authCustomer?.email,
            phone: bodyCustomer?.phone,
            firstName: bodyCustomer?.firstName,
            lastName: bodyCustomer?.lastName,
            fullName: bodyCustomer?.fullName || authCustomer?.name,
            city: bodyCustomer?.city,
            state: bodyCustomer?.state,
            pincode: bodyCustomer?.pincode,
            country: bodyCustomer?.country,
            externalId: bodyCustomer?.externalId || authCustomer?.id,
          }
        : undefined;

    const fbp =
      (typeof req.cookies?._fbp === 'string' && req.cookies._fbp) ||
      (typeof body.fbp === 'string' && body.fbp) ||
      undefined;
    const fbc =
      (typeof req.cookies?._fbc === 'string' && req.cookies._fbc) ||
      (typeof body.fbc === 'string' && body.fbc) ||
      undefined;

    const eventSourceUrl =
      typeof body.eventSourceUrl === 'string' && /^https?:\/\//i.test(body.eventSourceUrl)
        ? body.eventSourceUrl.slice(0, 1000)
        : config.clientUrl;

    const testEventCode =
      !config.isProduction && typeof body.testEventCode === 'string'
        ? body.testEventCode.trim()
        : undefined;

    const result = await sendMetaConversionEvent({
      eventName,
      eventId,
      eventSourceUrl,
      customer: mergedCustomer,
      customData: body.customData,
      fbp,
      fbc,
      clientIpAddress: extractClientIpFromRequest(req),
      clientUserAgent:
        typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined,
      testEventCode,
    });

    return res.status(200).json({
      success: true,
      sent: result.sent,
      skipped: result.skipped || false,
      deduplicated: result.deduplicated || false,
      eventId: result.eventId,
      eventName: result.eventName,
      ...(typeof result.eventsReceived === 'number' ? { eventsReceived: result.eventsReceived } : {}),
      ...(result.reason ? { reason: result.reason } : {}),
    });
  } catch (err: any) {
    console.error('[Meta Controller Error]', err?.message || 'Unexpected error');
    return res.status(200).json({
      success: false,
      sent: false,
      error: 'Unable to process Meta tracking event',
    });
  }
}
