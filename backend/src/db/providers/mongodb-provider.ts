// /src/lib/db/providers/mongodb-provider.ts
// Production MongoDB Database Provider using Mongoose
// Active when USE_MOCK_DB=false and MONGODB_URI is provided

import mongoose from 'mongoose';
import { connectToDatabase } from '../mongodb.js';
import { ProductModel } from '../models/Product.js';
import { CategoryModel } from '../models/Category.js';
import { OrderModel } from '../models/Order.js';
import { CustomerModel } from '../models/Customer.js';
import { SiteContentModel } from '../models/SiteContent.js';
import { MediaItemModel } from '../models/MediaItem.js';
import { AdminUserModel } from '../models/AdminUser.js';
import { ReviewModel } from '../models/Review.js';
import {
  Product,
  Order,
  CustomerReview,
  ReviewStatus,
  ReviewStatsSummary,
  AdminReviewStats,
} from '../../types/index.js';
import {
  computeReviewStatsFromList,
  syncProductReviewStats,
} from '../../utils/reviewReconciliation.js';
import { readCache } from '../../utils/readCache.js';
import {
  sortProductsByDisplayOrder,
  computeCatalogOrderVersion,
  computeMergedSortOrders,
} from '../../utils/productOrder.js';
import {
  DatabaseProvider,
  AdminUser,
  Customer,
  Category,
  MediaItem,
  SiteContent,
  CreateOrderInput,
} from './interface.js';

export class MongoDatabaseProvider implements DatabaseProvider {
  // PRODUCTS
  async getProducts(filters?: {
    category?: string;
    isFeatured?: boolean;
    isPublished?: boolean;
    search?: string;
    fields?: 'seo';
  }): Promise<Product[]> {
    const hasSearch = Boolean(filters?.search && filters.search.trim());
    const cacheKey = hasSearch ? '' : `products:${JSON.stringify(filters || {})}`;
    if (cacheKey) {
      const cached = readCache.get<Product[]>(cacheKey);
      if (cached) return cached;
    }

    return readCache.dedupeInFlight(cacheKey, async () => {
      await connectToDatabase();
      const query: Record<string, unknown> = {};

      if (filters?.category && filters.category !== 'all') {
        query.category = filters.category;
      }
      if (filters?.isFeatured !== undefined) {
        if (filters.isFeatured) {
          query.isFeatured = true;
        } else {
          query.isFeatured = { $ne: true };
        }
      }
      if (filters?.isPublished !== undefined) {
        if (filters.isPublished) {
          query.isPublished = { $ne: false };
        } else {
          query.isPublished = false;
        }
      }
      if (hasSearch) {
        const escaped = filters!.search!.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(escaped, 'i');
        query.$or = [{ name: regex }, { description: regex }, { tagline: regex }, { slug: regex }, { sku: regex }];
      }

      const dbQuery = ProductModel.find(query).sort({ sortOrder: 1, createdAt: -1 });
      if (filters?.fields === 'seo') {
        dbQuery.select('slug name category categoryLabel isPublished isComingSoon isFeatured price tagline description laptopCompatibility stock updatedAt createdAt sortOrder');
      }
      const docs = await dbQuery.lean();
      const mapped = docs.map((d: any) => ({
        ...d,
        id: d._id ? d._id.toString() : d.id,
      })) as Product[];
      const result = sortProductsByDisplayOrder(mapped);
      if (cacheKey) {
        readCache.set(cacheKey, result);
      }
      return result;
    });
  }

  async getProductBySlug(slug: string): Promise<Product | null> {
    const cacheKey = `product:slug:${slug}`;
    const cached = readCache.get<Product | null>(cacheKey);
    if (cached !== undefined) return cached;

    return readCache.dedupeInFlight(cacheKey, async () => {
      await connectToDatabase();
      const doc = await ProductModel.findOne({ slug }).lean();
      const result = doc ? ({ ...doc, id: (doc as any)._id?.toString() || (doc as any).id } as Product) : null;
      if (result) readCache.set(cacheKey, result);
      return result;
    });
  }

  async getProductById(id: string): Promise<Product | null> {
    await connectToDatabase();
    const filter = mongoose.isValidObjectId(id)
      ? { $or: [{ _id: id }, { slug: id }] }
      : { slug: id };
    const doc: any = await ProductModel.findOne(filter).lean();
    if (!doc) return null;
    return { ...doc, id: (doc as any)._id?.toString() || (doc as any).id } as Product;
  }

  async createProduct(data: Omit<Product, 'id'>): Promise<Product> {
    await connectToDatabase();
    const payload = { ...data };
    if (typeof payload.sortOrder !== 'number' || !Number.isFinite(payload.sortOrder)) {
      const maxOrderedDoc: any = await ProductModel.findOne({ sortOrder: { $ne: null } })
        .sort({ sortOrder: -1 })
        .select('sortOrder')
        .lean();
      if (maxOrderedDoc && typeof maxOrderedDoc.sortOrder === 'number') {
        payload.sortOrder = maxOrderedDoc.sortOrder + 1;
      }
    }
    const created = await ProductModel.create(payload);
    readCache.invalidatePrefix('products:');
    readCache.invalidatePrefix('product:');
    const json = created.toJSON();
    return json as Product;
  }

  async updateProduct(id: string, data: Partial<Product>): Promise<Product | null> {
    await connectToDatabase();
    let updated: any = null;
    if (mongoose.isValidObjectId(id)) {
      updated = await ProductModel.findByIdAndUpdate(id, data, { returnDocument: 'after' }).lean();
    }
    if (!updated) {
      updated = await ProductModel.findOneAndUpdate({ slug: id }, data, { returnDocument: 'after' }).lean();
    }
    readCache.invalidatePrefix('products:');
    readCache.invalidatePrefix('product:');
    if (!updated) return null;
    return { ...updated, id: (updated as any)._id?.toString() || (updated as any).id } as Product;
  }

  async deleteProduct(id: string): Promise<boolean> {
    await connectToDatabase();
    let res: any = null;
    if (mongoose.isValidObjectId(id)) {
      res = await ProductModel.findByIdAndDelete(id);
    }
    if (!res) {
      res = await ProductModel.findOneAndDelete({ slug: id });
    }
    readCache.invalidatePrefix('products:');
    readCache.invalidatePrefix('product:');
    return !!res;
  }

  async reorderProducts(
    orderedIds: string[],
    expectedVersion?: string
  ): Promise<{ products: Product[]; orderVersion: string }> {
    await connectToDatabase();
    const allDocs = await ProductModel.find({}).select('_id id slug sortOrder createdAt').lean();
    const normalized = allDocs.map((d: any) => ({
      ...d,
      id: d._id ? d._id.toString() : String(d.id || ''),
    }));
    const currentSorted = sortProductsByDisplayOrder(normalized);
    const currentVersion = computeCatalogOrderVersion(currentSorted);

    if (expectedVersion && expectedVersion !== currentVersion) {
      const latestProducts = await this.getProducts();
      const err: any = new Error(
        'Product order was modified by another administrator. Refresh to review the latest order before saving.'
      );
      err.status = 409;
      err.code = 'ORDER_CONFLICT';
      err.products = latestProducts;
      err.orderVersion = currentVersion;
      throw err;
    }

    const fullSortedIds = currentSorted.map((p) => p.id);
    const nextOrderMap = computeMergedSortOrders(fullSortedIds, orderedIds);

    const bulkOps = currentSorted
      .map((p) => {
        const nextSortOrder = nextOrderMap.get(p.id);
        if (nextSortOrder === undefined || p.sortOrder === nextSortOrder) return null;
        return {
          updateOne: {
            filter: { _id: p._id },
            update: { $set: { sortOrder: nextSortOrder } },
          },
        };
      })
      .filter((op): op is NonNullable<typeof op> => op !== null);

    if (bulkOps.length > 0) {
      await ProductModel.bulkWrite(bulkOps, { ordered: false });
    }

    readCache.invalidatePrefix('products:');
    readCache.invalidatePrefix('product:');

    const refreshed = await this.getProducts();
    const nextVersion = computeCatalogOrderVersion(refreshed);
    return { products: refreshed, orderVersion: nextVersion };
  }

  // ORDERS
  async getOrders(filters?: { status?: string; customerId?: string; limit?: number; skip?: number }): Promise<Order[]> {
    await connectToDatabase();
    const query: Record<string, unknown> = {};
    if (filters?.status && filters.status !== 'all') {
      query.status = filters.status;
    }
    if (filters?.customerId) {
      query.customerId = filters.customerId;
    }
    const cursor = OrderModel.find(query)
      .select('-auditLogs -webhookEventsProcessed -shiprocketWebhookEventsProcessed')
      .sort({ createdAt: -1 });
    if (filters?.skip && filters.skip > 0) {
      cursor.skip(filters.skip);
    }
    if (filters?.limit && filters.limit > 0) {
      cursor.limit(filters.limit);
    }
    const docs = await cursor.lean();
    return docs.map((d: any) => ({
      ...d,
      id: d._id ? d._id.toString() : d.id,
    })) as Order[];
  }

  async getOrderById(id: string): Promise<Order | null> {
    await connectToDatabase();
    const filter = mongoose.isValidObjectId(id)
      ? { $or: [{ _id: id }, { orderNumber: id }] }
      : { orderNumber: id };
    const doc = await OrderModel.findOne(filter).lean();
    if (!doc) return null;
    return { ...doc, id: (doc as any)._id?.toString() || (doc as any).id } as Order;
  }

  async getOrderByNumber(orderNumber: string): Promise<Order | null> {
    await connectToDatabase();
    const doc = await OrderModel.findOne({ orderNumber }).lean();
    if (!doc) return null;
    return { ...doc, id: (doc as any)._id?.toString() || (doc as any).id } as Order;
  }

  async createOrder(data: CreateOrderInput): Promise<Order> {
    await connectToDatabase();
    const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const orderNumber = `ZMR-${todayStr}-${Math.floor(1000 + Math.random() * 9000)}`;
    const newOrder = await OrderModel.create({
      orderNumber,
      date: new Date().toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      }),
      items: data.items.map((i) => ({
        productId: i.productId,
        name: i.productName,
        slug: i.slug,
        image: i.image || '/media/image/v1794917830/zimor/products/delo-1.webp',
        size: (i as any).selectedSize || 'Standard',
        price: i.price,
        quantity: i.quantity,
      })),
      shippingAddress: {
        fullName: data.shippingAddress.fullName || data.customer.name,
        addressLine1: data.shippingAddress.line1,
        addressLine2: data.shippingAddress.line2,
        city: data.shippingAddress.city,
        state: data.shippingAddress.state,
        pincode: data.shippingAddress.pincode,
        phone: data.shippingAddress.phone || data.customer.phone,
      },
      shippingMethod: data.shipping > 0 ? 'Priority Express' : 'Complimentary Air Express',
      paymentMethod: data.paymentMethod || 'Online (Razorpay / Mock)',
      paymentStatus: (data as any).paymentStatus || 'Pending',
      promoCode: (data as any).promoCode || '',
      inventoryDeducted: true,
      customerId: (data as any).customer?.id || '',
      customerEmail: (data as any).customer?.email?.toLowerCase().trim() || '',
      subtotal: data.subtotal,
      discount: data.discount,
      shippingFee: data.shipping,
      total: data.total,
      status: 'Order Received',
      refundStatus: 'None',
      trackingNumber: '',
      courierName: '',
      estimatedDelivery: new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      }),
    });

    return newOrder.toJSON() as Order;
  }

  async updateOrderStatus(
    id: string,
    status: Order['status'],
    tracking?: { trackingNumber?: string; courierName?: string }
  ): Promise<Order | null> {
    await connectToDatabase();
    const updateData: Record<string, unknown> = { status };
    if (tracking?.trackingNumber) updateData.trackingNumber = tracking.trackingNumber;
    if (tracking?.courierName) updateData.courierName = tracking.courierName;

    const filter = mongoose.isValidObjectId(id) ? { _id: id } : { orderNumber: id };
    const doc = await OrderModel.findOneAndUpdate(filter, updateData, { returnDocument: 'after' }).lean();
    if (!doc) return null;
    return { ...doc, id: (doc as any)._id?.toString() || (doc as any).id } as Order;
  }

  // CUSTOMERS
  async getCustomers(): Promise<Customer[]> {
    await connectToDatabase();
    const docs = await CustomerModel.find().select('-passwordHash').lean();
    return docs.map((d: any) => ({
      ...d,
      id: d._id ? d._id.toString() : d.id,
    })) as Customer[];
  }

  async getCustomerByEmail(email: string): Promise<Customer | null> {
    await connectToDatabase();
    const doc = await CustomerModel.findOne({ email: email.toLowerCase().trim() }).lean();
    if (!doc) return null;
    return { ...doc, id: (doc as any)._id?.toString() || (doc as any).id } as Customer;
  }

  async getCustomerByGoogleId(googleId: string): Promise<Customer | null> {
    await connectToDatabase();
    const doc = await CustomerModel.findOne({ googleId }).lean();
    if (!doc) return null;
    return { ...doc, id: (doc as any)._id?.toString() || (doc as any).id } as Customer;
  }

  async createOrUpdateCustomer(data: Partial<Customer> & { email: string }): Promise<Customer> {
    await connectToDatabase();
    const normalizedEmail = data.email.toLowerCase().trim();
    const existing = await CustomerModel.findOne({
      $or: [
        { email: normalizedEmail },
        ...(data.googleId ? [{ googleId: data.googleId }] : []),
      ],
    });

    if (existing) {
      if (data.name) existing.name = data.name;
      if (data.phone !== undefined) existing.phone = data.phone;
      if ((data as any).designation !== undefined) (existing as any).designation = (data as any).designation;
      if (data.googleId) existing.googleId = data.googleId;
      if (data.avatar !== undefined) existing.avatar = data.avatar;
      if (data.authProvider) existing.authProvider = data.authProvider;
      if (data.addresses !== undefined) (existing as any).addresses = data.addresses;
      if (data.orders) {
        existing.orders = Array.from(new Set([...(existing.orders || []), ...data.orders]));
      }
      await existing.save();
      return existing.toJSON() as Customer;
    }

    const created = await CustomerModel.create({
      ...data,
      email: normalizedEmail,
      addresses: data.addresses || [],
      orders: data.orders || [],
    });
    return created.toJSON() as Customer;
  }

  // CATEGORIES
  async getCategories(): Promise<Category[]> {
    const cacheKey = 'categories:all';
    const cached = readCache.get<Category[]>(cacheKey);
    if (cached) return cached;

    return readCache.dedupeInFlight(cacheKey, async () => {
      await connectToDatabase();
      const docs = await CategoryModel.find().lean();
      const result = docs.map((d: any) => ({
        ...d,
        id: d._id ? d._id.toString() : d.id,
      })) as Category[];
      readCache.set(cacheKey, result, 60_000);
      return result;
    });
  }

  async getCategoryBySlug(slug: string): Promise<Category | null> {
    await connectToDatabase();
    const doc = await CategoryModel.findOne({ slug }).lean();
    if (!doc) return null;
    return { ...doc, id: (doc as any)._id?.toString() || (doc as any).id } as Category;
  }

  async createCategory(data: Omit<Category, 'id' | 'createdAt'>): Promise<Category> {
    await connectToDatabase();
    const created = await CategoryModel.create(data);
    readCache.invalidatePrefix('categories:');
    return created.toJSON() as Category;
  }

  async updateCategory(id: string, data: Partial<Category>): Promise<Category | null> {
    await connectToDatabase();
    const filter = mongoose.isValidObjectId(id) ? { _id: id } : { slug: id };
    const doc = await CategoryModel.findOneAndUpdate(filter, data, { returnDocument: 'after' }).lean();
    readCache.invalidatePrefix('categories:');
    if (!doc) return null;
    return { ...doc, id: (doc as any)._id?.toString() || (doc as any).id } as Category;
  }

  async deleteCategory(id: string): Promise<boolean> {
    await connectToDatabase();
    const filter = mongoose.isValidObjectId(id) ? { _id: id } : { slug: id };
    const res = await CategoryModel.findOneAndDelete(filter);
    readCache.invalidatePrefix('categories:');
    return !!res;
  }

  // ADMIN
  async getAdminByEmail(email: string): Promise<AdminUser | null> {
    await connectToDatabase();
    const doc = await AdminUserModel.findOne({ email }).lean();
    if (!doc) return null;
    return { ...doc, id: (doc as any)._id?.toString() || (doc as any).id } as AdminUser;
  }

  // REVIEWS
  async getReviewsBySlug(slug: string): Promise<CustomerReview[]> {
    const cacheKey = `reviews:slug:${slug || 'all'}`;
    const cached = readCache.get<CustomerReview[]>(cacheKey);
    if (cached) return cached;

    return readCache.dedupeInFlight(cacheKey, async () => {
      await connectToDatabase();
      const query: Record<string, unknown> = { status: 'approved' };
      if (slug) {
        query.productSlug = slug;
      }
      const docs = await ReviewModel.find(query).sort({ createdAt: -1 }).lean();
      const result = docs.map((d: any) => {
        const { customerEmail: _email, moderationNote: _note, moderatedBy: _mod, ...publicFields } = d;
        return {
          ...publicFields,
          id: d._id ? d._id.toString() : d.id,
          status: (d.status || 'approved') as ReviewStatus,
        };
      }) as CustomerReview[];
      readCache.set(cacheKey, result, 15_000);
      return result;
    });
  }

  async getProductReviewStats(slug: string): Promise<ReviewStatsSummary> {
    const cacheKey = `reviews:stats:${slug}`;
    const cached = readCache.get<ReviewStatsSummary>(cacheKey);
    if (cached) return cached;

    return readCache.dedupeInFlight(cacheKey, async () => {
      await connectToDatabase();
      const approvedDocs = await ReviewModel.find({
        productSlug: slug,
        status: 'approved',
      })
        .select('rating')
        .lean();
      const stats = computeReviewStatsFromList(approvedDocs);
      readCache.set(cacheKey, stats, 15_000);
      return stats;
    });
  }

  async createReview(data: Omit<CustomerReview, 'id'>): Promise<CustomerReview> {
    await connectToDatabase();
    const created = await ReviewModel.create({
      ...data,
      status: data.status || 'approved',
    });
    if (created.productSlug) {
      await syncProductReviewStats(created.productSlug);
    }
    readCache.invalidatePrefix('reviews:');
    return created.toJSON() as CustomerReview;
  }

  async getAdminReviews(filters?: {
    search?: string;
    productSlug?: string;
    status?: string;
    rating?: number;
    sort?: string;
    page?: number;
    limit?: number;
  }): Promise<{
    reviews: CustomerReview[];
    products: Array<{ id: string; slug: string; name: string }>;
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    stats: AdminReviewStats;
  }> {
    await connectToDatabase();

    // Fetch all products to power dropdown & attach thumbnails/links without N+1 queries
    const productDocs = await ProductModel.find({})
      .select('_id slug name images sortOrder createdAt')
      .sort({ sortOrder: 1, createdAt: -1 })
      .lean();
    const productBySlug = new Map<string, any>();
    const productById = new Map<string, any>();
    for (const p of productDocs) {
      productBySlug.set(p.slug, p);
      if (p._id) productById.set(p._id.toString(), p);
    }

    const products = productDocs.map((p: any) => ({
      id: p._id ? p._id.toString() : p.slug,
      slug: p.slug,
      name: p.name,
    }));

    // Global stats aggregated inside MongoDB instead of scanning all review docs in JS
    const groupedStats = await ReviewModel.aggregate([
      {
        $group: {
          _id: { $ifNull: ['$status', 'approved'] },
          count: { $sum: 1 },
          sumRating: { $sum: { $ifNull: ['$rating', 0] } },
        },
      },
    ]);

    let totalReviews = 0;
    let totalRatingSum = 0;
    let approvedReviews = 0;
    let approvedRatingSum = 0;
    let pendingReviews = 0;
    let rejectedReviews = 0;

    for (const row of groupedStats) {
      const count = Number(row.count || 0);
      const sum = Number(row.sumRating || 0);
      totalReviews += count;
      totalRatingSum += sum;
      if (row._id === 'approved') {
        approvedReviews += count;
        approvedRatingSum += sum;
      } else if (row._id === 'pending') {
        pendingReviews += count;
      } else if (row._id === 'rejected') {
        rejectedReviews += count;
      }
    }

    const avgAll = totalReviews > 0 ? Number((totalRatingSum / totalReviews).toFixed(1)) : 0;
    const avgApproved =
      approvedReviews > 0 ? Number((approvedRatingSum / approvedReviews).toFixed(1)) : 0;

    const stats: AdminReviewStats = {
      totalReviews,
      approvedReviews,
      pendingReviews,
      rejectedReviews,
      averageRating: avgAll,
      averageApprovedRating: avgApproved,
    };

    const andConditions: Record<string, unknown>[] = [];
    if (filters?.productSlug && filters.productSlug !== 'all') {
      const targetProd = productBySlug.get(filters.productSlug);
      if (targetProd?._id) {
        andConditions.push({
          $or: [
            { productSlug: filters.productSlug },
            { productId: targetProd._id.toString() },
          ],
        });
      } else {
        andConditions.push({ productSlug: filters.productSlug });
      }
    }
    if (filters?.status && filters.status !== 'all') {
      andConditions.push({ status: filters.status });
    }
    if (filters?.rating && filters.rating >= 1 && filters.rating <= 5) {
      andConditions.push({ rating: filters.rating });
    }
    if (filters?.search && filters.search.trim()) {
      const escaped = filters.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      andConditions.push({
        $or: [
          { userName: regex },
          { customerEmail: regex },
          { productName: regex },
          { productSlug: regex },
          { title: regex },
          { comment: regex },
        ],
      });
    }

    const query: Record<string, unknown> =
      andConditions.length > 0 ? { $and: andConditions } : {};

    let sortObj: Record<string, 1 | -1> = { createdAt: -1 };
    if (filters?.sort === 'oldest') sortObj = { createdAt: 1 };
    else if (filters?.sort === 'highest') sortObj = { rating: -1, createdAt: -1 };
    else if (filters?.sort === 'lowest') sortObj = { rating: 1, createdAt: -1 };

    const page = Math.max(1, Number(filters?.page || 1));
    const limit = Math.min(100, Math.max(1, Number(filters?.limit || 20)));

    const [total, docs] = await Promise.all([
      ReviewModel.countDocuments(query),
      ReviewModel.find(query)
        .sort(sortObj)
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);

    const reviews = docs.map((d: any) => {
      const matchedProduct =
        (d.productId && productById.get(d.productId)) ||
        productBySlug.get(d.productSlug) ||
        productDocs.find((p) => d.productSlug?.startsWith(p.slug));
      return {
        ...d,
        id: d._id ? d._id.toString() : d.id,
        status: (d.status || 'approved') as ReviewStatus,
        productImage: matchedProduct?.images?.[0]?.url || '',
        productSlug: d.productSlug,
        productLinkSlug: matchedProduct?.slug || d.productSlug,
      };
    }) as CustomerReview[];

    return {
      reviews,
      products,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      stats,
    };
  }

  async getReviewById(id: string): Promise<CustomerReview | null> {
    await connectToDatabase();
    if (!mongoose.Types.ObjectId.isValid(id)) return null;
    const d: any = await ReviewModel.findById(id).lean();
    if (!d) return null;
    const matchedProduct: any =
      (d.productId && mongoose.Types.ObjectId.isValid(d.productId)
        ? await ProductModel.findById(d.productId).select('slug name images').lean()
        : null) || (await ProductModel.findOne({ slug: d.productSlug }).select('slug name images').lean());

    return {
      ...d,
      id: d._id ? d._id.toString() : d.id,
      status: (d.status || 'approved') as ReviewStatus,
      productImage: matchedProduct?.images?.[0]?.url || '',
    } as CustomerReview;
  }

  async deleteReview(id: string): Promise<CustomerReview | null> {
    await connectToDatabase();
    if (!mongoose.Types.ObjectId.isValid(id)) return null;
    const deleted = await ReviewModel.findByIdAndDelete(id);
    if (!deleted) return null;

    const plain = deleted.toJSON() as CustomerReview;
    if (plain.productSlug) {
      await syncProductReviewStats(plain.productSlug);
    }
    readCache.invalidatePrefix('reviews:');
    return plain;
  }

  // MEDIA
  async getMediaItems(folder?: string): Promise<MediaItem[]> {
    await connectToDatabase();
    const escapedFolder = folder ? folder.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '';
    const query = escapedFolder ? { folder: new RegExp(`^${escapedFolder}`) } : {};
    const docs = await MediaItemModel.find(query).sort({ createdAt: -1 }).lean();
    return docs.map((d: any) => ({
      ...d,
      id: d._id ? d._id.toString() : d.id,
    })) as MediaItem[];
  }

  async createMediaItem(data: Omit<MediaItem, 'id' | 'createdAt'>): Promise<MediaItem> {
    await connectToDatabase();
    const created = await MediaItemModel.create(data);
    return created.toJSON() as MediaItem;
  }

  async deleteMediaItem(id: string): Promise<boolean> {
    await connectToDatabase();
    const filter = mongoose.isValidObjectId(id) ? { _id: id } : { publicId: id };
    const res = await MediaItemModel.findOneAndDelete(filter);
    return !!res;
  }

  // CONTENT
  async getContent(page: string, section?: string): Promise<SiteContent[]> {
    const cacheKey = `content:${page}:${section || 'all'}`;
    const cached = readCache.get<SiteContent[]>(cacheKey);
    if (cached) return cached;

    return readCache.dedupeInFlight(cacheKey, async () => {
      await connectToDatabase();
      const query: Record<string, unknown> = { page };
      if (section) query.section = section;
      const docs = await SiteContentModel.find(query).lean();
      const result = docs.map((d: any) => ({
        page: d.page,
        section: d.section,
        data: d.data,
        updatedAt: d.updatedAt,
      })) as SiteContent[];
      readCache.set(cacheKey, result, 30_000);
      return result;
    });
  }

  async upsertContent(
    page: string,
    section: string,
    data: Record<string, unknown>
  ): Promise<SiteContent> {
    await connectToDatabase();
    const existing = await SiteContentModel.findOne({ page, section }).lean();
    const mergedData = existing && existing.data ? { ...existing.data, ...data } : data;
    const doc = await SiteContentModel.findOneAndUpdate(
      { page, section },
      { data: mergedData, updatedAt: new Date().toISOString() },
      { upsert: true, returnDocument: 'after' }
    ).lean();

    readCache.invalidatePrefix(`content:${page}:`);

    return {
      page: doc.page,
      section: doc.section,
      data: doc.data,
      updatedAt: doc.updatedAt,
    };
  }
}
