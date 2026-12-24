import { Router } from 'express';
import {
  createPaymentOrder,
  verifyPayment,
  handleWebhook,
  getPayments,
  getPaymentConfig,
} from '../controllers/paymentController.js';
import { requireAdminAuth } from '../middleware/auth.js';
import { createRateLimitMiddleware } from '../auth/rateLimiter.js';

const router = Router();

const paymentFlowLimiter = createRateLimitMiddleware({
  prefix: 'payment_flow',
  maxRequests: 25,
  windowMs: 15 * 60 * 1000,
  message: 'Too many payment requests. Please wait a few minutes.',
});

router.get('/config', getPaymentConfig);
router.post('/create', paymentFlowLimiter, createPaymentOrder);
router.post('/create-payment', paymentFlowLimiter, createPaymentOrder);
router.post('/verify', paymentFlowLimiter, verifyPayment);
router.post('/verify-payment', paymentFlowLimiter, verifyPayment);
router.post('/webhook', handleWebhook);
router.get('/', requireAdminAuth, getPayments);

export default router;
