/**
 * ZIMOR Orders Automated Fulfillment Pipeline Engine
 * 
 * Orchestrates:
 * 1. Fulfillment eligibility evaluation upon verified payment.
 * 2. Automated Shiprocket shipment creation (with duplicate prevention & safety lockout checks).
 * 3. Automated Courier rate calculation & AWB assignment.
 * 4. Comprehensive audit logging for both automated system and manual fallback actions.
 */

import mongoose from 'mongoose';
import { OrderModel } from '../db/models/Order.js';
import { ProductModel } from '../db/models/Product.js';
import { shiprocket } from './shiprocketService.js';
import { mockShiprocket } from './mockShiprocketProvider.js';
import { OrderAuditLog } from '../types/index.js';

export function addOrderAuditLog(
  order: any,
  actor: string,
  action: string,
  message: string,
  metadata?: any
): OrderAuditLog {
  const logEntry: OrderAuditLog = {
    timestamp: new Date().toISOString(),
    actor,
    action,
    message,
    metadata,
  };

  if (!order.auditLogs) {
    order.auditLogs = [];
  }
  order.auditLogs.push(logEntry);

  console.log(`[ZIMOR Audit] [${order.orderNumber || 'Order'}] [${actor}] [${action}]: ${message}`);
  return logEntry;
}

export interface FulfillmentExecutionResult {
  success: boolean;
  status: 'fulfilled' | 'partially_fulfilled' | 'held' | 'eligible' | 'failed' | 'already_fulfilled';
  message: string;
  orderNumber?: string;
  shiprocketOrderId?: string;
  shiprocketShipmentId?: number;
  awbCode?: string;
  courierName?: string;
  isSimulated?: boolean;
  orderCreationDisabled?: boolean;
  testOrderHeld?: boolean;
  validationFailed?: boolean;
  updatedOrder?: any;
}

export function validateOrderForFulfillment(order: any): string | null {
  if (!order) return 'Order record is missing.';
  if (!Array.isArray(order.items) || order.items.length === 0) {
    return 'Order contains no items to fulfill.';
  }
  for (const item of order.items) {
    if (!item?.name || Number(item.quantity) < 1 || !Number.isFinite(Number(item.price))) {
      return `Invalid line item "${item?.name || 'Unknown'}" in order.`;
    }
  }
  const addr = order.shippingAddress;
  if (!addr || typeof addr !== 'object') {
    return 'Shipping address is missing from order.';
  }
  if (!String(addr.fullName || '').trim()) return 'Recipient full name is required for Shiprocket sync.';
  if (String(addr.addressLine1 || '').trim().length < 3) {
    return 'Valid street address (addressLine1) is required for Shiprocket sync.';
  }
  if (!String(addr.city || '').trim()) return 'Shipping city is required for Shiprocket sync.';
  if (!String(addr.state || '').trim()) return 'Shipping state is required for Shiprocket sync.';
  const cleanPincode = String(addr.pincode || '').trim();
  if (!/^[1-9]\d{5}$/.test(cleanPincode)) {
    return `Valid 6-digit Indian pincode is required (received "${cleanPincode || 'empty'}").`;
  }
  const phoneDigits = String(addr.phone || '').replace(/\D/g, '').slice(-10);
  if (phoneDigits.length !== 10) {
    return 'Valid 10-digit recipient phone number is required for Shiprocket sync.';
  }
  if (!Number.isFinite(Number(order.subtotal)) || !Number.isFinite(Number(order.total))) {
    return 'Order subtotal and total must be valid numbers.';
  }
  return null;
}

/**
 * Executes or evaluates automated fulfillment for a confirmed/paid order.
 */
export async function processOrderFulfillment(
  orderIdOrDoc: string | any,
  options?: {
    actor?: string;
    allowRetryWhenProcessing?: boolean;
    syncMode?: 'auto' | 'live' | 'simulate';
    pickupLocation?: string;
    prefetchedProductsMap?: Map<string, any>;
  }
): Promise<FulfillmentExecutionResult> {
  const actor = options?.actor || 'SYSTEM_AUTO_FULFILLMENT';
  const syncMode = options?.syncMode || 'auto';

  // 1. Resolve order document
  let order: any;
  if (typeof orderIdOrDoc === 'string') {
    const isObjectId = mongoose.Types.ObjectId.isValid(orderIdOrDoc);
    const query = isObjectId
      ? { $or: [{ _id: orderIdOrDoc }, { orderNumber: orderIdOrDoc }] }
      : { orderNumber: orderIdOrDoc };
    order = await OrderModel.findOne(query);
  } else {
    order = orderIdOrDoc;
  }

  if (!order) {
    return {
      success: false,
      status: 'failed',
      message: 'Order not found in database',
    };
  }

  // 2. Cancelled / Refunded safeguard (always enforced)
  if (order.status === 'Cancelled' || order.paymentStatus === 'Refunded') {
    order.fulfillmentStatus = 'cancelled';
    addOrderAuditLog(
      order,
      actor,
      'FULFILLMENT_HALTED',
      `Fulfillment skipped because order status is ${order.status} and payment status is ${order.paymentStatus}.`
    );
    await order.save();
    return {
      success: false,
      status: 'failed',
      message: 'Cancelled or refunded orders cannot be synced to Shiprocket.',
      orderNumber: order.orderNumber,
      updatedOrder: order,
    };
  }

  // 3. Payment eligibility check (never bypassed by manual retry)
  const paymentMethodLower = String(order.paymentMethod || '').toLowerCase();
  const isCod = paymentMethodLower.includes('cash on delivery') || paymentMethodLower.includes('cod');
  const isPaymentVerified =
    order.paymentStatus === 'Paid' ||
    (isCod && order.paymentStatus !== 'Failed' && order.paymentStatus !== 'Refunded');

  if (!isPaymentVerified) {
    order.fulfillmentStatus = 'pending_payment';
    addOrderAuditLog(
      order,
      actor,
      'FULFILLMENT_INELIGIBLE',
      `Order is not eligible for Shiprocket sync yet. Payment status is "${order.paymentStatus}".`
    );
    await order.save();
    return {
      success: false,
      status: 'eligible',
      message: `Cannot sync unpaid order (payment status: "${order.paymentStatus}"). Prepaid orders must be verified Paid first.`,
      orderNumber: order.orderNumber,
      updatedOrder: order,
    };
  }

  // 4. Duplicate prevention (idempotency before any locking or API calls)
  if (order.shiprocketShipmentId) {
    return {
      success: true,
      status: 'already_fulfilled',
      message: `Order already registered in Shiprocket (${order.isDemoLogistics ? 'Simulated ' : ''}Shipment ID: ${order.shiprocketShipmentId}${order.shiprocketOrderId ? `, Order ID: ${order.shiprocketOrderId}` : ''})`,
      orderNumber: order.orderNumber,
      shiprocketShipmentId: order.shiprocketShipmentId,
      shiprocketOrderId: order.shiprocketOrderId,
      awbCode: order.awbCode,
      courierName: order.courierPartner,
      isSimulated: Boolean(order.isDemoLogistics),
      updatedOrder: order,
    };
  }

  // 5. Order & shipping address validation
  const validationError = validateOrderForFulfillment(order);
  if (validationError) {
    order.fulfillmentStatus = 'failed';
    order.shiprocketError = validationError;
    order.lastSyncedAt = new Date();
    addOrderAuditLog(order, actor, 'SHIPROCKET_VALIDATION_ERROR', validationError);
    await order.save();
    return {
      success: false,
      status: 'failed',
      validationFailed: true,
      message: validationError,
      orderNumber: order.orderNumber,
      updatedOrder: order,
    };
  }

  const isTestPayment = shiprocket.isTestOrder(order);
  const useSimulationSync =
    mockShiprocket.isDemoMode() || Boolean(order.isDemoLogistics) || syncMode === 'simulate';

  // Protect live paid orders from accidental simulated fulfillment
  if (syncMode === 'simulate' && !isTestPayment && !mockShiprocket.isDemoMode()) {
    return {
      success: false,
      status: 'failed',
      message: 'Simulated Shiprocket sync is restricted to test/demo orders only. Real customer orders must sync with live Shiprocket.',
      orderNumber: order.orderNumber,
      updatedOrder: order,
    };
  }

  // 6. Test-order & live configuration gates before calling Shiprocket
  if (!useSimulationSync) {
    if (
      isTestPayment &&
      shiprocket.config.env === 'production' &&
      !shiprocket.isTestOrderSyncEnabled(order.orderNumber)
    ) {
      order.fulfillmentStatus = 'held';
      addOrderAuditLog(
        order,
        actor,
        'TEST_ORDER_SYNC_HELD',
        'Test/demo order held from live Shiprocket production sync for safety. Use "Run Safe Test Sync" for non-production validation or authorize explicitly via SHIPROCKET_TEST_ORDER_SYNC_ENABLED=true.'
      );
      await order.save();
      return {
        success: false,
        status: 'held',
        testOrderHeld: true,
        message:
          'Test order held from live Shiprocket production operations by default. Use "Run Safe Test Sync" to test synchronization safely, or authorize test sync via configuration.',
        orderNumber: order.orderNumber,
        updatedOrder: order,
      };
    }

    if (!shiprocket.isOrderCreationEnabled()) {
      order.fulfillmentStatus = 'held';
      addOrderAuditLog(
        order,
        actor,
        'FULFILLMENT_ELIGIBILITY_CONFIRMED',
        `Verified payment received (Status: ${order.paymentStatus}, Method: ${order.paymentMethod}).`
      );
      addOrderAuditLog(
        order,
        actor,
        'ORDER_SYNC_HELD',
        'Shiprocket order synchronization is currently disabled (SHIPROCKET_ORDER_CREATION_ENABLED=false).'
      );
      await order.save();
      return {
        success: false,
        status: 'held',
        orderCreationDisabled: true,
        message:
          'Order creation is disabled in configuration (SHIPROCKET_ORDER_CREATION_ENABLED=false on backend).',
        orderNumber: order.orderNumber,
        updatedOrder: order,
      };
    }
  }

  // 7. Atomic concurrency claim (prevents duplicate Shiprocket orders across simultaneous requests/clicks)
  if (order._id) {
    const staleProcessingCutoff = new Date(Date.now() - 15_000);
    const lockFilter: Record<string, any> = {
      _id: order._id,
      $or: [{ shiprocketShipmentId: null }, { shiprocketShipmentId: { $exists: false } }],
      ...(options?.allowRetryWhenProcessing
        ? {
            $and: [
              {
                $or: [
                  { fulfillmentStatus: { $ne: 'processing' } },
                  { updatedAt: { $lt: staleProcessingCutoff } },
                ],
              },
            ],
          }
        : { fulfillmentStatus: { $ne: 'processing' } }),
    };

    const claimed = await OrderModel.findOneAndUpdate(
      lockFilter,
      {
        $set: { fulfillmentStatus: 'processing' },
        $push: {
          auditLogs: {
            $each: [
              {
                timestamp: new Date().toISOString(),
                actor,
                action: 'FULFILLMENT_ELIGIBILITY_CONFIRMED',
                message: `Verified payment received (Status: ${order.paymentStatus}, Method: ${order.paymentMethod}). Order confirmed eligible for ${useSimulationSync ? 'safe simulated' : 'Shiprocket New Orders'} sync.`,
              },
              {
                timestamp: new Date().toISOString(),
                actor,
                action: 'FULFILLMENT_PROCESSING',
                message: useSimulationSync
                  ? 'Executing safe simulated Shiprocket order synchronization for test validation.'
                  : 'Executing logistics synchronization: pushing order details to Shiprocket New Orders.',
              },
            ],
          },
        },
      },
      { returnDocument: 'after' }
    );
    if (!claimed) {
      const latest = await OrderModel.findById(order._id);
      if (latest?.shiprocketShipmentId) {
        return {
          success: true,
          status: 'already_fulfilled',
          message: `Order already registered in Shiprocket (Shipment ID: ${latest.shiprocketShipmentId}${latest.shiprocketOrderId ? `, Order ID: ${latest.shiprocketOrderId}` : ''})`,
          orderNumber: latest.orderNumber,
          shiprocketShipmentId: latest.shiprocketShipmentId,
          shiprocketOrderId: latest.shiprocketOrderId,
          isSimulated: Boolean(latest.isDemoLogistics),
          updatedOrder: latest,
        };
      }
      return {
        success: false,
        status: 'failed',
        message: 'Shiprocket synchronization is already in progress for this order. Please wait a few seconds and refresh.',
        orderNumber: order.orderNumber,
        updatedOrder: latest || order,
      };
    }
    order = claimed;
  } else {
    order.fulfillmentStatus = 'processing';
    addOrderAuditLog(
      order,
      actor,
      'FULFILLMENT_PROCESSING',
      'Executing logistics synchronization: pushing order details to Shiprocket New Orders.'
    );
  }

  // 8. Safe Simulated Test Sync Execution (zero real Shiprocket courier requests)
  if (useSimulationSync) {
    try {
      const simShipment = await mockShiprocket.createShipment(order);
      order.shiprocketOrderId = String(simShipment.orderId);
      order.shiprocketShipmentId = Number(simShipment.shipmentId);
      order.shiprocketStatus = simShipment.status || 'NEW';
      order.shiprocketStatusCode = simShipment.statusCode || 1;
      order.pickupLocation = 'Varanasi Atelier (Simulated Test)';
      if (!['Delivered', 'Returned', 'Cancelled'].includes(order.status)) {
        order.status = 'Order Received';
      }
      order.fulfillmentStatus = 'processing';
      order.isDemoLogistics = true;
      order.shiprocketError = '';
      order.lastSyncedAt = new Date();

      addOrderAuditLog(
        order,
        actor,
        'SAFE_TEST_SHIPROCKET_SYNCED',
        `Safe simulated Shiprocket sync completed (no live courier order created). Simulated Order ID: ${simShipment.orderId}, Shipment ID: ${simShipment.shipmentId}.`
      );
      await order.save();

      return {
        success: true,
        status: 'fulfilled',
        isSimulated: true,
        message: `Safe test synchronization succeeded (Simulated Shipment ID: ${simShipment.shipmentId}, Order ID: ${simShipment.orderId}). No real courier order was created.`,
        orderNumber: order.orderNumber,
        shiprocketShipmentId: Number(simShipment.shipmentId),
        shiprocketOrderId: String(simShipment.orderId),
        updatedOrder: order,
      };
    } catch (simErr: any) {
      order.fulfillmentStatus = 'failed';
      order.shiprocketError = simErr.message || 'Safe test simulation failed';
      order.lastSyncedAt = new Date();
      addOrderAuditLog(order, actor, 'SHIPROCKET_SYNC_ERROR', order.shiprocketError);
      await order.save();
      return {
        success: false,
        status: 'failed',
        message: order.shiprocketError,
        orderNumber: order.orderNumber,
        updatedOrder: order,
      };
    }
  }

  try {
    // Determine registered pickup location
    const pickupDetails = await shiprocket.getPrimaryPickupDetails();
    const selectedPickupLocation =
      options?.pickupLocation || order.pickupLocation || pickupDetails.nickname || 'warehouse';

    // Batch-resolve product dimensions & SKUs once if not pre-fetched
    let productsByKey = options?.prefetchedProductsMap;
    if (!productsByKey) {
      productsByKey = new Map<string, any>();
      const objectIds = order.items
        .map((i: any) => String(i.productId || ''))
        .filter((id: string) => mongoose.Types.ObjectId.isValid(id));
      const slugs = order.items
        .map((i: any) => String(i.slug || ''))
        .filter(Boolean);

      if (objectIds.length > 0 || slugs.length > 0) {
        const orFilters: any[] = [];
        if (objectIds.length > 0) orFilters.push({ _id: { $in: objectIds } });
        if (slugs.length > 0) orFilters.push({ slug: { $in: slugs } });
        const docs = await ProductModel.find({ $or: orFilters })
          .select('_id slug sku dimensions')
          .lean();
        for (const doc of docs) {
          productsByKey.set(String((doc as any)._id), doc);
          if ((doc as any).slug) productsByKey.set(String((doc as any).slug), doc);
        }
      }
    }

    // Parse product dimensions and weight
    let totalWeight = 0;
    let maxLength = 35;
    let maxBreadth = 28;
    let maxHeight = 12;
    const shipmentItems: any[] = [];

    for (const item of order.items) {
      const prod =
        (item.productId ? productsByKey.get(String(item.productId)) : null) ||
        (item.slug ? productsByKey.get(String(item.slug)) : null) ||
        null;

      const dims = shiprocket.parseProductDimensions(prod?.dimensions || (item as any).dimensions);
      const itemWeight = (item as any).weight || dims.weight;
      totalWeight += itemWeight * item.quantity;
      maxLength = Math.max(maxLength, (item as any).dimensions?.length || dims.length);
      maxBreadth = Math.max(maxBreadth, (item as any).dimensions?.breadth || dims.breadth);
      maxHeight = Math.max(maxHeight, (item as any).dimensions?.height || dims.height);

      const resolvedSku = prod?.sku || item.slug || 'ITEM';

      shipmentItems.push({
        name: item.name,
        sku: resolvedSku,
        units: item.quantity,
        sellingPrice: item.price,
        discount: 0,
        tax: 0,
        hsn: 4202, // 4202 = Handbags, leather cases
      });
    }

    const fullName = order.shippingAddress?.fullName || 'Customer';
    const nameParts = fullName.trim().split(' ');
    const firstName = nameParts[0] || 'Valued';
    const lastName = nameParts.slice(1).join(' ') || 'Customer';

    const isTestPaymentOrder = shiprocket.isTestOrder(order);

    // Create order in Shiprocket (Places order under New Orders with Ship Now option)
    const shipmentResult = await shiprocket.createShipment({
      orderNumber: order.orderNumber,
      orderDate: order.date || new Date().toISOString(),
      pickupLocation: selectedPickupLocation,
      customerName: firstName,
      customerLastName: lastName,
      addressLine1: order.shippingAddress.addressLine1,
      addressLine2: order.shippingAddress.addressLine2 || '',
      city: order.shippingAddress.city,
      state: order.shippingAddress.state,
      pincode: order.shippingAddress.pincode,
      phone: order.shippingAddress.phone,
      email: order.customerEmail || 'orders@zimorworld.com',
      items: shipmentItems,
      paymentMethod: isCod ? 'COD' : 'Prepaid',
      subtotal: order.subtotal,
      shippingCharges: order.shippingFee || 0,
      discount: order.discount || 0,
      total: order.total,
      length: maxLength,
      breadth: maxBreadth,
      height: maxHeight,
      weight: Math.max(0.5, totalWeight),
      isTestOrder: isTestPaymentOrder,
    });

    order.shiprocketOrderId = String(shipmentResult.orderId);
    order.shiprocketShipmentId = Number(shipmentResult.shipmentId);
    order.shiprocketStatus = shipmentResult.status || 'NEW';
    order.shiprocketStatusCode = shipmentResult.statusCode || 1;
    order.pickupLocation = selectedPickupLocation;
    if (!['Delivered', 'Returned', 'Cancelled'].includes(order.status)) {
      order.status = 'Order Received';
    }
    order.fulfillmentStatus = 'processing';
    order.isDemoLogistics = false;
    order.shiprocketError = '';
    order.lastSyncedAt = new Date();

    addOrderAuditLog(
      order,
      actor,
      'SHIPROCKET_ORDER_SYNCED',
      `Order details successfully pushed to Shiprocket ${shiprocket.config.env} account. Shiprocket Order ID: ${shipmentResult.orderId}, Shipment ID: ${shipmentResult.shipmentId}. Order sits in "NEW" status in Shiprocket Dashboard with "Ship Now" available for manual processing.${isTestPaymentOrder ? ' [MARKED AS TEST ORDER]' : ''}`
    );

    // Keep all shipment-related operations disabled until manually approved:
    // Do NOT automatically click Ship Now, assign AWB, book a courier, schedule pickup, or generate shipping labels.
    await order.save();

    return {
      success: true,
      status: 'fulfilled',
      message: `Order successfully pushed to Shiprocket (Order ID: ${shipmentResult.orderId}, Shipment ID: ${shipmentResult.shipmentId}). Available under New Orders with 'Ship Now' option.${isTestPaymentOrder ? ' (Marked as TEST ORDER)' : ''}`,
      orderNumber: order.orderNumber,
      shiprocketShipmentId: Number(shipmentResult.shipmentId),
      shiprocketOrderId: String(shipmentResult.orderId),
      updatedOrder: order,
    };
  } catch (fulfillmentErr: any) {
    order.fulfillmentStatus = 'failed';
    order.shiprocketError = fulfillmentErr.message || 'Shiprocket synchronization failed';
    order.lastSyncedAt = new Date();

    addOrderAuditLog(
      order,
      actor,
      'SHIPROCKET_SYNC_ERROR',
      `Failed to push order to Shiprocket: ${order.shiprocketError}`
    );
    await order.save();

    return {
      success: false,
      status: 'failed',
      message: order.shiprocketError,
      orderNumber: order.orderNumber,
      updatedOrder: order,
    };
  }
}
