import { Router } from 'express';
import { config } from '../config/index.js';
import productRoutes from './productRoutes.js';
import categoryRoutes from './categoryRoutes.js';
import orderRoutes from './orderRoutes.js';
import customerRoutes from './customerRoutes.js';
import paymentRoutes from './paymentRoutes.js';
import mediaRoutes from './mediaRoutes.js';
import contentRoutes from './contentRoutes.js';
import authRoutes from './authRoutes.js';
import adminRoutes from './adminRoutes.js';
import reviewRoutes from './reviewRoutes.js';
import shippingRoutes from './shippingRoutes.js';
import aboutMediaRoutes from './aboutMediaRoutes.js';
import visualMediaRoutes from './visualMediaRoutes.js';
import promotionRoutes from './promotionRoutes.js';
import metaRoutes from './metaRoutes.js';
import { getHomepageMedia } from '../controllers/visualMediaController.js';
import { getStorefrontHome, getStorefrontProductPage } from '../controllers/storefrontController.js';
import { validatePromotion } from '../controllers/promotionController.js';
import { createRateLimitMiddleware } from '../auth/rateLimiter.js';

const apiRouter = Router();

const checkoutPromoLimiter = createRateLimitMiddleware({
  prefix: 'promo_validate',
  maxRequests: 30,
  windowMs: 15 * 60 * 1000,
  message: 'Too many promo code attempts. Please wait a few minutes.',
});

// Enforce private no-store/no-cache on all customer-specific, transactional, and admin routes
const privateNoStore = (req: any, res: any, next: any) => {
  // Keep /auth/customer/me as `private, no-cache` so Chrome bfcache still works on storefront
  if (req.originalUrl?.includes('/auth/customer/me')) {
    res.setHeader('Cache-Control', 'private, no-cache');
  } else {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  }
  next();
};

apiRouter.use('/products', productRoutes);
apiRouter.use('/categories', categoryRoutes);
apiRouter.get('/storefront/home', getStorefrontHome);
apiRouter.get('/storefront/product/:slug', getStorefrontProductPage);
apiRouter.use('/orders', privateNoStore, orderRoutes);
apiRouter.use('/customers', privateNoStore, customerRoutes);
apiRouter.post('/checkout/validate-promo', privateNoStore, checkoutPromoLimiter, validatePromotion);
apiRouter.use('/promotions', privateNoStore, promotionRoutes);
apiRouter.use('/checkout', privateNoStore, paymentRoutes);
apiRouter.use('/payments', privateNoStore, paymentRoutes);
apiRouter.use('/shipping', privateNoStore, shippingRoutes);
apiRouter.use('/media', mediaRoutes);
apiRouter.use('/content', contentRoutes);
apiRouter.use('/about-media', aboutMediaRoutes);
apiRouter.use('/visual-media', visualMediaRoutes);
apiRouter.get('/homepage-media', getHomepageMedia);
apiRouter.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'Zimor Luxury Backend API',
    providers: {
      database: config.useMockDb ? 'json' : 'mongodb',
      media: config.useMockMedia ? 'local' : 'cloudinary',
      payment: config.useMockPayment ? 'mock' : 'razorpay',
    },
    timestamp: new Date().toISOString(),
  });
});
apiRouter.use('/reviews', reviewRoutes);
apiRouter.use('/meta', privateNoStore, metaRoutes);
apiRouter.use('/auth', privateNoStore, authRoutes);
apiRouter.use('/admin', privateNoStore, adminRoutes);

export default apiRouter;
