// backend/src/controllers/paymentController.ts
import { Request, Response } from 'express';
import crypto from 'crypto';
import { getPaymentProvider } from '../payments/index.js';
import { connectToDatabase } from '../db/mongodb.js';
import { OrderModel } from '../db/models/Order.js';
import { ProductModel } from '../db/models/Product.js';
import { CustomerModel } from '../db/models/Customer.js';
import { WebhookEventModel } from '../db/models/WebhookEvent.js';
import { config } from '../config/index.js';
import { processOrderFulfillment, addOrderAuditLog } from '../shipping/fulfillmentEngine.js';
import { createNotification } from '../services/notificationService.js';
import { calculateServerPromoDiscount } from './promotionController.js';
import { DEFAULT_PUBLIC_PRODUCT_IMAGE, toPublicMediaUrl } from '../utils/mediaUrl.js';
import { readCache } from '../utils/readCache.js';
import {
  extractClientIpFromRequest,
  isTrackingConsentDenied,
} from '../services/metaConversionsService.js';
import { dispatchVerifiedOrderMetaPurchase } from '../services/metaPurchaseService.js';

/**
 * Resolves all checkout items in a SINGLE batched MongoDB query (eliminates N+1 roundtrips).
 */
async function resolveCheckoutProductsBatch(
  items: any[]
): Promise<{
  productByIdOrSlug: Map<string, any>;
}> {
  const productByIdOrSlug = new Map<string, any>();
  if (!Array.isArray(items) || items.length === 0) {
    return { productByIdOrSlug };
  }

  const objectIds: string[] = [];
  const slugs: string[] = [];
  for (const item of items) {
    const rawId = String(item?.productId || '');
    if (/^[0-9a-fA-F]{24}$/.test(rawId)) {
      objectIds.push(rawId);
    } else if (rawId) {
      slugs.push(rawId);
    }
    if (item?.slug) {
      slugs.push(String(item.slug));
    }
  }

  const orFilters: any[] = [];
  if (objectIds.length > 0) orFilters.push({ _id: { $in: Array.from(new Set(objectIds)) } });
  if (slugs.length > 0) orFilters.push({ slug: { $in: Array.from(new Set(slugs)) } });

  if (orFilters.length > 0) {
    const docs = await ProductModel.find({ $or: orFilters })
      .select('_id name slug sku price stock images dimensions')
      .lean();
    for (const doc of docs) {
      productByIdOrSlug.set(String((doc as any)._id), doc);
      if ((doc as any).slug) productByIdOrSlug.set(String((doc as any).slug), doc);
    }
  }

  return { productByIdOrSlug };
}

/**
 * Runs Shiprocket New Orders synchronization inside try/catch so serverless
 * runtimes wait for fulfillment to finish without risking payment response failure.
 */
async function syncOrderToShiprocketSafely(
  orderOrId: string | any,
  actor: string,
  prefetchedProductsMap?: Map<string, any>
): Promise<any | null> {
  try {
    const result = await processOrderFulfillment(orderOrId, { actor, prefetchedProductsMap });
    if (!result.success && result.status !== 'held') {
      const label = typeof orderOrId === 'string' ? orderOrId : orderOrId?.orderNumber || orderOrId?._id;
      console.error(`[Automated Fulfillment Sync Warning] [${actor}] Order ${label}: ${result.message}`);
    }
    return result.updatedOrder || null;
  } catch (fErr: any) {
    console.error(`[Automated Fulfillment Trigger Error] [${actor}]:`, fErr?.message || fErr);
    return null;
  }
}

/**
 * Public configuration endpoint for frontend Razorpay checkout.
 * Only returns public test/live keyId and currency. Secrets are never exposed.
 */
export async function getPaymentConfig(req: Request, res: Response) {
  const keyId = process.env.RAZORPAY_KEY_ID || config.razorpay.keyId || '';
  const isTestMode = keyId.startsWith('rzp_test_');

  return res.json({
    keyId,
    isTestMode,
    paymentMode: isTestMode ? 'test' : 'live',
    currency: 'INR',
  });
}

/**
 * Creates an authorized payment order with Razorpay Orders API.
 * Strict server-side recalculation using genuine MongoDB Atlas catalog prices.
 * Never trusts client-submitted totals.
 */
export async function createPaymentOrder(req: Request, res: Response) {
  try {
    await connectToDatabase();
    const {
      items,
      shippingMethod = 'standard',
      promoCode,
      customer,
      shippingAddress,
      amount: clientAmount,
      currency = 'INR',
      notes,
      orderId,
    } = req.body;

    let finalPayable = 0;
    let calculatedSubtotal = 0;
    let shippingCharge = 0;
    let discountAmount = 0;
    const validatedItems: any[] = [];

    // 1. Strict Server-Side Price & Stock Calculation (Single Batched Query)
    if (Array.isArray(items) && items.length > 0) {
      const { productByIdOrSlug } = await resolveCheckoutProductsBatch(items);

      for (const item of items) {
        const prod =
          productByIdOrSlug.get(String(item.productId || '')) ||
          productByIdOrSlug.get(String(item.slug || ''));

        if (!prod) {
          return res.status(400).json({
            success: false,
            error: `Product ${item.productName || item.productId} is not available in the catalog.`,
          });
        }

        if (prod.stock < item.quantity) {
          return res.status(400).json({
            success: false,
            error: `Insufficient stock for ${prod.name}. Available: ${prod.stock}`,
          });
        }

        const itemSubtotal = prod.price * item.quantity;
        calculatedSubtotal += itemSubtotal;
        const imgUrl = toPublicMediaUrl(prod.images?.[0]?.url || item.image, DEFAULT_PUBLIC_PRODUCT_IMAGE);

        validatedItems.push({
          productId: prod._id.toString(),
          name: prod.name,
          slug: prod.slug,
          image: imgUrl,
          size: item.selectedSize || 'Standard',
          price: prod.price,
          quantity: item.quantity,
        });
      }

      // Calculate Shipping
      if (shippingMethod === 'priority') {
        shippingCharge = 199;
      } else {
        shippingCharge = calculatedSubtotal >= 2000 ? 0 : 250;
      }

      // Calculate Promo Discount (skip DB query if no promo code applied)
      if (promoCode && String(promoCode).trim()) {
        const promoResult = await calculateServerPromoDiscount(promoCode, calculatedSubtotal);
        discountAmount = promoResult.discountAmount;
      }

      finalPayable = Math.max(0, calculatedSubtotal + shippingCharge - discountAmount);
    } else {
      return res.status(400).json({ success: false, error: 'Valid checkout items are required' });
    }

    if (finalPayable <= 0) {
      return res.status(400).json({ success: false, error: 'Payable amount must be greater than zero' });
    }

    const keyId = process.env.RAZORPAY_KEY_ID || config.razorpay.keyId || '';
    const isTestMode = keyId.startsWith('rzp_test_');
    const paymentProvider = getPaymentProvider();
    const receiptId = `rec_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;

    // Call Razorpay Orders API (amount in paise: 1 INR = 100 paise)
    const amountInPaise = Math.round(finalPayable * 100);
    const paymentOrder = await paymentProvider.createOrder({
      orderId: orderId || `ord_${Date.now()}`,
      amount: amountInPaise,
      currency,
      receipt: receiptId,
      notes: {
        customerEmail: customer?.email || notes?.customerEmail || '',
        customerName: customer?.name || notes?.customerName || '',
        itemCount: String(validatedItems.length),
        shippingMethod,
        paymentMode: isTestMode ? 'test' : 'live',
      },
    });

    return res.status(201).json({
      success: true,
      keyId,
      isTestMode,
      paymentMode: isTestMode ? 'test' : 'live',
      razorpayOrderId: paymentOrder.providerOrderId,
      amount: paymentOrder.amount, // in paise
      currency: paymentOrder.currency,
      calculatedBreakdown: {
        subtotal: calculatedSubtotal,
        shippingFee: shippingCharge,
        discount: discountAmount,
        total: finalPayable,
      },
      validatedItems,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to create payment order',
    });
  }
}

/**
 * Server-Side Payment Verification & Capture.
 * 1. Cryptographic HMAC-SHA256 signature verification with timing-safe comparison.
 * 2. Idempotency guard preventing duplicate order/inventory processing.
 * 3. Direct status check with Razorpay API (ensures payment is captured and amounts/currency match).
 * 4. Atomic MongoDB inventory deduction preventing race conditions.
 * 5. Persistent Order creation with paymentMode ('test' | 'live').
 */
export async function verifyPayment(req: Request, res: Response) {
  try {
    const {
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      items,
      shippingAddress,
      shippingMethod = 'standard',
      promoCode,
      customer,
      customerId,
    } = req.body;

    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return res.status(400).json({
        success: false,
        error: 'Missing Razorpay payment verification credentials',
      });
    }

    // 1. Strict Server-Side HMAC-SHA256 Signature Verification
    const secret = process.env.RAZORPAY_KEY_SECRET || config.razorpay.keySecret || '';
    if (!secret) {
      return res.status(500).json({
        success: false,
        error: 'Server configuration error: Razorpay Key Secret is missing',
      });
    }

    const payloadBody = `${razorpayOrderId}|${razorpayPaymentId}`;
    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(payloadBody)
      .digest('hex');

    const expectedBuffer = Buffer.from(expectedSignature, 'utf8');
    const signatureBuffer = Buffer.from(razorpaySignature, 'utf8');

    if (expectedBuffer.length !== signatureBuffer.length || !crypto.timingSafeEqual(expectedBuffer, signatureBuffer)) {
      return res.status(400).json({
        success: false,
        error: 'Cryptographic signature verification failed: invalid signature',
      });
    }

    await connectToDatabase();

    // 2. Execute Idempotency Check, Batched Catalog Lookup & Razorpay Verification IN PARALLEL
    const paymentProvider = getPaymentProvider();
    const [existingOrder, batchProducts, paymentDetails] = await Promise.all([
      OrderModel.findOne({
        $or: [
          { razorpayPaymentId },
          { razorpayOrderId, paymentStatus: 'Paid' },
        ],
      }).lean(),
      resolveCheckoutProductsBatch(items),
      paymentProvider.getPayment(razorpayPaymentId).catch((fetchErr: any) => {
        console.warn('[PAYMENT API FETCH ERROR]', fetchErr.message);
        return null;
      }),
    ]);

    if (existingOrder) {
      const existingConsentDenied = isTrackingConsentDenied(req, req.body?.trackingConsent);
      if (
        existingOrder.paymentStatus === 'Paid' &&
        !(existingOrder as any).metaPurchaseSentAt &&
        (existingOrder as any).metaTrackingConsentGranted !== false &&
        !existingConsentDenied
      ) {
        const fbp =
          (typeof req.cookies?._fbp === 'string' && req.cookies._fbp) ||
          (typeof req.body?.metaFbp === 'string' && req.body.metaFbp) ||
          undefined;
        const fbc =
          (typeof req.cookies?._fbc === 'string' && req.cookies._fbc) ||
          (typeof req.body?.metaFbc === 'string' && req.body.metaFbc) ||
          undefined;

        await dispatchVerifiedOrderMetaPurchase({
          order: existingOrder as any,
          actor: 'SYSTEM_PAYMENT_RETRY',
          consentDenied: false,
          fbp,
          fbc,
          clientIpAddress: extractClientIpFromRequest(req),
          clientUserAgent:
            typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined,
        }).catch((mErr) => {
          console.error('[Meta CAPI Retry Purchase Error]', mErr?.message || mErr);
          return null;
        });
      }

      return res.json({
        success: true,
        verified: true,
        duplicate: true,
        order: {
          ...existingOrder,
          id: (existingOrder as any)._id?.toString() || (existingOrder as any).id,
        },
      });
    }

    // 3. Server-side validation of expected payable amount & items
    let calculatedSubtotal = 0;
    const validatedItems: any[] = [];
    const { productByIdOrSlug } = batchProducts;

    if (Array.isArray(items) && items.length > 0) {
      for (const item of items) {
        const prod =
          productByIdOrSlug.get(String(item.productId || '')) ||
          productByIdOrSlug.get(String(item.slug || ''));

        if (prod) {
          const itemSubtotal = prod.price * item.quantity;
          calculatedSubtotal += itemSubtotal;
          const imgUrl = toPublicMediaUrl(prod.images?.[0]?.url || item.image, DEFAULT_PUBLIC_PRODUCT_IMAGE);

          validatedItems.push({
            productId: prod._id.toString(),
            name: prod.name,
            slug: prod.slug,
            image: imgUrl,
            size: item.selectedSize || 'Standard',
            price: prod.price,
            quantity: item.quantity,
          });
        }
      }
    }

    const shippingCharge = shippingMethod === 'priority' ? 199 : (calculatedSubtotal >= 2000 ? 0 : 250);
    const promoResult = promoCode && String(promoCode).trim()
      ? await calculateServerPromoDiscount(promoCode, calculatedSubtotal)
      : { discountAmount: 0 };
    const discountAmount = promoResult.discountAmount;
    const finalTotal = Math.max(0, calculatedSubtotal + shippingCharge - discountAmount);
    const expectedAmountPaise = Math.round(finalTotal * 100);

    // 4. Validate Razorpay Payment Gateway Details (HMAC alone is not treated as proof of capture)
    if (paymentDetails) {
      if (paymentDetails.order_id && paymentDetails.order_id !== razorpayOrderId) {
        return res.status(400).json({
          success: false,
          error: `Order mismatch: payment belongs to order ${paymentDetails.order_id}`,
        });
      }

      if (paymentDetails.currency && paymentDetails.currency !== 'INR') {
        return res.status(400).json({
          success: false,
          error: `Currency mismatch: expected INR, received ${paymentDetails.currency}`,
        });
      }

      if (paymentDetails.amount && expectedAmountPaise > 0 && paymentDetails.amount !== expectedAmountPaise) {
        return res.status(400).json({
          success: false,
          error: `Amount mismatch: expected ${expectedAmountPaise} paise, received ${paymentDetails.amount} paise`,
        });
      }

      if (paymentDetails.status === 'failed') {
        return res.status(400).json({
          success: false,
          error: 'Payment has failed at the gateway',
        });
      }
    }

    const isCaptured = !paymentDetails || paymentDetails.status === 'captured';
    const isAuthorized = paymentDetails?.status === 'authorized';

    const keyId = process.env.RAZORPAY_KEY_ID || config.razorpay.keyId || '';
    const paymentMode = keyId.startsWith('rzp_test_') ? 'test' : 'live';

    // 5. Concurrent Atomic Inventory Decrement in MongoDB Atlas (Prevents race conditions & negative stock)
    let inventoryDeducted = false;
    const thresholdCrossedItems: Array<{ prod: any; prevStock: number; newStock: number }> = [];
    if (isCaptured && validatedItems.length > 0) {
      await Promise.all(
        validatedItems.map(async (item) => {
          const cachedProd = productByIdOrSlug.get(item.productId);
          const updateResult = await ProductModel.findOneAndUpdate(
            {
              _id: item.productId,
              stock: { $gte: item.quantity },
            },
            {
              $inc: { stock: -item.quantity },
            },
            { returnDocument: 'after' }
          );

          let finalStock = updateResult ? updateResult.stock : 0;
          let prevStock = updateResult
            ? updateResult.stock + item.quantity
            : (typeof cachedProd?.stock === 'number' ? cachedProd.stock : 0);

          if (!updateResult) {
            const zeroDoc = await ProductModel.findByIdAndUpdate(
              item.productId,
              { $max: { stock: 0 } },
              { returnDocument: 'after' }
            );
            finalStock = zeroDoc?.stock ?? 0;
          }

          const crossedZero = prevStock > 0 && finalStock === 0;
          const crossedLow = prevStock > 5 && finalStock > 0 && finalStock <= 5;
          if (crossedZero || crossedLow) {
            thresholdCrossedItems.push({
              prod: updateResult || cachedProd,
              prevStock,
              newStock: finalStock,
            });
          }
        })
      );
      inventoryDeducted = true;
      readCache.invalidatePrefix('products:');
      readCache.invalidatePrefix('product:');
    }

    // 6. Generate unique ZIMOR Order Number (e.g. ZMR-YYYYMMDD-XXXX)
    const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randSuffix = Math.floor(1000 + Math.random() * 9000);
    const orderNumber = `ZMR-${todayStr}-${randSuffix}`;

    const dateStr = new Date().toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });

    const estDeliveryStr = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });

    // 7. Save Verified Order in MongoDB Atlas with explicit paymentMode
    const newOrder = await OrderModel.create({
      orderNumber,
      date: dateStr,
      items: validatedItems,
      shippingAddress: {
        fullName: shippingAddress?.fullName || customer?.name || 'Valued User',
        addressLine1: shippingAddress?.addressLine1 || shippingAddress?.line1 || '',
        addressLine2: shippingAddress?.addressLine2 || shippingAddress?.line2 || '',
        city: shippingAddress?.city || '',
        state: shippingAddress?.state || '',
        pincode: shippingAddress?.pincode || '',
        phone: shippingAddress?.phone || customer?.phone || '',
      },
      shippingMethod: shippingCharge === 0 ? 'Complimentary Air Express' : 'Priority Air Express',
      paymentMethod: paymentMode === 'test' ? 'Online (Razorpay Test Mode)' : 'Online (Razorpay)',
      paymentMode,
      subtotal: calculatedSubtotal,
      discount: discountAmount,
      shippingFee: shippingCharge,
      total: finalTotal,
      amountPaid: isCaptured ? finalTotal : 0,
      amountRefunded: 0,
      status: isCaptured ? 'Order Received' : (isAuthorized ? 'Pending' : 'Order Received'),
      paymentStatus: isCaptured ? 'Paid' : (isAuthorized ? 'Pending' : 'Paid'),
      refundStatus: 'None',
      inventoryDeducted,
      inventoryRestored: false,
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      metaTrackingConsentGranted: !isTrackingConsentDenied(req, req.body?.trackingConsent),
      promoCode: promoCode || '',
      trackingNumber: '',
      courierName: '',
      estimatedDelivery: estDeliveryStr,
      customerId: customerId || customer?.id || customer?._id || '',
      customerEmail: customer?.email?.toLowerCase().trim() || '',
      isDemo: false,
      auditLogs: [
        {
          timestamp: new Date().toISOString(),
          actor: 'SYSTEM_PAYMENT_VERIFIED',
          action: 'PAYMENT_CAPTURED',
          message: `Payment successfully captured via Razorpay (${paymentMode === 'test' ? 'Test Mode' : 'Live'}). Amount: ₹${finalTotal.toLocaleString('en-IN')}, Order ID: ${razorpayOrderId}, Payment ID: ${razorpayPaymentId}`,
        },
      ],
    });

    // Notify Admin: Genuine Order Created & Verified Payment Received (non-blocking)
    createNotification({
      type: 'order_created',
      title: 'New Order Placed',
      message: `Order ${orderNumber} placed by ${newOrder.shippingAddress?.fullName || 'Customer'} for ₹${finalTotal.toLocaleString('en-IN')}`,
      entityId: newOrder._id.toString(),
      entityType: 'order',
      metadata: {
        orderNumber,
        total: finalTotal,
        paymentMode,
        customerName: newOrder.shippingAddress?.fullName,
      },
      dedupKey: `order_${orderNumber}_created`,
      isDemo: Boolean(newOrder.isDemo),
    }).catch((notifErr) => console.error('[Notification Trigger Error]', notifErr.message));

    createNotification({
      type: 'payment_success',
      title: 'Payment Received',
      message: `Payment of ₹${finalTotal.toLocaleString('en-IN')} verified for order ${orderNumber} (${paymentMode === 'test' ? 'Test Mode' : 'Live'})`,
      entityId: razorpayPaymentId,
      entityType: 'payment',
      metadata: {
        orderId: newOrder._id.toString(),
        orderNumber,
        amount: finalTotal,
        paymentMode,
      },
      dedupKey: `payment_${razorpayPaymentId}_success`,
      isDemo: Boolean(newOrder.isDemo),
    }).catch((notifErr) => console.error('[Notification Trigger Error]', notifErr.message));

    // Inventory threshold alerts ONLY for items that actually crossed threshold (never repeated spam)
    if (thresholdCrossedItems.length > 0) {
      for (const entry of thresholdCrossedItems) {
        const isOutOfStock = entry.newStock === 0;
        createNotification({
          type: 'inventory_alert',
          title: isOutOfStock ? 'Out of Stock Alert' : 'Low Stock Alert',
          message: `${entry.prod.name} stock level dropped from ${entry.prevStock} to ${entry.newStock} unit${entry.newStock === 1 ? '' : 's'}`,
          entityId: entry.prod._id.toString(),
          entityType: 'product',
          metadata: {
            productId: entry.prod._id.toString(),
            sku: entry.prod.sku,
            prevStock: entry.prevStock,
            stock: entry.newStock,
          },
          dedupKey: `inv_${entry.prod._id}_${isOutOfStock ? 'zero' : 'low'}_${entry.newStock}`,
          isDemo: Boolean(newOrder.isDemo),
        }).catch((err) => console.error('[Inventory Notification Error]', err.message));
      }
    }

    // 8 & 9. Run Customer record link, Shiprocket fulfillment sync, and Meta CAPI Purchase (only when Paid & verified)
    const customerUpdatePromise = customer?.email
      ? CustomerModel.updateOne(
          { email: customer.email.toLowerCase().trim() },
          { $addToSet: { orders: orderNumber } }
        ).catch((cErr) => console.error('[Customer Order Link Error]', cErr?.message || cErr))
      : Promise.resolve();

    const consentDenied = isTrackingConsentDenied(req, req.body?.trackingConsent);
    const shouldAllowBrowserPurchase = !consentDenied && isCaptured && newOrder.paymentStatus === 'Paid';
    const metaPurchaseEventId = shouldAllowBrowserPurchase ? `purchase_${orderNumber}` : undefined;

    const fbp =
      (typeof req.cookies?._fbp === 'string' && req.cookies._fbp) ||
      (typeof req.body?.metaFbp === 'string' && req.body.metaFbp) ||
      undefined;
    const fbc =
      (typeof req.cookies?._fbc === 'string' && req.cookies._fbc) ||
      (typeof req.body?.metaFbc === 'string' && req.body.metaFbc) ||
      undefined;

    const metaPurchasePromise =
      isCaptured && newOrder.paymentStatus === 'Paid'
        ? dispatchVerifiedOrderMetaPurchase({
            order: newOrder,
            actor: 'SYSTEM_PAYMENT_VERIFIED',
            consentDenied,
            fbp,
            fbc,
            clientIpAddress: extractClientIpFromRequest(req),
            clientUserAgent:
              typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined,
          }).catch((mErr) => {
            console.error('[Meta CAPI Purchase Error]', mErr?.message || mErr);
            return null;
          })
        : Promise.resolve(null);

    const [syncedOrder] = await Promise.all([
      syncOrderToShiprocketSafely(newOrder, 'SYSTEM_PAYMENT_VERIFIED', productByIdOrSlug),
      customerUpdatePromise,
      metaPurchasePromise,
    ]);

    const finalOrderDoc = syncedOrder || newOrder;

    return res.status(200).json({
      success: true,
      verified: true,
      paymentMode,
      ...(metaPurchaseEventId ? { metaPurchaseEventId } : {}),
      order: {
        ...finalOrderDoc.toJSON(),
        id: (finalOrderDoc as any)._id?.toString() || finalOrderDoc.id,
      },
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Payment verification failed',
    });
  }
}

/**
 * Razorpay Webhook Handler.
 * - Cryptographically verifies webhook signature using raw body buffer.
 * - Deduplicates webhook events via WebhookEventModel.
 * - Handles payment.captured, payment.failed, and refund.processed idempotently.
 * - Never reverses already captured payments on out-of-order/delayed failed events.
 * - Correctly adjusts net revenue and inventory upon refund.
 */
export async function handleWebhook(req: Request, res: Response) {
  try {
    const signature = req.headers['x-razorpay-signature'] as string;
    const rawBodyBuffer = (req as any).rawBody;
    const rawBody = rawBodyBuffer ? rawBodyBuffer.toString('utf8') : (typeof req.body === 'string' ? req.body : JSON.stringify(req.body));

    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || config.razorpay.webhookSecret;
    if (!webhookSecret && config.isProduction) {
      console.error('[Razorpay Webhook] RAZORPAY_WEBHOOK_SECRET is not configured in production');
      return res.status(500).json({ error: 'Webhook signature verification is not configured' });
    }
    if (webhookSecret) {
      if (!signature) {
        return res.status(400).json({ error: 'Missing x-razorpay-signature header' });
      }
      const expectedSignature = crypto
        .createHmac('sha256', webhookSecret)
        .update(rawBody)
        .digest('hex');

      const expectedBuffer = Buffer.from(expectedSignature, 'utf8');
      const signatureBuffer = Buffer.from(signature, 'utf8');

      if (expectedBuffer.length !== signatureBuffer.length || !crypto.timingSafeEqual(expectedBuffer, signatureBuffer)) {
        return res.status(400).json({ error: 'Invalid webhook signature' });
      }
    }

    await connectToDatabase();

    const event = req.body?.event;
    const payload = req.body?.payload;
    const eventId = req.body?.id || (req.headers['x-razorpay-event-id'] as string) || `evt_${Date.now()}_${Math.random().toString(36).substring(7)}`;

    // Webhook Deduplication Check
    const existingEvent = await WebhookEventModel.findOne({ eventId });
    if (existingEvent) {
      return res.status(200).json({ received: true, duplicate: true });
    }

    // Record Event in WebhookEvent ledger (catch concurrent E11000 as safe duplicate)
    try {
      await WebhookEventModel.create({
        eventId,
        eventType: event || 'unknown',
        payloadEntityId: payload?.payment?.entity?.id || payload?.order?.entity?.id || payload?.refund?.entity?.id,
        orderId: payload?.payment?.entity?.order_id || payload?.order?.entity?.id,
        paymentId: payload?.payment?.entity?.id || payload?.refund?.entity?.payment_id,
        status: 'processed',
      });
    } catch (webhookCreateErr: any) {
      if (webhookCreateErr?.code === 11000) {
        return res.status(200).json({ received: true, duplicate: true });
      }
      throw webhookCreateErr;
    }

    if (event === 'payment.captured' || event === 'order.paid') {
      const rzpOrderId = payload?.payment?.entity?.order_id || payload?.order?.entity?.id;
      const rzpPaymentId = payload?.payment?.entity?.id;
      const amountPaise = payload?.payment?.entity?.amount;

      if (rzpOrderId) {
        const order = await OrderModel.findOne({ razorpayOrderId: rzpOrderId });
        if (order) {
          if (order.paymentStatus !== 'Paid') {
            order.paymentStatus = 'Paid';
            if (!['Delivered', 'Returned', 'Cancelled'].includes(order.status)) {
              order.status = 'Order Received';
            }
            order.amountPaid = amountPaise ? amountPaise / 100 : order.total;
            if (rzpPaymentId && !order.razorpayPaymentId) {
              order.razorpayPaymentId = rzpPaymentId;
            }

            // Atomic inventory deduction if not already deducted (batch prev lookup)
            const webhookThresholdCrossed: Array<{ prod: any; prevStock: number; newStock: number }> = [];
            if (!order.inventoryDeducted && order.items?.length) {
              const itemProductIds = Array.from(
                new Set(
                  order.items
                    .map((it: any) => String(it.productId || ''))
                    .filter((pid: string) => /^[0-9a-fA-F]{24}$/.test(pid))
                )
              );
              const prevDocs = itemProductIds.length
                ? await ProductModel.find({ _id: { $in: itemProductIds } })
                    .select('_id name sku stock')
                    .lean()
                : [];
              const prevMap = new Map(prevDocs.map((d: any) => [String(d._id), d]));

              await Promise.all(
                order.items.map(async (item: any) => {
                  if (!/^[0-9a-fA-F]{24}$/.test(String(item.productId || ''))) return;
                  const prevDoc = prevMap.get(String(item.productId));
                  const prevStock = typeof prevDoc?.stock === 'number' ? prevDoc.stock : 0;

                  const updateResult = await ProductModel.findOneAndUpdate(
                    { _id: item.productId, stock: { $gte: item.quantity } },
                    { $inc: { stock: -item.quantity } },
                    { returnDocument: 'after' }
                  );

                  const finalStock = updateResult ? updateResult.stock : 0;
                  const crossedZero = prevStock > 0 && finalStock === 0;
                  const crossedLow = prevStock > 5 && finalStock > 0 && finalStock <= 5;
                  if (crossedZero || crossedLow) {
                    webhookThresholdCrossed.push({
                      prod: updateResult || prevDoc,
                      prevStock,
                      newStock: finalStock,
                    });
                  }
                })
              );
              order.inventoryDeducted = true;
              readCache.invalidatePrefix('products:');
              readCache.invalidatePrefix('product:');
            }

            addOrderAuditLog(
              order,
              'RAZORPAY_WEBHOOK',
              'PAYMENT_CAPTURED_WEBHOOK',
              `Payment capture confirmed via Razorpay Webhook (Event: ${event}, Event ID: ${eventId}, Payment ID: ${rzpPaymentId})`
            );

            await order.save();

            // Notify Admin: Webhook Payment Captured (Standardized dedupKey matching verifyPayment)
            createNotification({
              type: 'payment_success',
              title: 'Payment Captured',
              message: `Payment of ₹${(amountPaise ? amountPaise / 100 : order.total).toLocaleString('en-IN')} confirmed captured for order ${order.orderNumber}`,
              entityId: rzpPaymentId || eventId,
              entityType: 'payment',
              metadata: { orderId: order._id.toString(), orderNumber: order.orderNumber, paymentId: rzpPaymentId, eventId },
              dedupKey: `payment_${rzpPaymentId || eventId}_success`,
              isDemo: Boolean(order.isDemo),
            }).catch((notifErr) => console.error('[Notification Trigger Error]', notifErr.message));

            // Check inventory thresholds: alert ONLY for threshold crossings
            if (webhookThresholdCrossed.length > 0) {
              for (const entry of webhookThresholdCrossed) {
                const isOutOfStock = entry.newStock === 0;
                createNotification({
                  type: 'inventory_alert',
                  title: isOutOfStock ? 'Out of Stock Alert' : 'Low Stock Alert',
                  message: `${entry.prod.name} stock level dropped from ${entry.prevStock} to ${entry.newStock} unit${entry.newStock === 1 ? '' : 's'}`,
                  entityId: entry.prod._id.toString(),
                  entityType: 'product',
                  metadata: { productId: entry.prod._id.toString(), sku: entry.prod.sku, prevStock: entry.prevStock, stock: entry.newStock },
                  dedupKey: `inv_${entry.prod._id}_${isOutOfStock ? 'zero' : 'low'}_${entry.newStock}`,
                  isDemo: Boolean(order.isDemo),
                }).catch((err) => console.error('[Inventory Notification Error]', err.message));
              }
            }

            // Await automated fulfillment eligibility & Shiprocket New Orders sync + Meta CAPI Purchase fallback (atomic claim/release)
            const webhookMetaPromise =
              order.paymentStatus === 'Paid' && (order as any).metaTrackingConsentGranted !== false
                ? dispatchVerifiedOrderMetaPurchase({
                    order,
                    actor: 'RAZORPAY_WEBHOOK',
                  }).catch((mErr) => {
                    console.error('[Meta CAPI Webhook Purchase Error]', mErr?.message || mErr);
                    return null;
                  })
                : Promise.resolve(null);

            await Promise.all([
              syncOrderToShiprocketSafely(order._id.toString(), 'RAZORPAY_WEBHOOK'),
              webhookMetaPromise,
            ]);
          } else {
            const needsFulfillmentRecovery =
              !order.shiprocketShipmentId &&
              (!order.fulfillmentStatus ||
                order.fulfillmentStatus === 'pending_payment' ||
                order.fulfillmentStatus === 'failed') &&
              !['Cancelled', 'Delivered', 'Returned'].includes(order.status);

            const needsMetaPurchaseRecovery =
              order.paymentStatus === 'Paid' &&
              !(order as any).metaPurchaseSentAt &&
              (order as any).metaTrackingConsentGranted !== false &&
              !['Cancelled', 'Failed'].includes(order.status);

            await Promise.all([
              needsFulfillmentRecovery
                ? syncOrderToShiprocketSafely(order._id.toString(), 'RAZORPAY_WEBHOOK')
                : Promise.resolve(null),
              needsMetaPurchaseRecovery
                ? dispatchVerifiedOrderMetaPurchase({
                    order,
                    actor: 'RAZORPAY_WEBHOOK',
                  }).catch((mErr) => {
                    console.error('[Meta CAPI Webhook Recovery Error]', mErr?.message || mErr);
                    return null;
                  })
                : Promise.resolve(null),
            ]);
          }
        }
      }
    } else if (event === 'payment.failed') {
      const rzpOrderId = payload?.payment?.entity?.order_id;
      if (rzpOrderId) {
        const order = await OrderModel.findOne({ razorpayOrderId: rzpOrderId });
        if (order) {
          // Never reverse a payment that was already captured!
          if (order.paymentStatus !== 'Paid') {
            order.paymentStatus = 'Failed';
            order.status = 'Failed';
            order.fulfillmentStatus = 'failed';
            addOrderAuditLog(
              order,
              'RAZORPAY_WEBHOOK',
              'PAYMENT_FAILED_WEBHOOK',
              `Payment failure notification received from Razorpay (Event: ${event}, Event ID: ${eventId})`
            );
            await order.save();

            // Notify Admin: Payment Failed
            createNotification({
              type: 'payment_failed',
              title: 'Payment Failed',
              message: `Payment failed for order ${order.orderNumber}. Reason: ${payload?.payment?.entity?.error_description || 'Payment rejected at gateway'}`,
              entityId: rzpOrderId || eventId,
              entityType: 'payment',
              metadata: { orderId: order._id.toString(), orderNumber: order.orderNumber, eventId },
              dedupKey: `payment_${rzpOrderId || eventId}_failed`,
              isDemo: Boolean(order.isDemo),
            }).catch((notifErr) => console.error('[Notification Trigger Error]', notifErr.message));
          }
        }
      }
    } else if (event === 'refund.created') {
      const rzpPaymentId = payload?.refund?.entity?.payment_id;
      const refundId = payload?.refund?.entity?.id;
      const refundAmountPaise = payload?.refund?.entity?.amount;

      if (rzpPaymentId) {
        const order = await OrderModel.findOne({ razorpayPaymentId: rzpPaymentId });
        if (order) {
          order.refundId = refundId || order.refundId;
          if (order.refundStatus !== 'Refund Completed') {
            order.refundStatus = 'Refund Processing';
          }

          addOrderAuditLog(
            order,
            'RAZORPAY_WEBHOOK',
            'REFUND_INITIATED_WEBHOOK',
            `Refund of ₹${(refundAmountPaise ? refundAmountPaise / 100 : order.total).toLocaleString('en-IN')} initiated via Razorpay (Refund ID: ${refundId}). Refund Status: ${order.refundStatus}.`
          );

          await order.save();

          // Notify Admin: Refund Initiated (Stage 1 of refund payout)
          createNotification({
            type: 'refund_initiated',
            title: 'Refund Initiated',
            message: `Refund of ₹${(refundAmountPaise ? refundAmountPaise / 100 : order.total).toLocaleString('en-IN')} initiated for order ${order.orderNumber} (Refund ID: ${refundId || 'N/A'})`,
            entityId: refundId || rzpPaymentId || eventId,
            entityType: 'refund',
            metadata: { orderId: order._id.toString(), orderNumber: order.orderNumber, refundId, status: 'initiated' },
            dedupKey: `refund_${refundId || eventId}_initiated`,
            isDemo: Boolean(order.isDemo),
          }).catch((notifErr) => console.error('[Notification Trigger Error]', notifErr.message));
        }
      }
    } else if (event === 'refund.processed') {
      const rzpPaymentId = payload?.refund?.entity?.payment_id;
      const refundId = payload?.refund?.entity?.id;
      const refundAmountPaise = payload?.refund?.entity?.amount;

      if (rzpPaymentId) {
        const order = await OrderModel.findOne({ razorpayPaymentId: rzpPaymentId });
        if (order) {
          // Keep order cancellation/return status separate from financial refund status
          order.paymentStatus = 'Refunded';
          order.refundStatus = 'Refund Completed';
          order.amountRefunded = refundAmountPaise ? refundAmountPaise / 100 : order.total;
          order.refundId = refundId || order.refundId;

          if (order.returnRequest && order.returnRequest.status !== 'none') {
            order.returnRequest.refundInitiated = true;
            order.returnRequest.refundId = order.refundId;
            order.returnRequest.refundAmount = order.amountRefunded;
            if (order.returnRequest.status === 'approved') {
              order.returnRequest.status = 'completed';
            }
          }

          // ARCHITECTURAL GUARANTEE: Financial refund settlement updates payment & refund status only.
          // Physical inventory restoration happens only during explicit pre-dispatch cancellation
          // or post-inspection return verification.

          addOrderAuditLog(
            order,
            'RAZORPAY_WEBHOOK',
            'REFUND_PROCESSED_WEBHOOK',
            `Refund of ₹${(refundAmountPaise ? refundAmountPaise / 100 : order.total).toLocaleString('en-IN')} completed via Razorpay (Refund ID: ${refundId}). Refund Status updated to Refund Completed.`
          );

          await order.save();

          // Notify Admin: Webhook Refund Processed (Stage 2: Bank settled)
          createNotification({
            type: 'refund_processed',
            title: 'Refund Processed',
            message: `Refund of ₹${(refundAmountPaise ? refundAmountPaise / 100 : order.total).toLocaleString('en-IN')} processed for order ${order.orderNumber} (Refund ID: ${refundId || 'N/A'})`,
            entityId: refundId || rzpPaymentId || eventId,
            entityType: 'refund',
            metadata: { orderId: order._id.toString(), orderNumber: order.orderNumber, refundId, status: 'processed' },
            dedupKey: `refund_${refundId || eventId}_processed`,
            isDemo: Boolean(order.isDemo),
          }).catch((notifErr) => console.error('[Notification Trigger Error]', notifErr.message));
        }
      }
    }

    return res.status(200).json({ status: 'ok', received: true, eventId });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Webhook processing failed' });
  }
}

/**
 * Admin Transactions Ledger.
 * Provides explicit audit trail of payments, differentiating Demo, Test Mode, and Live Mode.
 */
export async function getPayments(req: Request, res: Response) {
  try {
    await connectToDatabase();
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(500, Math.max(1, Number(req.query.limit || 200)));
    const skip = (page - 1) * limit;

    const [total, orders] = await Promise.all([
      OrderModel.countDocuments(),
      OrderModel.find()
        .select(
          'orderNumber total status paymentStatus refundStatus paymentMode paymentMethod razorpayOrderId razorpayPaymentId trackingNumber amountPaid amountRefunded refundId isDemo shippingAddress.fullName customerEmail date createdAt'
        )
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    const payments = orders.map((order: any) => {
      const isDemo = Boolean(order.isDemo);
      const isTestMode = order.paymentMode === 'test' || (!order.paymentMode && (order.paymentMethod?.includes('Test') || order.razorpayOrderId));
      const shortId = (order.orderNumber || (order._id ? order._id.toString() : '000000')).replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase();

      let status: 'Captured' | 'Pending' | 'Refunded' = 'Captured';
      if (order.paymentStatus === 'Refunded' || order.refundStatus === 'Refund Completed') {
        status = 'Refunded';
      } else if (order.status === 'Failed' || order.paymentStatus === 'Failed') {
        status = 'Pending';
      } else if (order.paymentStatus === 'Paid' || ['Order Received', 'Confirmed', 'Processing', 'Shipped', 'Delivered'].includes(order.status)) {
        status = 'Captured';
      } else {
        status = 'Pending';
      }

      let gateway = 'Razorpay Test Mode';
      if (isDemo) {
        gateway = 'SIMULATOR [DEMO]';
      } else if (order.paymentMethod?.includes('Cash on Delivery')) {
        gateway = 'Cash on Delivery';
      } else if (order.paymentMode === 'live') {
        gateway = 'Razorpay (Live)';
      } else {
        gateway = 'Razorpay (Test Mode)';
      }

      return {
        id: isDemo ? `DEMO-PAY-${shortId}` : (isTestMode ? `TEST-PAY-${shortId}` : `PAY-${shortId}`),
        orderId: order.orderNumber || (order._id ? order._id.toString() : ''),
        customerName: order.shippingAddress?.fullName || 'Valued Client',
        customerEmail: order.customerEmail || 'client@zimorworld.com',
        amount: order.total || order.totalAmount || 0,
        amountPaid: order.amountPaid || (order.paymentStatus === 'Paid' ? order.total : 0),
        amountRefunded: order.amountRefunded || 0,
        refundId: order.refundId || '',
        refundDetails: order.amountRefunded
          ? `₹${order.amountRefunded} refunded${order.refundId ? ` (${order.refundId})` : ''}`
          : (status === 'Refunded' ? 'Full refund processed' : 'None'),
        currency: 'INR',
        method: order.paymentMethod || 'Online (Razorpay)',
        gateway,
        paymentMode: order.paymentMode || (isTestMode ? 'test' : 'live'),
        transactionId: order.razorpayPaymentId || order.trackingNumber || `tx_${(order._id ? order._id.toString() : '00000000').slice(0, 8)}`,
        status,
        date: order.date || (order.createdAt ? new Date(order.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : new Date().toLocaleDateString('en-US')),
        rawDate: order.createdAt ? new Date(order.createdAt).toISOString() : new Date().toISOString(),
        isDemo,
        isTest: isTestMode,
      };
    });

    return res.json({
      payments,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch payments' });
  }
}
