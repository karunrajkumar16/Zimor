import crypto from 'crypto';
import type { Request } from 'express';
import { config } from '../config/index.js';

export type MetaStandardEventName =
  | 'PageView'
  | 'ViewContent'
  | 'Search'
  | 'AddToWishlist'
  | 'AddToCart'
  | 'InitiateCheckout'
  | 'AddPaymentInfo'
  | 'Purchase';

export interface MetaCustomerInput {
  email?: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
  fullName?: string;
  city?: string;
  state?: string;
  pincode?: string;
  country?: string;
  externalId?: string;
}

export interface MetaContentItem {
  id: string;
  quantity?: number;
  item_price?: number;
}

export interface MetaCustomDataInput {
  currency?: string;
  value?: number;
  content_ids?: string[];
  content_name?: string;
  content_type?: string;
  content_category?: string;
  contents?: MetaContentItem[];
  num_items?: number;
  order_id?: string;
  search_string?: string;
}

export interface SendMetaEventOptions {
  eventName: MetaStandardEventName;
  eventId: string;
  eventSourceUrl?: string;
  customer?: MetaCustomerInput;
  customData?: MetaCustomDataInput;
  fbp?: string;
  fbc?: string;
  clientIpAddress?: string;
  clientUserAgent?: string;
  testEventCode?: string;
  eventTime?: number;
}

export interface MetaCapiResult {
  sent: boolean;
  skipped?: boolean;
  deduplicated?: boolean;
  reason?: string;
  eventId: string;
  eventName: MetaStandardEventName;
  eventsReceived?: number;
  fbtraceId?: string;
  testEventCodeIncluded?: boolean;
  error?: string;
}

function logMetaCapiOutcome(params: {
  outcome: 'sent' | 'skipped' | 'failed';
  eventName: MetaStandardEventName;
  eventId: string;
  testEventCodeIncluded: boolean;
  reason?: string;
  eventsReceived?: number;
  fbtraceId?: string;
  httpStatus?: number;
  subcode?: number | string;
  error?: string;
}) {
  const payload = {
    outcome: params.outcome,
    eventName: params.eventName,
    eventId: params.eventId,
    testEventCodeIncluded: params.testEventCodeIncluded,
    ...(params.reason ? { reason: params.reason } : {}),
    ...(typeof params.eventsReceived === 'number' ? { eventsReceived: params.eventsReceived } : {}),
    ...(params.fbtraceId ? { fbtraceId: params.fbtraceId } : {}),
    ...(typeof params.httpStatus === 'number' ? { httpStatus: params.httpStatus } : {}),
    ...(params.subcode !== undefined ? { subcode: params.subcode } : {}),
    ...(params.error ? { error: params.error } : {}),
  };

  if (params.outcome === 'sent') {
    console.info('[Meta CAPI]', JSON.stringify(payload));
  } else if (params.outcome === 'skipped') {
    console.warn('[Meta CAPI]', JSON.stringify(payload));
  } else {
    console.error('[Meta CAPI]', JSON.stringify(payload));
  }
}

// Short-lived in-memory dedup cache to avoid duplicate CAPI relays on client retries
const RECENT_EVENT_TTL_MS = 15 * 60 * 1000;
const recentCapiEvents = new Map<string, number>();

function pruneRecentEvents(now: number) {
  if (recentCapiEvents.size < 500) return;
  for (const [key, exp] of recentCapiEvents.entries()) {
    if (exp <= now) recentCapiEvents.delete(key);
  }
}

export function sha256Hash(normalizedValue: string): string {
  return crypto.createHash('sha256').update(normalizedValue, 'utf8').digest('hex');
}

function normalizeEmail(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || !trimmed.includes('@')) return null;
  return trimmed;
}

function normalizePhoneForMeta(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  let digits = raw.replace(/\D/g, '');
  if (!digits || digits.length < 7) return null;
  // Standardize 10-digit Indian mobile numbers (with or without leading 0) to E.164 digits without '+'
  if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
    digits = `91${digits}`;
  }
  return digits;
}

function normalizeNameToken(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  return cleaned || null;
}

function splitFullName(fullName?: string): { first?: string; last?: string } {
  if (!fullName || typeof fullName !== 'string') return {};
  const tokens = fullName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  if (tokens.length === 0) return {};
  return {
    first: tokens[0],
    last: tokens.length > 1 ? tokens.slice(1).join('') : undefined,
  };
}

function normalizeGeoToken(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  return cleaned || null;
}

function normalizeCountryCode(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase().replace(/[^a-z]/g, '');
  if (cleaned === 'india') return 'in';
  return cleaned.length === 2 ? cleaned : null;
}

export function extractClientIpFromRequest(req?: Request): string | undefined {
  if (!req) return undefined;
  const forwarded = req.headers['x-forwarded-for'];
  const firstForwarded = Array.isArray(forwarded)
    ? forwarded[0]
    : typeof forwarded === 'string'
      ? forwarded.split(',')[0]
      : undefined;
  const realIp =
    typeof req.headers['x-real-ip'] === 'string' ? req.headers['x-real-ip'] : undefined;
  const candidate = (firstForwarded || realIp || req.ip || req.socket?.remoteAddress || '').trim();
  if (!candidate) return undefined;
  // Strip IPv4-mapped IPv6 prefix ::ffff:
  const cleaned = candidate.replace(/^::ffff:/i, '');
  // Ignore private loopback addresses since Meta prefers real public IPs when available
  if (cleaned === '127.0.0.1' || cleaned === '::1') return undefined;
  return cleaned;
}

export function isTrackingConsentDenied(req?: Request, explicitConsent?: unknown): boolean {
  if (explicitConsent === false || explicitConsent === 'denied') return true;
  if (!req) return false;
  if (req.headers['x-tracking-consent'] === 'denied') return true;
  if (req.headers['sec-gpc'] === '1') return true;
  if (req.cookies?.zimor_tracking_consent === 'denied') return true;
  return false;
}

export function buildMetaUserData(input: {
  customer?: MetaCustomerInput;
  fbp?: string;
  fbc?: string;
  clientIpAddress?: string;
  clientUserAgent?: string;
}): Record<string, unknown> {
  const userData: Record<string, unknown> = {};
  const customer = input.customer;

  if (customer) {
    const email = normalizeEmail(customer.email);
    if (email) userData.em = [sha256Hash(email)];

    const phone = normalizePhoneForMeta(customer.phone);
    if (phone) userData.ph = [sha256Hash(phone)];

    const parsedName = splitFullName(customer.fullName);
    const fn = normalizeNameToken(customer.firstName) || parsedName.first || null;
    const ln = normalizeNameToken(customer.lastName) || parsedName.last || null;
    if (fn) userData.fn = [sha256Hash(fn)];
    if (ln) userData.ln = [sha256Hash(ln)];

    const city = normalizeGeoToken(customer.city);
    if (city) userData.ct = [sha256Hash(city)];

    const state = normalizeGeoToken(customer.state);
    if (state) userData.st = [sha256Hash(state)];

    const zip = normalizeGeoToken(customer.pincode);
    if (zip) userData.zp = [sha256Hash(zip)];

    const explicitCountry = normalizeCountryCode(customer.country);
    // Only set 'in' when customer actually supplied an Indian address/pincode or 91 phone
    const derivedCountry =
      explicitCountry ||
      (zip || state || city || (phone && phone.startsWith('91')) ? 'in' : null);
    if (derivedCountry) userData.country = [sha256Hash(derivedCountry)];

    if (customer.externalId && typeof customer.externalId === 'string' && customer.externalId.trim()) {
      userData.external_id = [sha256Hash(customer.externalId.trim())];
    }
  }

  if (input.clientIpAddress) {
    userData.client_ip_address = input.clientIpAddress;
  }
  if (input.clientUserAgent) {
    userData.client_user_agent = input.clientUserAgent;
  }
  if (input.fbp && typeof input.fbp === 'string' && input.fbp.length <= 255) {
    userData.fbp = input.fbp;
  }
  if (input.fbc && typeof input.fbc === 'string' && input.fbc.length <= 255) {
    userData.fbc = input.fbc;
  }

  return userData;
}

function sanitizeCustomData(customData?: MetaCustomDataInput): Record<string, unknown> | undefined {
  if (!customData) return undefined;
  const clean: Record<string, unknown> = {};

  if (customData.currency) {
    clean.currency = String(customData.currency).trim().toUpperCase() || 'INR';
  }
  if (typeof customData.value === 'number' && Number.isFinite(customData.value) && customData.value >= 0) {
    clean.value = Number(customData.value.toFixed(2));
  }
  if (Array.isArray(customData.content_ids) && customData.content_ids.length > 0) {
    clean.content_ids = customData.content_ids.map((id) => String(id)).slice(0, 50);
  }
  if (customData.content_name) {
    clean.content_name = String(customData.content_name).slice(0, 500);
  }
  if (customData.content_type) {
    clean.content_type = String(customData.content_type);
  }
  if (customData.content_category) {
    clean.content_category = String(customData.content_category).slice(0, 200);
  }
  if (Array.isArray(customData.contents) && customData.contents.length > 0) {
    clean.contents = customData.contents.slice(0, 50).map((item) => ({
      id: String(item.id),
      quantity: Math.max(1, Math.floor(Number(item.quantity || 1))),
      ...(typeof item.item_price === 'number' && Number.isFinite(item.item_price)
        ? { item_price: Number(item.item_price.toFixed(2)) }
        : {}),
    }));
  }
  if (typeof customData.num_items === 'number' && Number.isFinite(customData.num_items) && customData.num_items > 0) {
    clean.num_items = Math.floor(customData.num_items);
  }
  if (customData.order_id) {
    clean.order_id = String(customData.order_id).slice(0, 128);
  }
  if (customData.search_string) {
    clean.search_string = String(customData.search_string).slice(0, 200);
  }

  return Object.keys(clean).length > 0 ? clean : undefined;
}

export async function sendMetaConversionEvent(options: SendMetaEventOptions): Promise<MetaCapiResult> {
  const pixelId = (process.env.META_PIXEL_ID ?? config.meta.pixelId ?? '1565867585601395').trim();
  const accessToken = (process.env.META_CONVERSIONS_ACCESS_TOKEN ?? config.meta.accessToken ?? '').trim();
  const graphVersion = (process.env.META_GRAPH_API_VERSION ?? config.meta.graphVersion ?? 'v21.0').trim();
  const effectiveTestEventCode = (
    options.testEventCode ??
    process.env.META_TEST_EVENT_CODE ??
    config.meta.testEventCode ??
    ''
  ).trim();
  const testEventCodeIncluded = Boolean(effectiveTestEventCode);
  const cleanEventId = String(options.eventId || '').trim();

  if (!pixelId || !accessToken) {
    logMetaCapiOutcome({
      outcome: 'skipped',
      eventName: options.eventName,
      eventId: cleanEventId,
      testEventCodeIncluded,
      reason: 'meta_capi_not_configured',
    });
    return {
      sent: false,
      skipped: true,
      reason: 'meta_capi_not_configured',
      eventId: cleanEventId,
      eventName: options.eventName,
      testEventCodeIncluded,
    };
  }

  if (!cleanEventId) {
    logMetaCapiOutcome({
      outcome: 'skipped',
      eventName: options.eventName,
      eventId: '',
      testEventCodeIncluded,
      reason: 'missing_event_id',
    });
    return {
      sent: false,
      skipped: true,
      reason: 'missing_event_id',
      eventId: '',
      eventName: options.eventName,
      testEventCodeIncluded,
    };
  }

  const now = Date.now();
  pruneRecentEvents(now);
  const dedupCacheKey = `${options.eventName}:${cleanEventId}`;
  const existingExp = recentCapiEvents.get(dedupCacheKey);
  if (existingExp && existingExp > now) {
    logMetaCapiOutcome({
      outcome: 'skipped',
      eventName: options.eventName,
      eventId: cleanEventId,
      testEventCodeIncluded,
      reason: 'duplicate_event_id',
    });
    return {
      sent: false,
      deduplicated: true,
      reason: 'duplicate_event_id',
      eventId: cleanEventId,
      eventName: options.eventName,
      testEventCodeIncluded,
    };
  }

  const userData = buildMetaUserData({
    customer: options.customer,
    fbp: options.fbp,
    fbc: options.fbc,
    clientIpAddress: options.clientIpAddress,
    clientUserAgent: options.clientUserAgent,
  });

  const hasCustomerKey = Boolean(
    userData.em ||
      userData.ph ||
      userData.fn ||
      userData.ln ||
      userData.ct ||
      userData.st ||
      userData.zp ||
      userData.external_id ||
      userData.fbp ||
      userData.fbc ||
      (userData.client_ip_address && userData.client_user_agent)
  );
  if (!hasCustomerKey) {
    logMetaCapiOutcome({
      outcome: 'skipped',
      eventName: options.eventName,
      eventId: cleanEventId,
      testEventCodeIncluded,
      reason: 'insufficient_matching_signals',
    });
    return {
      sent: false,
      skipped: true,
      reason: 'insufficient_matching_signals',
      eventId: cleanEventId,
      eventName: options.eventName,
      testEventCodeIncluded,
    };
  }

  const cleanCustomData = sanitizeCustomData(options.customData);
  const resolvedSourceUrl = options.eventSourceUrl || config.clientUrl || 'https://www.zimorworld.com';
  const eventTime =
    typeof options.eventTime === 'number' && Number.isFinite(options.eventTime)
      ? Math.floor(options.eventTime)
      : Math.floor(now / 1000);

  const eventPayload: Record<string, unknown> = {
    event_name: options.eventName,
    event_time: eventTime,
    event_id: cleanEventId,
    action_source: 'website',
    event_source_url: resolvedSourceUrl,
    user_data: userData,
  };

  if (cleanCustomData) {
    eventPayload.custom_data = cleanCustomData;
  }

  const requestBody: Record<string, unknown> = {
    data: [eventPayload],
    // Kept strictly inside HTTPS POST body so URL logs never contain access_token
    access_token: accessToken,
  };
  if (effectiveTestEventCode) {
    requestBody.test_event_code = effectiveTestEventCode;
  }

  const endpoint = `https://graph.facebook.com/${encodeURIComponent(graphVersion)}/${encodeURIComponent(pixelId)}/events`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });

    const data: any = await response.json().catch(() => ({}));
    if (!response.ok) {
      const safeMsg = data?.error?.message || `HTTP ${response.status}`;
      const subcode = data?.error?.error_subcode;
      const traceId = data?.error?.fbtrace_id || undefined;
      logMetaCapiOutcome({
        outcome: 'failed',
        eventName: options.eventName,
        eventId: cleanEventId,
        testEventCodeIncluded,
        reason: `http_${response.status}`,
        httpStatus: response.status,
        subcode,
        fbtraceId: traceId,
        error: safeMsg,
      });
      return {
        sent: false,
        reason: `http_${response.status}`,
        eventId: cleanEventId,
        eventName: options.eventName,
        fbtraceId: traceId,
        testEventCodeIncluded,
        error: safeMsg,
      };
    }

    const eventsReceived = typeof data?.events_received === 'number' ? data.events_received : 1;
    if (eventsReceived <= 0) {
      logMetaCapiOutcome({
        outcome: 'failed',
        eventName: options.eventName,
        eventId: cleanEventId,
        testEventCodeIncluded,
        reason: 'zero_events_received',
        eventsReceived,
        fbtraceId: data?.fbtrace_id,
        error: 'Meta accepted request with events_received=0',
      });
      return {
        sent: false,
        reason: 'zero_events_received',
        eventId: cleanEventId,
        eventName: options.eventName,
        eventsReceived,
        fbtraceId: data?.fbtrace_id,
        testEventCodeIncluded,
        error: 'Meta accepted request with events_received=0',
      };
    }

    // Record in dedup cache only after confirmed Meta CAPI acceptance so failed/skipped sends remain retryable
    recentCapiEvents.set(dedupCacheKey, Date.now() + RECENT_EVENT_TTL_MS);

    logMetaCapiOutcome({
      outcome: 'sent',
      eventName: options.eventName,
      eventId: cleanEventId,
      testEventCodeIncluded,
      eventsReceived,
      fbtraceId: data?.fbtrace_id,
    });

    return {
      sent: true,
      eventId: cleanEventId,
      eventName: options.eventName,
      eventsReceived,
      fbtraceId: data?.fbtrace_id,
      testEventCodeIncluded,
    };
  } catch (err: any) {
    const isAbort = err?.name === 'AbortError';
    const safeMsg = isAbort ? 'Meta CAPI request timeout' : (err?.message || 'Meta CAPI network failure');
    const reason = isAbort ? 'timeout' : 'network_error';
    logMetaCapiOutcome({
      outcome: 'failed',
      eventName: options.eventName,
      eventId: cleanEventId,
      testEventCodeIncluded,
      reason,
      error: safeMsg,
    });
    return {
      sent: false,
      reason,
      eventId: cleanEventId,
      eventName: options.eventName,
      testEventCodeIncluded,
      error: safeMsg,
    };
  } finally {
    clearTimeout(timeout);
  }
}
