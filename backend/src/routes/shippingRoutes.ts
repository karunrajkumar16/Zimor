import { Router } from 'express';
import {
  getConnectionStatus,
  checkServiceability,
  createShipmentForOrder,
  assignAwbForOrder,
  generateLabelForOrder,
  trackOrderShipment,
  cancelShipmentForOrder,
  retryFulfillmentForOrder,
  advanceDemoMilestone,
  renderDemoShippingLabel,
  handleShiprocketWebhook,
} from '../controllers/shippingController.js';
import { requireAdminAuth, authenticateCustomerOrAdmin } from '../middleware/auth.js';
import { createRateLimitMiddleware } from '../auth/rateLimiter.js';

const router = Router();

const serviceabilityLimiter = createRateLimitMiddleware({
  prefix: 'shipping_serviceability',
  maxRequests: 45,
  windowMs: 15 * 60 * 1000,
  message: 'Too many pincode serviceability checks. Please wait a moment.',
});

// Shiprocket Logistics APIs
router.get('/status', requireAdminAuth, getConnectionStatus);
router.post('/serviceability', serviceabilityLimiter, checkServiceability);
router.post('/orders/:orderId/shipment', requireAdminAuth, createShipmentForOrder);
router.post('/orders/:orderId/awb', requireAdminAuth, assignAwbForOrder);
router.post('/orders/:orderId/label', requireAdminAuth, generateLabelForOrder);
router.get('/orders/:orderId/track', authenticateCustomerOrAdmin, trackOrderShipment);
router.post('/orders/:orderId/cancel', requireAdminAuth, cancelShipmentForOrder);
router.post('/orders/:orderId/retry-fulfillment', requireAdminAuth, retryFulfillmentForOrder);
router.post('/orders/:orderId/demo-advance', requireAdminAuth, advanceDemoMilestone);
router.get('/demo-label/:shipmentId', requireAdminAuth, renderDemoShippingLabel);

// Shiprocket Inbound Webhook (URL does NOT contain restricted keywords)
router.post('/webhook', handleShiprocketWebhook);

export default router;
