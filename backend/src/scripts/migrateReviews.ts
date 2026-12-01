import { connectToDatabase } from '../db/mongodb.js';
import { ReviewModel } from '../db/models/Review.js';
import {
  UNMIGRATED_REVIEW_FILTER,
  reconcileLegacyReviewsAndProductRatings,
} from '../utils/reviewReconciliation.js';

async function main() {
  await connectToDatabase();

  const beforeTotal = await ReviewModel.countDocuments({});
  const beforeMissingStatus = await ReviewModel.countDocuments(UNMIGRATED_REVIEW_FILTER);

  console.log('[Review Migration] Before:', { beforeTotal, beforeMissingStatus });

  const report = await reconcileLegacyReviewsAndProductRatings();

  const afterByStatus = await ReviewModel.aggregate([
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);

  console.log('[Review Migration] Completed:', report);
  console.log('[Review Migration] Status breakdown after migration:', afterByStatus);
  process.exit(0);
}

main().catch((err) => {
  console.error('[Review Migration] Failed:', err);
  process.exit(1);
});
