import { Router } from 'express';
import {
  getOrders,
  getOrderById,
  trackOrder,
  createOrder,
  updateOrderStatus,
  cancelOrder,
  downloadOrderInvoice,
  requestOrderReturn,
  reviewReturnRequest,
  processOrderRefund,
  inspectAndRestockReturnedOrder,
  releaseQuarantinedItem,
} from '../controllers/orderController.js';
import { requireAdminAuth, authenticateCustomerOrAdmin } from '../middleware/auth.js';
import { createRateLimitMiddleware } from '../auth/rateLimiter.js';

const router = Router();

const orderCreateLimiter = createRateLimitMiddleware({
  prefix: 'order_create',
  maxRequests: 20,
  windowMs: 15 * 60 * 1000,
  message: 'Too many checkout order attempts. Please wait a few minutes.',
});

const orderTrackLimiter = createRateLimitMiddleware({
  prefix: 'order_track',
  maxRequests: 30,
  windowMs: 15 * 60 * 1000,
  message: 'Too many order lookup requests. Please wait a moment.',
});

router.get('/track', orderTrackLimiter, trackOrder);
router.get('/', requireAdminAuth, getOrders);
router.get('/:orderNumber/invoice', authenticateCustomerOrAdmin, downloadOrderInvoice);
router.post('/:orderNumber/cancel', requireAdminAuth, cancelOrder);
router.post('/:orderNumber/return-request', authenticateCustomerOrAdmin, requestOrderReturn);
router.post('/:orderNumber/return-decision', requireAdminAuth, reviewReturnRequest);
router.post('/:orderNumber/return-inspection', requireAdminAuth, inspectAndRestockReturnedOrder);
router.post('/:orderNumber/quarantine-release', requireAdminAuth, releaseQuarantinedItem);
router.post('/:orderNumber/refund', requireAdminAuth, processOrderRefund);
router.get('/:id', authenticateCustomerOrAdmin, getOrderById);
router.post('/', orderCreateLimiter, createOrder);
router.patch('/:id', requireAdminAuth, updateOrderStatus);

export default router;
