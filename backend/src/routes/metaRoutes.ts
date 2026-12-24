import { Router } from 'express';
import { trackMetaClientEvent } from '../controllers/metaController.js';
import { createRateLimitMiddleware } from '../auth/rateLimiter.js';

const router = Router();

const metaEventLimiter = createRateLimitMiddleware({
  prefix: 'meta_events',
  maxRequests: 90,
  windowMs: 5 * 60 * 1000,
  message: 'Event tracking rate limit exceeded.',
});

router.post('/events', metaEventLimiter, trackMetaClientEvent);

export default router;
