// /src/lib/db/providers/json-provider.ts
// Development Data Provider: JSON storage for local development
// Note: This is strictly for development and local testing.
// In production, MongoDB with Mongoose is used when USE_MOCK_DB=false.

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import {
  DatabaseProvider,
  Product,
  Order,
  CustomerReview,
  ReviewStatus,
  ReviewStatsSummary,
  AdminReviewStats,
  AdminUser,
  Customer,
  Category,
  MediaItem,
  SiteContent,
  CreateOrderInput,
} from './interface.js';
import {
  sortProductsByDisplayOrder,
  computeCatalogOrderVersion,
  computeMergedSortOrders,
} from '../../utils/productOrder.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = fs.existsSync(path.resolve(__dirname, '../seed'))
  ? path.resolve(__dirname, '../seed')
  : path.resolve(process.cwd(), 'src/db/seed');

function readJsonFile<T>(filename: string, defaultValue: T): T {
  const filePath = path.join(DATA_DIR, filename);
  if (!fs.existsSync(filePath)) {
    return defaultValue;
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw);
  } catch (error) {
    console.error(`[JSON DB] Error reading ${filename}:`, error);
    return defaultValue;
  }
}

function writeJsonFile<T>(filename: string, data: T): void {
  const filePath = path.join(DATA_DIR, filename);
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
  } catch (error) {
    console.error(`[JSON DB] Error writing ${filename}:`, error);
  }
}

export class JsonDatabaseProvider implements DatabaseProvider {
  // ==========================================
  // PRODUCTS
  // ==========================================
  async getProducts(filters?: {
    category?: string;
    isFeatured?: boolean;
    isPublished?: boolean;
    search?: string;
    fields?: 'seo';
  }): Promise<Product[]> {
    let products = readJsonFile<Product[]>('products.json', []);

    if (filters?.category && filters.category !== 'all') {
      products = products.filter((p) => p.category === filters.category);
    }
    if (filters?.isFeatured !== undefined) {
      products = products.filter((p) => (filters.isFeatured ? p.isFeatured === true : p.isFeatured !== true));
    }
    if (filters?.isPublished !== undefined) {
      products = products.filter((p) => (filters.isPublished ? p.isPublished !== false : p.isPublished === false));
    }
    if (filters?.search) {
      const q = filters.search.toLowerCase();
      products = products.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.tagline.toLowerCase().includes(q) ||
          p.slug.toLowerCase().includes(q) ||
          (p.sku && p.sku.toLowerCase().includes(q))
      );
    }

    return sortProductsByDisplayOrder(products);
  }

  async getProductBySlug(slug: string): Promise<Product | null> {
    const products = await this.getProducts();
    return products.find((p) => p.slug === slug) || null;
  }

  async getProductById(id: string): Promise<Product | null> {
    const products = await this.getProducts();
    return products.find((p) => p.id === id || p.slug === id) || null;
  }

  async createProduct(data: Omit<Product, 'id'>): Promise<Product> {
    const products = await this.getProducts();
    if (data.sku) {
      const sanitizedSku = data.sku.trim().toUpperCase();
      data.sku = sanitizedSku;
      const existing = products.find((p) => p.sku && p.sku.toUpperCase() === sanitizedSku);
      if (existing) {
        throw new Error(`Product Code (SKU) "${sanitizedSku}" is already assigned to another product.`);
      }
    }
    let defaultSortOrder = data.sortOrder;
    if (typeof defaultSortOrder !== 'number' || !Number.isFinite(defaultSortOrder)) {
      const numericOrders = products
        .map((p) => p.sortOrder)
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      if (numericOrders.length > 0) {
        defaultSortOrder = Math.max(...numericOrders) + 1;
      }
    }
    const newProduct: Product = {
      ...data,
      ...(typeof defaultSortOrder === 'number' ? { sortOrder: defaultSortOrder } : {}),
      id: `zimor-${data.slug || crypto.randomUUID()}`,
    };
    products.push(newProduct);
    writeJsonFile('products.json', products);
    return newProduct;
  }

  async updateProduct(id: string, data: Partial<Product>): Promise<Product | null> {
    const products = await this.getProducts();
    const idx = products.findIndex((p) => p.id === id || p.slug === id);
    if (idx === -1) return null;

    if (data.sku) {
      const sanitizedSku = data.sku.trim().toUpperCase();
      data.sku = sanitizedSku;
      const existing = products.find(
        (p) => (p.id !== id && p.slug !== id) && p.sku && p.sku.toUpperCase() === sanitizedSku
      );
      if (existing) {
        throw new Error(`Product Code (SKU) "${sanitizedSku}" is already assigned to another product.`);
      }
    }

    products[idx] = { ...products[idx], ...data };
    writeJsonFile('products.json', products);
    return products[idx];
  }

  async deleteProduct(id: string): Promise<boolean> {
    const products = await this.getProducts();
    const filtered = products.filter((p) => p.id !== id && p.slug !== id);
    if (filtered.length === products.length) return false;
    writeJsonFile('products.json', filtered);
    return true;
  }

  async reorderProducts(
    orderedIds: string[],
    expectedVersion?: string
  ): Promise<{ products: Product[]; orderVersion: string }> {
    const products = readJsonFile<Product[]>('products.json', []);
    const sorted = sortProductsByDisplayOrder(products);
    const currentVersion = computeCatalogOrderVersion(sorted);

    if (expectedVersion && expectedVersion !== currentVersion) {
      const err: any = new Error(
        'Product order was modified by another administrator. Refresh to review the latest order before saving.'
      );
      err.status = 409;
      err.code = 'ORDER_CONFLICT';
      err.products = sorted;
      err.orderVersion = currentVersion;
      throw err;
    }

    const fullSortedIds = sorted.map((p) => p.id);
    const nextOrderMap = computeMergedSortOrders(fullSortedIds, orderedIds);

    const updated = sorted.map((p) => ({
      ...p,
      sortOrder: nextOrderMap.get(p.id),
    }));
    const finalSorted = sortProductsByDisplayOrder(updated);
    writeJsonFile('products.json', finalSorted);

    return {
      products: finalSorted,
      orderVersion: computeCatalogOrderVersion(finalSorted),
    };
  }

  // ==========================================
  // ORDERS
  // ==========================================
  async getOrders(filters?: { status?: string; customerId?: string; limit?: number; skip?: number }): Promise<Order[]> {
    let orders = readJsonFile<Order[]>('orders.json', []);
    if (filters?.status && filters.status !== 'all') {
      orders = orders.filter((o) => o.status.toLowerCase() === filters.status!.toLowerCase());
    }
    if (filters?.customerId) {
      orders = orders.filter((o) => o.customerId === filters.customerId);
    }
    const skip = Math.max(0, Number(filters?.skip || 0));
    const limit = filters?.limit ? Math.max(1, Number(filters.limit)) : orders.length;
    return orders.slice(skip, skip + limit);
  }

  async getOrderById(id: string): Promise<Order | null> {
    const orders = await this.getOrders();
    return orders.find((o) => o.id === id || o.orderNumber === id) || null;
  }

  async getOrderByNumber(orderNumber: string): Promise<Order | null> {
    const orders = await this.getOrders();
    return orders.find((o) => o.orderNumber === orderNumber) || null;
  }

  async createOrder(data: CreateOrderInput): Promise<Order> {
    const orders = await this.getOrders();
    const orderNumber = `ZMR-2026-${Math.floor(1000 + Math.random() * 9000)}`;
    const newOrder: Order = {
      id: `ord-${Date.now()}`,
      orderNumber,
      date: new Date().toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      }),
      items: data.items.map((item) => ({
        productId: item.productId,
        name: item.productName,
        slug: item.slug,
        image: item.image || '/products/delo-1.webp',
        size: 'Standard',
        price: item.price,
        quantity: item.quantity,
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
      subtotal: data.subtotal,
      discount: data.discount,
      shippingFee: data.shipping,
      total: data.total,
      status: 'Confirmed',
      trackingNumber: `ZMR-EXP-${Math.floor(1000000 + Math.random() * 9000000)}`,
      courierName: 'BlueDart Express',
      estimatedDelivery: new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      }),
    };

    orders.unshift(newOrder);
    writeJsonFile('orders.json', orders);

    // Also update or register customer
    if (data.customer.email) {
      await this.createOrUpdateCustomer({
        email: data.customer.email,
        name: data.customer.name,
        phone: data.customer.phone,
        orders: [newOrder.id],
      });
    }

    return newOrder;
  }

  async updateOrderStatus(
    id: string,
    status: Order['status'],
    tracking?: { trackingNumber?: string; courierName?: string }
  ): Promise<Order | null> {
    const orders = await this.getOrders();
    const idx = orders.findIndex((o) => o.id === id || o.orderNumber === id);
    if (idx === -1) return null;

    orders[idx].status = status;
    if (tracking?.trackingNumber) orders[idx].trackingNumber = tracking.trackingNumber;
    if (tracking?.courierName) orders[idx].courierName = tracking.courierName;

    writeJsonFile('orders.json', orders);
    return orders[idx];
  }

  // ==========================================
  // CUSTOMERS
  // ==========================================
  async getCustomers(): Promise<Customer[]> {
    return readJsonFile<Customer[]>('customers.json', []);
  }

  async getCustomerByEmail(email: string): Promise<Customer | null> {
    const customers = await this.getCustomers();
    return customers.find((c) => c.email.toLowerCase() === email.toLowerCase()) || null;
  }

  async getCustomerByGoogleId(googleId: string): Promise<Customer | null> {
    const customers = await this.getCustomers();
    return customers.find((c) => c.googleId === googleId) || null;
  }

  async createOrUpdateCustomer(data: Partial<Customer> & { email: string }): Promise<Customer> {
    const customers = await this.getCustomers();
    const idx = customers.findIndex((c) => c.email.toLowerCase() === data.email.toLowerCase());
    const now = new Date().toISOString();

    if (idx !== -1) {
      const existing = customers[idx];
      const updated: Customer = {
        ...existing,
        ...data,
        name: data.name || existing.name,
        phone: data.phone || existing.phone,
        orders: Array.from(new Set([...existing.orders, ...(data.orders || [])])),
        updatedAt: now,
      };
      customers[idx] = updated;
      writeJsonFile('customers.json', customers);
      return updated;
    }

    const newCust: Customer = {
      id: `cust-${Date.now()}`,
      email: data.email,
      name: data.name || 'Valued Client',
      phone: data.phone,
      addresses: data.addresses || [],
      orders: data.orders || [],
      createdAt: now,
      updatedAt: now,
    };
    customers.push(newCust);
    writeJsonFile('customers.json', customers);
    return newCust;
  }

  // ==========================================
  // CATEGORIES
  // ==========================================
  async getCategories(): Promise<Category[]> {
    return readJsonFile<Category[]>('categories.json', []);
  }

  async getCategoryBySlug(slug: string): Promise<Category | null> {
    const categories = await this.getCategories();
    return categories.find((c) => c.slug === slug) || null;
  }

  async createCategory(data: Omit<Category, 'id' | 'createdAt'>): Promise<Category> {
    const categories = await this.getCategories();
    const newCat: Category = {
      ...data,
      id: `cat-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };
    categories.push(newCat);
    writeJsonFile('categories.json', categories);
    return newCat;
  }

  async updateCategory(id: string, data: Partial<Category>): Promise<Category | null> {
    const categories = await this.getCategories();
    const idx = categories.findIndex((c) => c.id === id || c.slug === id);
    if (idx === -1) return null;

    categories[idx] = { ...categories[idx], ...data };
    writeJsonFile('categories.json', categories);
    return categories[idx];
  }

  async deleteCategory(id: string): Promise<boolean> {
    const categories = await this.getCategories();
    const filtered = categories.filter((c) => c.id !== id && c.slug !== id);
    if (filtered.length === categories.length) return false;
    writeJsonFile('categories.json', filtered);
    return true;
  }

  // ==========================================
  // ADMIN USERS
  // ==========================================
  async getAdminByEmail(email: string): Promise<AdminUser | null> {
    const admins = readJsonFile<AdminUser[]>('admins.json', []);
    return admins.find((a) => a.email.toLowerCase() === email.toLowerCase()) || null;
  }

  // ==========================================
  // REVIEWS
  // ==========================================
  async getReviewsBySlug(slug: string): Promise<CustomerReview[]> {
    const reviews = readJsonFile<CustomerReview[]>('reviews.json', []);
    return reviews.filter(
      (r) => (!slug || r.productSlug === slug) && (!r.status || r.status === 'approved')
    );
  }

  async getProductReviewStats(slug: string): Promise<ReviewStatsSummary> {
    const approved = await this.getReviewsBySlug(slug);
    const distribution = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    let sum = 0;
    for (const r of approved) {
      const rating = Math.round(r.rating) as 1 | 2 | 3 | 4 | 5;
      if (rating >= 1 && rating <= 5) {
        distribution[rating] += 1;
        sum += rating;
      }
    }
    return {
      averageRating: approved.length > 0 ? Number((sum / approved.length).toFixed(1)) : 0,
      numReviews: approved.length,
      distribution,
    };
  }

  async createReview(data: Omit<CustomerReview, 'id'>): Promise<CustomerReview> {
    const reviews = readJsonFile<CustomerReview[]>('reviews.json', []);
    const newReview: CustomerReview = {
      ...data,
      status: data.status || 'pending',
      id: `rev-${Date.now()}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    reviews.push(newReview);
    writeJsonFile('reviews.json', reviews);
    return newReview;
  }

  async getAdminReviews(filters?: {
    search?: string;
    productSlug?: string;
    status?: string;
    rating?: number;
    sort?: string;
    page?: number;
    limit?: number;
  }) {
    const products = readJsonFile<Product[]>('products.json', []).map((p) => ({
      id: p.id,
      slug: p.slug,
      name: p.name,
    }));
    const all = readJsonFile<CustomerReview[]>('reviews.json', []).map((r) => ({
      ...r,
      status: (r.status === 'pending' || !r.status ? 'approved' : r.status) as ReviewStatus,
    }));
    const approvedList = all.filter((r) => r.status === 'approved');
    const avgAll =
      all.length > 0
        ? Number((all.reduce((s, r) => s + r.rating, 0) / all.length).toFixed(1))
        : 0;
    const avgApproved =
      approvedList.length > 0
        ? Number((approvedList.reduce((s, r) => s + r.rating, 0) / approvedList.length).toFixed(1))
        : 0;
    const stats: AdminReviewStats = {
      totalReviews: all.length,
      approvedReviews: approvedList.length,
      pendingReviews: all.filter((r) => r.status === 'pending').length,
      rejectedReviews: all.filter((r) => r.status === 'rejected').length,
      averageRating: avgAll,
      averageApprovedRating: avgApproved,
    };

    let filtered = [...all];
    if (filters?.productSlug && filters.productSlug !== 'all') {
      filtered = filtered.filter((r) => r.productSlug === filters.productSlug);
    }
    if (filters?.status && filters.status !== 'all') {
      filtered = filtered.filter((r) => r.status === filters.status);
    }
    if (filters?.rating && filters.rating >= 1 && filters.rating <= 5) {
      filtered = filtered.filter((r) => Math.round(r.rating) === filters.rating);
    }
    if (filters?.search) {
      const q = filters.search.toLowerCase();
      filtered = filtered.filter(
        (r) =>
          r.userName.toLowerCase().includes(q) ||
          r.productName.toLowerCase().includes(q) ||
          r.productSlug.toLowerCase().includes(q) ||
          r.title.toLowerCase().includes(q) ||
          r.comment.toLowerCase().includes(q)
      );
    }

    if (filters?.sort === 'oldest') filtered.reverse();
    else if (filters?.sort === 'highest') filtered.sort((a, b) => b.rating - a.rating);
    else if (filters?.sort === 'lowest') filtered.sort((a, b) => a.rating - b.rating);

    const page = Math.max(1, filters?.page || 1);
    const limit = Math.max(1, filters?.limit || 20);
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const slice = filtered.slice((page - 1) * limit, page * limit);
    return { reviews: slice, products, total, page, limit, totalPages, stats };
  }

  async getReviewById(id: string): Promise<CustomerReview | null> {
    const reviews = readJsonFile<CustomerReview[]>('reviews.json', []);
    return reviews.find((r) => r.id === id) || null;
  }

  async deleteReview(id: string): Promise<CustomerReview | null> {
    const reviews = readJsonFile<CustomerReview[]>('reviews.json', []);
    const idx = reviews.findIndex((r) => r.id === id);
    if (idx === -1) return null;
    const [removed] = reviews.splice(idx, 1);
    writeJsonFile('reviews.json', reviews);
    return removed;
  }

  // ==========================================
  // MEDIA ITEMS
  // ==========================================
  async getMediaItems(folder?: string): Promise<MediaItem[]> {
    const items = readJsonFile<MediaItem[]>('media.json', []);
    if (folder) {
      return items.filter((i) => i.folder.startsWith(folder));
    }
    return items;
  }

  async createMediaItem(data: Omit<MediaItem, 'id' | 'createdAt'>): Promise<MediaItem> {
    const items = await this.getMediaItems();
    const newItem: MediaItem = {
      ...data,
      id: `med-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };
    items.unshift(newItem);
    writeJsonFile('media.json', items);
    return newItem;
  }

  async deleteMediaItem(id: string): Promise<boolean> {
    const items = await this.getMediaItems();
    const filtered = items.filter((i) => i.id !== id && i.publicId !== id);
    if (filtered.length === items.length) return false;
    writeJsonFile('media.json', filtered);
    return true;
  }

  // ==========================================
  // CONTENT MANAGEMENT
  // ==========================================
  async getContent(page: string, section?: string): Promise<SiteContent[]> {
    const all = readJsonFile<SiteContent[]>('content.json', []);
    return all.filter((c) => c.page === page && (!section || c.section === section));
  }

  async upsertContent(
    page: string,
    section: string,
    data: Record<string, unknown>
  ): Promise<SiteContent> {
    const all = readJsonFile<SiteContent[]>('content.json', []);
    const idx = all.findIndex((c) => c.page === page && c.section === section);
    const updated: SiteContent = {
      page,
      section,
      data,
      updatedAt: new Date().toISOString(),
    };

    if (idx !== -1) {
      all[idx] = updated;
    } else {
      all.push(updated);
    }

    writeJsonFile('content.json', all);
    return updated;
  }
}
