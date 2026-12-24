'use client';

import type { CartItem, Order, Product } from '@/types';
import { apiFetch } from '@/lib/api';
import { getMetaTrackingConsent, hasMetaTrackingConsent } from '@/lib/metaConsent';

export type MetaStandardEventName =
  | 'PageView'
  | 'ViewContent'
  | 'Search'
  | 'AddToWishlist'
  | 'AddToCart'
  | 'InitiateCheckout'
  | 'AddPaymentInfo'
  | 'Purchase';

export interface MetaCustomerPayload {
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

export interface MetaContentItemPayload {
  id: string;
  quantity: number;
  item_price?: number;
}

export interface MetaCustomDataPayload {
  currency?: string;
  value?: number;
  content_ids?: string[];
  content_name?: string;
  content_type?: string;
  content_category?: string;
  contents?: MetaContentItemPayload[];
  num_items?: number;
  order_id?: string;
  search_string?: string;
}

declare global {
  interface Window {
    fbq?: ((...args: any[]) => void) & {
      callMethod?: (...args: any[]) => void;
      queue?: any[];
      push?: any;
      loaded?: boolean;
      version?: string;
    };
    _fbq?: any;
    __zimorMetaPixelBootstrapped?: boolean;
    __zimorMetaPixelInitializedId?: string;
    __zimorMetaLastPageViewUrl?: string;
  }
}

const TRACKED_PURCHASES_KEY = 'zimor_meta_tracked_purchases_v1';
const INITIATE_CHECKOUT_SIG_KEY = 'zimor_meta_init_checkout_sig_v1';
const ADD_PAYMENT_INFO_SIG_KEY = 'zimor_meta_payment_info_sig_v1';

export function isAdminRoute(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.pathname.startsWith('/admin');
}

export function generateMetaEventId(prefix = 'evt'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function readCookieValue(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : undefined;
}

export function getMetaBrowserIdentifiers(): { fbp?: string; fbc?: string } {
  if (typeof window === 'undefined') return {};
  const fbp = readCookieValue('_fbp');
  let fbc = readCookieValue('_fbc');
  if (!fbc) {
    try {
      const fbclid = new URLSearchParams(window.location.search).get('fbclid');
      if (fbclid && fbclid.trim()) {
        fbc = `fb.1.${Date.now()}.${fbclid.trim()}`;
      }
    } catch {
      // Ignore URL parse issues
    }
  }
  return { fbp, fbc };
}

/**
 * Loads Meta Pixel `fbevents.js` cleanly once and executes `fbq('init', pixelId)`
 * strictly once per page lifetime. Applies consent state before initialization.
 */
export function bootstrapAndInitMetaPixel(pixelId: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (isAdminRoute()) return;
  if (!hasMetaTrackingConsent()) return;

  const cleanPixelId = String(pixelId || '').trim();
  if (!cleanPixelId) return;

  if (!window.__zimorMetaPixelBootstrapped) {
    const f = window as any;
    const b = document;
    if (!f.fbq) {
      const n: any = function (...args: any[]) {
        if (n.callMethod) {
          n.callMethod.apply(n, args);
        } else {
          n.queue.push(args);
        }
      };
      if (!f._fbq) f._fbq = n;
      n.push = n;
      n.loaded = true;
      n.version = '2.0';
      n.queue = [];
      f.fbq = n;
    }

    if (!b.getElementById('zimor-meta-pixel-script')) {
      const t = b.createElement('script');
      t.id = 'zimor-meta-pixel-script';
      t.async = true;
      t.src = 'https://connect.facebook.net/en_US/fbevents.js';
      t.dataset.loaded = '0';
      t.onload = () => {
        t.dataset.loaded = '1';
      };
      t.onerror = () => {
        t.dataset.loaded = 'error';
      };
      const s = b.getElementsByTagName('script')[0];
      if (s && s.parentNode) {
        s.parentNode.insertBefore(t, s);
      } else {
        b.head.appendChild(t);
      }
    }

    window.__zimorMetaPixelBootstrapped = true;
  }

  if (typeof window.fbq === 'function' && window.__zimorMetaPixelInitializedId !== cleanPixelId) {
    try {
      window.fbq('consent', hasMetaTrackingConsent() ? 'grant' : 'revoke');
      window.fbq('init', cleanPixelId);
      window.__zimorMetaPixelInitializedId = cleanPixelId;
    } catch (err) {
      console.warn('[Meta Pixel] Initialization warning:', err);
    }
  }
}

async function waitBrieflyForFbpCookie(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (readCookieValue('_fbp')) return;
  const scriptEl = document.getElementById('zimor-meta-pixel-script') as HTMLScriptElement | null;
  if (!scriptEl || scriptEl.dataset.loaded === '1' || scriptEl.dataset.loaded === 'error') {
    return;
  }
  await new Promise<void>((resolve) => {
    const timeout = setTimeout(resolve, 450);
    const done = () => {
      clearTimeout(timeout);
      resolve();
    };
    scriptEl.addEventListener('load', done, { once: true });
    scriptEl.addEventListener('error', done, { once: true });
  });
}

async function relayServerConversionEvent(params: {
  eventName: Exclude<MetaStandardEventName, 'Purchase'>;
  eventId: string;
  customData?: MetaCustomDataPayload;
  customer?: MetaCustomerPayload;
}): Promise<void> {
  if (typeof window === 'undefined') return;
  if (isAdminRoute() || !hasMetaTrackingConsent()) return;

  await waitBrieflyForFbpCookie();
  const { fbp, fbc } = getMetaBrowserIdentifiers();
  try {
    await apiFetch('/api/meta/events', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Tracking-Consent': getMetaTrackingConsent(),
      },
      keepalive: true,
      body: JSON.stringify({
        eventName: params.eventName,
        eventId: params.eventId,
        eventSourceUrl: window.location.href,
        customData: params.customData,
        customer: params.customer,
        fbp,
        fbc,
        trackingConsent: getMetaTrackingConsent(),
      }),
    });
  } catch {
    // Telemetry errors must never disrupt storefront interactions
  }
}

export function trackMetaStandardEvent(options: {
  eventName: MetaStandardEventName;
  eventId?: string;
  customData?: MetaCustomDataPayload;
  customer?: MetaCustomerPayload;
  skipServerCapi?: boolean;
}): string | null {
  if (typeof window === 'undefined' || isAdminRoute() || !hasMetaTrackingConsent()) {
    return null;
  }

  const eventId = options.eventId || generateMetaEventId(options.eventName.toLowerCase());

  if (typeof window.fbq === 'function') {
    try {
      window.fbq(
        'track',
        options.eventName,
        options.customData || {},
        { eventID: eventId }
      );
    } catch (err) {
      console.warn(`[Meta Pixel] Failed tracking ${options.eventName}:`, err);
    }
  }

  if (!options.skipServerCapi && options.eventName !== 'Purchase') {
    void relayServerConversionEvent({
      eventName: options.eventName,
      eventId,
      customData: options.customData,
      customer: options.customer,
    });
  }

  return eventId;
}

export function trackMetaPageView(routeKey: string): string | null {
  if (typeof window === 'undefined' || isAdminRoute() || !hasMetaTrackingConsent()) {
    return null;
  }
  const cleanKey = String(routeKey || window.location.pathname || '/');
  if (cleanKey.startsWith('/admin')) return null;

  if (window.__zimorMetaLastPageViewUrl === cleanKey) {
    return null;
  }
  window.__zimorMetaLastPageViewUrl = cleanKey;

  return trackMetaStandardEvent({
    eventName: 'PageView',
    eventId: generateMetaEventId('pv'),
    skipServerCapi: true,
  });
}

export function trackMetaViewContent(product: Product): string | null {
  if (!product?.id) return null;
  const price = Number(product.price || 0);
  return trackMetaStandardEvent({
    eventName: 'ViewContent',
    eventId: generateMetaEventId('vc'),
    customData: {
      content_type: 'product',
      content_ids: [product.id],
      content_name: product.name,
      content_category: product.categoryLabel || product.category,
      contents: [{ id: product.id, quantity: 1, item_price: price }],
      value: price,
      currency: 'INR',
    },
  });
}

export function trackMetaSearch(query: string, matchedProducts: Product[]): string | null {
  const cleanQuery = query.trim();
  if (cleanQuery.length < 2) return null;
  const topMatches = matchedProducts.slice(0, 10);
  return trackMetaStandardEvent({
    eventName: 'Search',
    eventId: generateMetaEventId('search'),
    customData: {
      search_string: cleanQuery,
      content_type: 'product',
      content_ids: topMatches.map((p) => p.id),
      contents: topMatches.map((p) => ({
        id: p.id,
        quantity: 1,
        item_price: Number(p.price || 0),
      })),
      currency: 'INR',
    },
  });
}

export function trackMetaAddToWishlist(product: Product): string | null {
  if (!product?.id) return null;
  const price = Number(product.price || 0);
  return trackMetaStandardEvent({
    eventName: 'AddToWishlist',
    eventId: generateMetaEventId('wish'),
    customData: {
      content_type: 'product',
      content_ids: [product.id],
      content_name: product.name,
      content_category: product.categoryLabel || product.category,
      contents: [{ id: product.id, quantity: 1, item_price: price }],
      value: price,
      currency: 'INR',
    },
  });
}

export function trackMetaAddToCart(product: Product, quantity = 1): string | null {
  if (!product?.id) return null;
  const qty = Math.max(1, Math.floor(Number(quantity || 1)));
  const unitPrice = Number(product.price || 0);
  const totalValue = Number((unitPrice * qty).toFixed(2));
  return trackMetaStandardEvent({
    eventName: 'AddToCart',
    eventId: generateMetaEventId('atc'),
    customData: {
      content_type: 'product',
      content_ids: [product.id],
      content_name: product.name,
      content_category: product.categoryLabel || product.category,
      contents: [{ id: product.id, quantity: qty, item_price: unitPrice }],
      num_items: qty,
      value: totalValue,
      currency: 'INR',
    },
  });
}

function buildCartSignature(items: CartItem[], totalValue: number): string {
  const normalized = [...items]
    .map((i) => `${i.productId}:${i.quantity}:${i.product.price}`)
    .sort()
    .join('|');
  return `${normalized}::${Number(totalValue || 0).toFixed(2)}`;
}

export function trackMetaInitiateCheckout(
  items: CartItem[],
  totalValue: number,
  customer?: MetaCustomerPayload
): string | null {
  if (typeof window === 'undefined' || !Array.isArray(items) || items.length === 0) return null;

  const signature = [...items]
    .map((i) => `${i.productId}:${i.quantity}:${i.product.price}`)
    .sort()
    .join('|');
  try {
    if (window.sessionStorage.getItem(INITIATE_CHECKOUT_SIG_KEY) === signature) {
      return null;
    }
    window.sessionStorage.setItem(INITIATE_CHECKOUT_SIG_KEY, signature);
  } catch {
    // Ignore storage issues
  }

  const totalQty = items.reduce((sum, i) => sum + Number(i.quantity || 1), 0);
  return trackMetaStandardEvent({
    eventName: 'InitiateCheckout',
    eventId: generateMetaEventId('ic'),
    customer,
    customData: {
      content_type: 'product',
      content_ids: items.map((i) => i.productId),
      content_name: items.map((i) => i.product.name).join(', '),
      contents: items.map((i) => ({
        id: i.productId,
        quantity: Number(i.quantity || 1),
        item_price: Number(i.product.price || 0),
      })),
      num_items: totalQty,
      value: Number(Number(totalValue || 0).toFixed(2)),
      currency: 'INR',
    },
  });
}

export function trackMetaAddPaymentInfo(
  items: CartItem[],
  totalValue: number,
  paymentMethod: string,
  customer?: MetaCustomerPayload
): string | null {
  if (typeof window === 'undefined' || !Array.isArray(items) || items.length === 0) return null;

  const signature = `${buildCartSignature(items, totalValue)}::${paymentMethod}`;
  try {
    if (window.sessionStorage.getItem(ADD_PAYMENT_INFO_SIG_KEY) === signature) {
      return null;
    }
    window.sessionStorage.setItem(ADD_PAYMENT_INFO_SIG_KEY, signature);
  } catch {
    // Ignore storage issues
  }

  const totalQty = items.reduce((sum, i) => sum + Number(i.quantity || 1), 0);
  return trackMetaStandardEvent({
    eventName: 'AddPaymentInfo',
    eventId: generateMetaEventId('api'),
    customer,
    customData: {
      content_type: 'product',
      content_ids: items.map((i) => i.productId),
      content_name: items.map((i) => i.product.name).join(', '),
      contents: items.map((i) => ({
        id: i.productId,
        quantity: Number(i.quantity || 1),
        item_price: Number(i.product.price || 0),
      })),
      num_items: totalQty,
      value: Number(Number(totalValue || 0).toFixed(2)),
      currency: 'INR',
    },
  });
}

export function clearMetaCheckoutDedupState(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(INITIATE_CHECKOUT_SIG_KEY);
    window.sessionStorage.removeItem(ADD_PAYMENT_INFO_SIG_KEY);
  } catch {
    // Ignore storage issues
  }
}

function getTrackedPurchaseOrders(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(TRACKED_PURCHASES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function hasMetaPurchaseBeenTracked(orderNumber: string): boolean {
  if (!orderNumber) return false;
  return getTrackedPurchaseOrders().includes(orderNumber);
}

function markMetaPurchaseTracked(orderNumber: string): void {
  if (typeof window === 'undefined' || !orderNumber) return;
  try {
    const existing = getTrackedPurchaseOrders();
    if (!existing.includes(orderNumber)) {
      const next = [...existing.slice(-29), orderNumber];
      window.localStorage.setItem(TRACKED_PURCHASES_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage issues
  }
}

/**
 * Fires browser Meta Pixel `Purchase` ONLY for verified, captured (`Paid`) Razorpay orders.
 * Uses the same deterministic eventId returned by backend Razorpay verification for CAPI deduplication.
 * Never fires for Pending, COD, Failed, Cancelled, or duplicate orders.
 */
export function trackMetaPurchaseFromVerifiedOrder(
  order: Order,
  serverEventId?: string
): string | null {
  if (typeof window === 'undefined' || !order?.orderNumber) return null;
  if (order.paymentStatus !== 'Paid') return null;
  if (order.status === 'Cancelled' || order.status === 'Failed') return null;
  if (hasMetaPurchaseBeenTracked(order.orderNumber)) return null;

  const eventId = serverEventId || `purchase_${order.orderNumber}`;
  const orderItems = Array.isArray(order.items) ? order.items : [];
  const totalQty = orderItems.reduce((sum, item) => sum + Number(item.quantity || 1), 0);

  const trackedId = trackMetaStandardEvent({
    eventName: 'Purchase',
    eventId,
    skipServerCapi: true, // Server CAPI already dispatched inside verified Razorpay handler
    customData: {
      currency: 'INR',
      value: Number(Number(order.amountPaid || order.total || 0).toFixed(2)),
      order_id: order.orderNumber,
      content_type: 'product',
      content_ids: orderItems.map((i) => i.productId),
      content_name: orderItems.map((i) => i.name).join(', '),
      contents: orderItems.map((i) => ({
        id: i.productId,
        quantity: Number(i.quantity || 1),
        item_price: Number(i.price || 0),
      })),
      num_items: totalQty,
    },
  });

  if (trackedId) {
    markMetaPurchaseTracked(order.orderNumber);
    clearMetaCheckoutDedupState();
  }

  return trackedId;
}
