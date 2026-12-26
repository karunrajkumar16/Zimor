import { Request, Response } from 'express';
import path from 'path';
import { getDatabaseProvider } from '../db/index.js';
import { connectToDatabase } from '../db/mongodb.js';
import { config } from '../config/index.js';
import { ReviewModel } from '../db/models/Review.js';
import { OrderModel } from '../db/models/Order.js';
import { ProductModel } from '../db/models/Product.js';
import { getMediaProvider } from '../media/index.js';
import { setPublicCacheHeaders } from '../utils/cacheHeaders.js';
import {
  verifyCustomerSessionToken,
  CUSTOMER_COOKIE_NAME,
} from '../auth/index.js';
import { AuthenticatedRequest } from '../middleware/auth.js';
import { createNotification } from '../services/notificationService.js';
import {
  UNMIGRATED_REVIEW_FILTER,
  computeReviewStatsFromList,
  reconcileLegacyReviewsAndProductRatings,
  syncProductReviewStats,
} from '../utils/reviewReconciliation.js';
import { isAllowedStorefrontMediaUrl, toPublicMediaUrl } from '../utils/mediaUrl.js';
import type { ReviewMediaItem } from '../types/index.js';

const MAX_REVIEW_PHOTO_BYTES = 5 * 1024 * 1024; // 5MB per photo
const MAX_REVIEW_PHOTOS = 5;

let legacyMigrationPromise: Promise<void> | null = null;

async function ensureLegacyReviewsMigratedOnce() {
  if (config.useMockDb) return;
  if (!legacyMigrationPromise) {
    legacyMigrationPromise = (async () => {
      try {
        await connectToDatabase();
        const hasMissingStatus = await ReviewModel.exists(UNMIGRATED_REVIEW_FILTER);
        if (hasMissingStatus) {
          await reconcileLegacyReviewsAndProductRatings();
        }
      } catch (err) {
        legacyMigrationPromise = null;
        console.error('[Review Migration Check Error]', err);
      }
    })();
  }
  await legacyMigrationPromise;
}

function resolveOptionalCustomer(req: Request): {
  id: string;
  email: string;
  name: string;
  avatar?: string;
} | null {
  try {
    let customerToken = req.cookies?.[CUSTOMER_COOKIE_NAME];
    if (!customerToken && req.headers.authorization?.startsWith('Bearer ')) {
      customerToken = req.headers.authorization.split(' ')[1];
    }
    if (!customerToken && req.headers['x-customer-token']) {
      customerToken = req.headers['x-customer-token'] as string;
    }
    if (!customerToken) return null;
    const session = verifyCustomerSessionToken(customerToken);
    if (!session) return null;
    return {
      id: session.id,
      email: session.email,
      name: session.name,
      avatar: session.avatar,
    };
  } catch {
    return null;
  }
}

function detectImageFormat(buffer: Buffer): { mimeType: string; format: 'jpeg' | 'png' | 'webp' } | null {
  if (!buffer || buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', format: 'jpeg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return { mimeType: 'image/png', format: 'png' };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', format: 'webp' };
  }

  return null;
}

function isAllowedReviewMediaUrl(url: string): boolean {
  return isAllowedStorefrontMediaUrl(url);
}

async function cleanupUnreferencedReviewPhotos(publicIds: string[]): Promise<number> {
  const uniqueIds = Array.from(
    new Set(
      publicIds.filter(
        (pid): pid is string =>
          typeof pid === 'string' && pid.trim().startsWith('zimor/reviews/')
      )
    )
  );
  if (uniqueIds.length === 0) return 0;

  const mediaProvider = getMediaProvider();
  const referencedIds = new Set<string>();

  if (!config.useMockDb) {
    await connectToDatabase();
    const [usedInReviews, usedInProducts] = await Promise.all([
      ReviewModel.distinct('media.publicId', { 'media.publicId': { $in: uniqueIds } }),
      ProductModel.distinct('images.publicId', { 'images.publicId': { $in: uniqueIds } }),
    ]);
    for (const id of usedInReviews) referencedIds.add(String(id));
    for (const id of usedInProducts) referencedIds.add(String(id));
  }

  const unreferencedIds = uniqueIds.filter((pid) => !referencedIds.has(pid));
  const results = await Promise.allSettled(
    unreferencedIds.map(async (pid) => {
      await mediaProvider.delete(pid);
      return pid;
    })
  );

  let deletedCount = 0;
  results.forEach((res, idx) => {
    if (res.status === 'fulfilled') {
      deletedCount += 1;
    } else {
      console.error(`[Review Photo Cleanup] Failed for ${unreferencedIds[idx]}:`, res.reason);
    }
  });

  return deletedCount;
}

export function sanitizePublicReview(review: any) {
  const {
    customerEmail: _email,
    moderationNote: _note,
    moderatedBy: _moderatedBy,
    moderatedAt: _moderatedAt,
    orderId: _orderId,
    customerId: _customerId,
    ...publicFields
  } = review;
  return publicFields;
}

// ==========================================
// PUBLIC ENDPOINTS
// ==========================================

export async function getReviews(req: Request, res: Response) {
  try {
    const slug = ((req.query.slug as string) || '').trim();
    const db = await getDatabaseProvider();
    const reviews = await db.getReviewsBySlug(slug);
    const stats = slug ? computeReviewStatsFromList(reviews) : undefined;

    setPublicCacheHeaders(req, res, 30, 120);
    return res.json({
      reviews: reviews.map(sanitizePublicReview),
      ...(stats ? { stats } : {}),
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch reviews' });
  }
}

export async function getProductReviewStatsHandler(req: Request, res: Response) {
  try {
    const slug = ((req.query.slug as string) || '').trim();
    if (!slug) {
      return res.status(400).json({ error: 'Product slug is required' });
    }
    const db = await getDatabaseProvider();
    const stats = await db.getProductReviewStats(slug);
    setPublicCacheHeaders(req, res, 30, 120);
    return res.json({ stats });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch review statistics' });
  }
}

export async function uploadReviewPhoto(req: Request, res: Response) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ error: 'No image file provided.' });
    }

    if (file.size > MAX_REVIEW_PHOTO_BYTES) {
      return res.status(400).json({
        error: 'Image exceeds the 5MB maximum file size limit.',
      });
    }

    const detected = detectImageFormat(file.buffer);
    if (!detected) {
      return res.status(400).json({
        error: 'Invalid image format. Only JPG, JPEG, PNG, and WebP photos are allowed.',
      });
    }

    const mediaProvider = getMediaProvider();
    const rawOriginal = String(file.originalname || `review-photo.${detected.format}`);
    const safeFilename = path
      .basename(rawOriginal)
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 80) || `review-photo.${detected.format}`;

    const uploaded = await mediaProvider.upload(file.buffer, {
      filename: safeFilename,
      mimeType: detected.mimeType,
      folder: 'zimor/reviews',
      alt: 'Customer review photo',
    });

    const db = await getDatabaseProvider();
    await db
      .createMediaItem({
        filename: uploaded.filename,
        originalName: safeFilename,
        url: uploaded.url,
        publicId: uploaded.publicId,
        mimeType: detected.mimeType,
        size: uploaded.size || file.size,
        width: uploaded.width,
        height: uploaded.height,
        folder: 'zimor/reviews',
        alt: 'Customer review photo',
      })
      .catch(() => {});

    return res.status(201).json({
      success: true,
      photo: {
        type: 'photo',
        url: uploaded.url,
        publicId: uploaded.publicId,
        width: uploaded.width,
        height: uploaded.height,
        format: detected.format,
        bytes: uploaded.size || file.size,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to upload review photo' });
  }
}

export async function cleanupReviewPhotosHandler(req: Request, res: Response) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  try {
    const { publicIds } = req.body || {};
    if (!Array.isArray(publicIds) || publicIds.length === 0) {
      return res.json({ success: true, cleaned: 0 });
    }
    const validIds = publicIds
      .filter((id): id is string => typeof id === 'string' && id.trim().startsWith('zimor/reviews/'))
      .slice(0, MAX_REVIEW_PHOTOS);
    if (validIds.length === 0) {
      return res.json({ success: true, cleaned: 0 });
    }
    const cleaned = await cleanupUnreferencedReviewPhotos(validIds);
    return res.json({ success: true, cleaned });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to clean up photos' });
  }
}

export async function createReview(req: Request, res: Response) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  const rawMedia = Array.isArray(req.body?.media) ? req.body.media : [];
  const uploadedPublicIds: string[] = rawMedia
    .map((m: any) => (typeof m?.publicId === 'string' ? m.publicId : ''))
    .filter((pid: string) => pid.startsWith('zimor/reviews/'));

  const abortWithCleanup = async (status: number, errorMsg: string) => {
    if (uploadedPublicIds.length > 0) {
      await cleanupUnreferencedReviewPhotos(uploadedPublicIds);
    }
    return res.status(status).json({ error: errorMsg });
  };

  try {
    const { userName, rating, title, comment, productSlug, userCity, media } = req.body || {};
    const customer = resolveOptionalCustomer(req);

    const cleanSlug = typeof productSlug === 'string' ? productSlug.trim() : '';
    const cleanTitle = typeof title === 'string' ? title.trim() : '';
    const cleanComment = typeof comment === 'string' ? comment.trim() : '';
    const cleanCity = typeof userCity === 'string' && userCity.trim() ? userCity.trim() : 'India';
    const numericRating = Math.round(Number(rating));

    const effectiveName = (
      typeof userName === 'string' && userName.trim() ? userName.trim() : customer?.name || ''
    ).trim();

    if (!cleanSlug) {
      return abortWithCleanup(400, 'Product reference is required.');
    }
    if (!effectiveName || effectiveName.length < 2) {
      return abortWithCleanup(400, 'Please enter your name (at least 2 characters).');
    }
    if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
      return abortWithCleanup(400, 'Rating must be between 1 and 5 stars.');
    }
    if (!cleanTitle || cleanTitle.length < 2 || cleanTitle.length > 160) {
      return abortWithCleanup(400, 'Please enter a review headline (2–160 characters).');
    }
    if (!cleanComment || cleanComment.length < 5 || cleanComment.length > 2000) {
      return abortWithCleanup(400, 'Please write a review description (5–2000 characters).');
    }

    if (Array.isArray(media) && media.length > MAX_REVIEW_PHOTOS) {
      return abortWithCleanup(400, `A maximum of ${MAX_REVIEW_PHOTOS} photos are allowed per review.`);
    }

    const sanitizedMedia: ReviewMediaItem[] = [];
    if (Array.isArray(media)) {
      for (const item of media) {
        if (!item || typeof item.url !== 'string' || !isAllowedReviewMediaUrl(item.url)) {
          return abortWithCleanup(400, 'Invalid review photo URL detected.');
        }
        sanitizedMedia.push({
          type: item.type === 'video' ? 'video' : 'photo',
          url: toPublicMediaUrl(item.url, item.url),
          publicId: typeof item.publicId === 'string' ? item.publicId : undefined,
          caption: typeof item.caption === 'string' ? item.caption.slice(0, 200) : undefined,
          width: typeof item.width === 'number' ? item.width : undefined,
          height: typeof item.height === 'number' ? item.height : undefined,
          format: typeof item.format === 'string' ? item.format : undefined,
          bytes: typeof item.bytes === 'number' ? item.bytes : undefined,
        });
      }
    }

    const db = await getDatabaseProvider();
    const product = await db.getProductBySlug(cleanSlug);
    if (!product) {
      return abortWithCleanup(404, 'Reviewed product could not be found.');
    }

    // Prevent duplicate non-rejected review submissions by the same signed-in customer on the same product
    if (customer && !config.useMockDb) {
      const existingReview = await ReviewModel.findOne({
        productSlug: product.slug,
        status: { $in: ['pending', 'approved'] },
        $or: [
          { customerId: customer.id },
          ...(customer.email ? [{ customerEmail: customer.email.toLowerCase() }] : []),
        ],
      })
        .select('_id status')
        .lean();

      if (existingReview) {
        return abortWithCleanup(409, 'You have already submitted a review for this product.');
      }
    }

    // Authoritative server-side Verified Purchase lookup from real Order records.
    // Never trust client-supplied verifiedPurchase flags.
    let verifiedPurchase = false;
    let orderId: string | undefined = undefined;

    if (customer && !config.useMockDb) {
      const normalizedEmail = customer.email ? customer.email.toLowerCase().trim() : '';

      const matchingOrder = await OrderModel.findOne({
        isDemo: { $ne: true },
        status: {
          $in: [
            'Paid',
            'Processing',
            'Confirmed',
            'Dispatched',
            'In Transit',
            'Shipped',
            'Picked Up',
            'Out for Delivery',
            'Delivered',
          ],
        },
        $and: [
          {
            $or: [
              { customerId: customer.id },
              ...(normalizedEmail ? [{ customerEmail: normalizedEmail }] : []),
            ],
          },
          {
            $or: [{ 'items.slug': product.slug }, { 'items.productId': product.id }],
          },
        ],
      })
        .select('_id')
        .lean();

      if (matchingOrder?._id) {
        verifiedPurchase = true;
        orderId = matchingOrder._id.toString();
      }
    }

    const created = await db.createReview({
      productId: product.id,
      productSlug: product.slug,
      productName: product.name,
      customerId: customer?.id,
      customerEmail: customer?.email?.toLowerCase(),
      orderId,
      userName: effectiveName,
      userCity: cleanCity,
      userAvatar: customer?.avatar || '',
      rating: numericRating,
      title: cleanTitle,
      comment: cleanComment,
      verifiedPurchase,
      status: 'approved',
      date: new Date().toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }),
      media: sanitizedMedia,
      helpfulCount: 0,
    });

    const productStats =
      !config.useMockDb && product.slug
        ? await db.getProductReviewStats(product.slug)
        : undefined;

    createNotification({
      type: 'new_review',
      title: 'New Customer Review Published',
      message: `${effectiveName} published a ${numericRating}-star review for ${product.name}`,
      entityId: created.id,
      entityType: 'review',
      metadata: {
        reviewId: created.id,
        productSlug: product.slug,
        productName: product.name,
        rating: numericRating,
        photoCount: sanitizedMedia.length,
        verifiedPurchase,
      },
      isDemo: false,
    }).catch((err) => console.error('[Notification Trigger Error]', err.message));

    return res.status(201).json({
      review: sanitizePublicReview(created),
      ...(productStats ? { productStats } : {}),
      message: 'Thank you for your review! Your review has been published.',
    });
  } catch (err: any) {
    if (uploadedPublicIds.length > 0) {
      await cleanupUnreferencedReviewPhotos(uploadedPublicIds);
    }
    return res.status(500).json({ error: err.message || 'Failed to submit review' });
  }
}

// ==========================================
// ADMIN REVIEW MANAGEMENT ENDPOINTS (requireAdminAuth)
// ==========================================

export async function getAdminReviews(req: AuthenticatedRequest, res: Response) {
  try {
    await ensureLegacyReviewsMigratedOnce();

    const search = typeof req.query.search === 'string' ? req.query.search : '';
    const productSlug = typeof req.query.productSlug === 'string' ? req.query.productSlug.trim() : 'all';
    const status = typeof req.query.status === 'string' ? req.query.status.toLowerCase() : 'all';
    const ratingParam = req.query.rating ? Number(req.query.rating) : undefined;
    const rating =
      ratingParam && Number.isInteger(ratingParam) && ratingParam >= 1 && ratingParam <= 5
        ? ratingParam
        : undefined;
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'newest';
    const page = Math.max(1, parseInt((req.query.page as string) || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt((req.query.limit as string) || '20', 10) || 20));

    const db = await getDatabaseProvider();
    const result = await db.getAdminReviews({ search, productSlug, status, rating, sort, page, limit });

    return res.json({
      success: true,
      ...result,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch admin reviews' });
  }
}

export async function getAdminReviewById(req: AuthenticatedRequest, res: Response) {
  try {
    const db = await getDatabaseProvider();
    const review = await db.getReviewById(req.params.id);
    if (!review) {
      return res.status(404).json({ error: 'Review not found' });
    }
    return res.json({ success: true, review });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch review details' });
  }
}

export async function deleteAdminReview(req: AuthenticatedRequest, res: Response) {
  try {
    const db = await getDatabaseProvider();
    const deleted = await db.deleteReview(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Review not found' });
    }

    // Delete any dedicated customer review photos from Cloudinary (zimor/reviews/* only)
    const reviewPublicIds = (deleted.media || [])
      .map((m) => m.publicId)
      .filter((pid): pid is string => typeof pid === 'string' && pid.startsWith('zimor/reviews/'));

    let deletedPhotos = 0;
    if (reviewPublicIds.length > 0) {
      deletedPhotos = await cleanupUnreferencedReviewPhotos(reviewPublicIds);
    }

    const productStats =
      !config.useMockDb && deleted.productSlug
        ? await syncProductReviewStats(deleted.productSlug)
        : deleted.productSlug
          ? await db.getProductReviewStats(deleted.productSlug)
          : null;

    return res.json({
      success: true,
      message: 'Review permanently deleted',
      productSlug: deleted.productSlug,
      review: deleted,
      deletedPhotos,
      productStats,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to delete review' });
  }
}
