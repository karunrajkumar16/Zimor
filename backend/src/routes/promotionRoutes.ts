// backend/src/routes/promotionRoutes.ts
import { Router } from 'express';
import {
  validatePromotion,
  getPromotions,
  createOrUpdatePromotion,
} from '../controllers/promotionController.js';
import { requireAdminAuth } from '../middleware/auth.js';
import { createRateLimitMiddleware } from '../auth/rateLimiter.js';

const router = Router();

const promoLimiter = createRateLimitMiddleware({
  prefix: 'promo_validate',
  maxRequests: 30,
  windowMs: 15 * 60 * 1000,
  message: 'Too many promo code attempts. Please wait a few minutes.',
});

// Public validation endpoint for checkout
router.post('/validate', promoLimiter, validatePromotion);

// Administrative management endpoints
router.get('/', requireAdminAuth, getPromotions);
router.post('/', requireAdminAuth, createOrUpdatePromotion);

export default router;
