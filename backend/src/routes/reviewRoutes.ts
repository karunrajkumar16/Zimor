import { Router, Request, Response, NextFunction } from 'express';
import {
  getReviews,
  getProductReviewStatsHandler,
  uploadReviewPhoto,
  cleanupReviewPhotosHandler,
  createReview,
  getAdminReviews,
  getAdminReviewById,
  deleteAdminReview,
} from '../controllers/reviewController.js';
import { requireAdminAuth } from '../middleware/auth.js';
import { reviewUpload } from '../middleware/upload.js';
import { createRateLimitMiddleware } from '../auth/rateLimiter.js';

const router = Router();

const reviewUploadLimiter = createRateLimitMiddleware({
  prefix: 'review_upload',
  maxRequests: 15,
  windowMs: 15 * 60 * 1000,
  message: 'Too many review photo uploads. Please wait a few minutes.',
});

const reviewSubmitLimiter = createRateLimitMiddleware({
  prefix: 'review_submit',
  maxRequests: 10,
  windowMs: 15 * 60 * 1000,
  message: 'Too many review submissions. Please wait a few minutes.',
});

const reviewCleanupLimiter = createRateLimitMiddleware({
  prefix: 'review_cleanup',
  maxRequests: 20,
  windowMs: 15 * 60 * 1000,
  message: 'Too many cleanup requests. Please wait a moment.',
});

const privateNoStore = (_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  next();
};

const handleMulterReviewUpload = (req: Request, res: Response, next: NextFunction) => {
  reviewUpload.single('photo')(req, res, (err: any) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'Image exceeds the 5MB maximum file size limit.' });
      }
      return res.status(400).json({ error: err.message || 'Failed to process uploaded image.' });
    }
    return next();
  });
};

// Public storefront endpoints
router.get('/', getReviews);
router.get('/stats', getProductReviewStatsHandler);
router.post('/upload-photo', privateNoStore, reviewUploadLimiter, handleMulterReviewUpload, uploadReviewPhoto);
router.post('/cleanup-photos', privateNoStore, reviewCleanupLimiter, cleanupReviewPhotosHandler);
router.post('/', privateNoStore, reviewSubmitLimiter, createReview);

// Protected admin management endpoints
router.get('/admin', privateNoStore, requireAdminAuth, getAdminReviews);
router.get('/admin/:id', privateNoStore, requireAdminAuth, getAdminReviewById);
router.delete('/admin/:id', privateNoStore, requireAdminAuth, deleteAdminReview);

export default router;
