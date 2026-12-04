// /src/lib/db/models/Review.ts
import mongoose, { Schema, Document, Model } from 'mongoose';
import { CustomerReview } from '../../types/index.js';

export interface ReviewDocument extends Omit<CustomerReview, 'id' | 'moderatedAt' | 'createdAt' | 'updatedAt'>, Document {
  id: string;
  moderatedAt?: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

const ReviewMediaSchema = new Schema(
  {
    type: { type: String, enum: ['photo', 'video'], default: 'photo' },
    url: { type: String, required: true },
    publicId: { type: String },
    thumbnailUrl: { type: String },
    caption: { type: String },
    width: { type: Number },
    height: { type: Number },
    format: { type: String },
    bytes: { type: Number },
  },
  { _id: false }
);

const ReviewSchema = new Schema(
  {
    productId: { type: String, index: true },
    productSlug: { type: String, required: true, index: true, trim: true },
    productName: { type: String, required: true, trim: true },
    customerId: { type: String, index: true },
    customerEmail: { type: String, index: true, lowercase: true, trim: true },
    orderId: { type: String, sparse: true },
    userName: { type: String, required: true, trim: true },
    userCity: { type: String, default: 'India', trim: true },
    userAvatar: { type: String },
    rating: { type: Number, required: true, min: 1, max: 5 },
    title: { type: String, required: true, trim: true },
    comment: { type: String, required: true, trim: true },
    verifiedPurchase: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'approved',
      index: true,
    },
    featured: { type: Boolean, default: false },
    moderationNote: { type: String, default: '' },
    moderatedBy: { type: String },
    moderatedAt: { type: Date },
    date: {
      type: String,
      default: () =>
        new Date().toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        }),
    },
    media: [ReviewMediaSchema],
    helpfulCount: { type: Number, default: 0 },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_, ret: any) => {
        ret.id = ret._id?.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

ReviewSchema.index({ productSlug: 1, createdAt: -1 });
ReviewSchema.index({ productSlug: 1, status: 1, createdAt: -1 });
ReviewSchema.index({ productId: 1, status: 1, createdAt: -1 });
ReviewSchema.index({ status: 1, createdAt: -1 });
ReviewSchema.index({ customerId: 1, productSlug: 1 });
ReviewSchema.index({ customerEmail: 1, productSlug: 1 });
ReviewSchema.index({ rating: 1, status: 1 });
ReviewSchema.index({ 'media.publicId': 1 }, { sparse: true });

export const ReviewModel: Model<ReviewDocument> =
  mongoose.models.Review || mongoose.model<ReviewDocument>('Review', ReviewSchema);
