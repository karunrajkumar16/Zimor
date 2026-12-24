import { connectToDatabase } from '../db/mongodb.js';
import { ReviewModel } from '../db/models/Review.js';
import { ProductModel } from '../db/models/Product.js';
import { readCache } from './readCache.js';
import type { ReviewRatingDistribution, ReviewStatsSummary } from '../types/index.js';

export const UNMIGRATED_REVIEW_FILTER = {
  $or: [
    { status: { $nin: ['approved', 'rejected'] as any } },
    { status: 'pending' as any },
  ],
};

export function computeReviewStatsFromList(
  reviews: Array<{ rating?: number }>
): ReviewStatsSummary {
  const distribution: ReviewRatingDistribution = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  let sum = 0;
  let validCount = 0;

  for (const r of reviews) {
    const rating = Math.round(Number(r.rating || 0));
    if (rating >= 1 && rating <= 5) {
      distribution[rating as 1 | 2 | 3 | 4 | 5] += 1;
      sum += rating;
      validCount += 1;
    }
  }

  return {
    averageRating: validCount > 0 ? Number((sum / validCount).toFixed(1)) : 0,
    numReviews: validCount,
    distribution,
  };
}

export async function syncProductReviewStats(productSlug: string): Promise<ReviewStatsSummary | null> {
  if (!productSlug) return null;
  await connectToDatabase();

  const product = await ProductModel.findOne({ slug: productSlug }).select('_id').lean();
  const productId = product?._id?.toString();

  const matchQuery = productId
    ? {
        status: 'approved' as const,
        $or: [{ productSlug }, { productId }],
      }
    : { status: 'approved' as const, productSlug };

  const approvedReviews = await ReviewModel.find(matchQuery).select('rating').lean();
  const stats = computeReviewStatsFromList(approvedReviews);

  if (product?._id) {
    await ProductModel.updateOne(
      { _id: product._id },
      {
        $set: {
          averageRating: stats.averageRating,
          numReviews: stats.numReviews,
        },
      }
    );
  }

  readCache.invalidatePrefix('reviews:');
  readCache.invalidatePrefix('products:');
  readCache.invalidatePrefix('product:');

  return stats;
}

export async function syncAllProductReviewStats(): Promise<
  Array<{ slug: string; name: string; numReviews: number; averageRating: number }>
> {
  await connectToDatabase();
  const [products, approvedDocs] = await Promise.all([
    ProductModel.find({}).select('_id slug name').lean(),
    ReviewModel.find({ status: 'approved' }).select('productSlug productId rating').lean(),
  ]);

  const bySlug = new Map<string, Array<{ id: string; rating: number }>>();
  const byProductId = new Map<string, Array<{ id: string; rating: number }>>();
  for (const rev of approvedDocs as any[]) {
    const revId = rev._id ? String(rev._id) : `${rev.productSlug || ''}:${rev.productId || ''}:${rev.rating}`;
    const entry = { id: revId, rating: Number(rev.rating || 0) };
    if (rev.productSlug) {
      const list = bySlug.get(rev.productSlug) || [];
      list.push(entry);
      bySlug.set(rev.productSlug, list);
    }
    if (rev.productId) {
      const list = byProductId.get(rev.productId) || [];
      list.push(entry);
      byProductId.set(rev.productId, list);
    }
  }

  const bulkOps: any[] = [];
  const results: Array<{ slug: string; name: string; numReviews: number; averageRating: number }> = [];

  for (const p of products as any[]) {
    const pid = p._id?.toString();
    const seenIds = new Set<string>();
    const uniqueReviews: Array<{ rating: number }> = [];

    for (const item of p.slug ? bySlug.get(p.slug) || [] : []) {
      if (!seenIds.has(item.id)) {
        seenIds.add(item.id);
        uniqueReviews.push({ rating: item.rating });
      }
    }
    for (const item of pid ? byProductId.get(pid) || [] : []) {
      if (!seenIds.has(item.id)) {
        seenIds.add(item.id);
        uniqueReviews.push({ rating: item.rating });
      }
    }

    const stats = computeReviewStatsFromList(uniqueReviews);
    if (p._id) {
      bulkOps.push({
        updateOne: {
          filter: { _id: p._id },
          update: {
            $set: {
              averageRating: stats.averageRating,
              numReviews: stats.numReviews,
            },
          },
        },
      });
    }
    results.push({
      slug: p.slug,
      name: p.name,
      numReviews: stats.numReviews,
      averageRating: stats.averageRating,
    });
  }

  if (bulkOps.length > 0) {
    await ProductModel.bulkWrite(bulkOps);
  }

  readCache.invalidatePrefix('reviews:');
  readCache.invalidatePrefix('products:');
  readCache.invalidatePrefix('product:');

  return results;
}

export async function reconcileLegacyReviewsAndProductRatings() {
  await connectToDatabase();

  const migrationResult = await ReviewModel.updateMany(
    UNMIGRATED_REVIEW_FILTER,
    {
      $set: {
        status: 'approved',
        moderationNote: 'Migrated pre-moderation live storefront review',
      },
    }
  );

  const products = await ProductModel.find({}).select('_id slug').lean();
  const slugToProductId = new Map<string, string>();
  for (const p of products) {
    if (p.slug && p._id) {
      slugToProductId.set(p.slug, p._id.toString());
    }
  }

  const unlinkedReviews = await ReviewModel.find({
    $or: [{ productId: { $exists: false } }, { productId: null }, { productId: '' }],
  })
    .select('_id productSlug')
    .lean();

  const bulkOps: any[] = [];
  for (const rev of unlinkedReviews) {
    const matchedId = rev.productSlug ? slugToProductId.get(rev.productSlug) : undefined;
    if (matchedId) {
      bulkOps.push({
        updateOne: {
          filter: { _id: rev._id },
          update: { $set: { productId: matchedId } },
        },
      });
    }
  }

  let backfilledProductIds = 0;
  if (bulkOps.length > 0) {
    const bulkRes = await ReviewModel.bulkWrite(bulkOps);
    backfilledProductIds = bulkRes.modifiedCount || bulkOps.length;
  }

  const syncedProducts = await syncAllProductReviewStats();

  return {
    migratedLegacyStatusCount: migrationResult.modifiedCount || 0,
    backfilledProductIds,
    syncedProducts,
  };
}
