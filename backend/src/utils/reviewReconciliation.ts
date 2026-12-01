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

  const product = await ProductModel.findOne({ slug: productSlug }).lean();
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
  const products = await ProductModel.find({}).select('_id slug name').lean();
  const results: Array<{ slug: string; name: string; numReviews: number; averageRating: number }> = [];

  for (const p of products) {
    const stats = await syncProductReviewStats(p.slug);
    results.push({
      slug: p.slug,
      name: p.name,
      numReviews: stats?.numReviews ?? 0,
      averageRating: stats?.averageRating ?? 0,
    });
  }

  return results;
}

export async function reconcileLegacyReviewsAndProductRatings() {
  await connectToDatabase();

  // Explicit migration rule for pre-moderation legacy reviews that lack a status field:
  // They are already live on the storefront (e.g. 3 reviews on ZIMOR Classic Shoulder Bag),
  // so migrate missing `status` explicitly to `'approved'` without modifying original fields.
  const migrationResult = await ReviewModel.updateMany(
    UNMIGRATED_REVIEW_FILTER,
    {
      $set: {
        status: 'approved',
        moderationNote: 'Migrated pre-moderation live storefront review',
      },
    }
  );

  // Backfill productId where missing and exact product slug matches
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

  let backfilledProductIds = 0;
  for (const rev of unlinkedReviews) {
    const matchedId = rev.productSlug ? slugToProductId.get(rev.productSlug) : undefined;
    if (matchedId) {
      await ReviewModel.updateOne({ _id: rev._id }, { $set: { productId: matchedId } });
      backfilledProductIds += 1;
    }
  }

  const syncedProducts = await syncAllProductReviewStats();

  return {
    migratedLegacyStatusCount: migrationResult.modifiedCount || 0,
    backfilledProductIds,
    syncedProducts,
  };
}
