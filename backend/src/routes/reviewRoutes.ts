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
import { upload } from '../middleware/upload.js';

const router = Router();

const privateNoStore = (_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  next();
};

const handleMulterReviewUpload = (req: Request, res: Response, next: NextFunction) => {
  upload.single('photo')(req, res, (err: any) => {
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
router.post('/upload-photo', privateNoStore, handleMulterReviewUpload, uploadReviewPhoto);
router.post('/cleanup-photos', privateNoStore, cleanupReviewPhotosHandler);
router.post('/', privateNoStore, createReview);

// Protected admin management endpoints
router.get('/admin', privateNoStore, requireAdminAuth, getAdminReviews);
router.get('/admin/:id', privateNoStore, requireAdminAuth, getAdminReviewById);
router.delete('/admin/:id', privateNoStore, requireAdminAuth, deleteAdminReview);

export default router;
