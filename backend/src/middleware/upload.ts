import multer from 'multer';

// Use memory storage for buffer access in Cloudinary & Local media providers
const storage = multer.memoryStorage();

export const upload = multer({
  storage,
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB max for admin visual media videos & high-res banners
  },
});

const ALLOWED_REVIEW_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

// Strict 5MB limit and image MIME check for customer review photo uploads
export const reviewUpload = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const mime = (file.mimetype || '').toLowerCase();
    if (!ALLOWED_REVIEW_MIMES.has(mime)) {
      return cb(new Error('Invalid image format. Only JPG, JPEG, PNG, and WebP photos are allowed.'));
    }
    cb(null, true);
  },
});
