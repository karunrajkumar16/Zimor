import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import mongoose from 'mongoose';
import { connectToDatabase } from '../src/db/mongodb.js';
import { AdminUserModel } from '../src/db/models/AdminUser.js';
import { CategoryModel } from '../src/db/models/Category.js';
import { CustomerModel } from '../src/db/models/Customer.js';
import { InventoryMovementModel } from '../src/db/models/InventoryMovement.js';
import { LoginAttemptModel } from '../src/db/models/LoginAttempt.js';
import { MediaItemModel } from '../src/db/models/MediaItem.js';
import { NotificationModel } from '../src/db/models/Notification.js';
import { OrderModel } from '../src/db/models/Order.js';
import { ProductModel } from '../src/db/models/Product.js';
import { PromotionModel } from '../src/db/models/Promotion.js';
import { ReviewModel } from '../src/db/models/Review.js';
import { SiteContentModel } from '../src/db/models/SiteContent.js';
import { WebhookEventModel } from '../src/db/models/WebhookEvent.js';

async function main() {
  await connectToDatabase();
  const models = [
    AdminUserModel,
    CategoryModel,
    CustomerModel,
    InventoryMovementModel,
    LoginAttemptModel,
    MediaItemModel,
    NotificationModel,
    OrderModel,
    ProductModel,
    PromotionModel,
    ReviewModel,
    SiteContentModel,
    WebhookEventModel,
  ];

  for (const model of models) {
    const droppedAndSynced = await model.syncIndexes();
    console.log(`[syncIndexes] ${model.modelName}: synced (dropped: ${JSON.stringify(droppedAndSynced)})`);
  }

  await mongoose.disconnect();
  console.log('[syncIndexes] Complete.');
}

main().catch((err) => {
  console.error('[syncIndexes] Failed:', err);
  process.exit(1);
});
