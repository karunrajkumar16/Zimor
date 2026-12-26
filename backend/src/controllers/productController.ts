import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { getDatabaseProvider } from '../db/index.js';
import { connectToDatabase } from '../db/mongodb.js';
import { ProductModel } from '../db/models/Product.js';
import { createNotification } from '../services/notificationService.js';
import { setPublicCacheHeaders } from '../utils/cacheHeaders.js';
import { computeCatalogOrderVersion } from '../utils/productOrder.js';
import { isAllowedStorefrontMediaUrl, toPublicMediaUrl } from '../utils/mediaUrl.js';
import { readCache } from '../utils/readCache.js';

function sanitizeIncomingProductImages(body: any): string | null {
  if (!Array.isArray(body?.images)) return null;
  const cleanedImages: any[] = [];
  for (const img of body.images) {
    if (!img || typeof img.url !== 'string') continue;
    const rawUrl = img.url.trim();
    if (!rawUrl) continue;
    if (!isAllowedStorefrontMediaUrl(rawUrl)) {
      return `Untrusted product image URL: "${rawUrl}". Only verified ZIMOR media assets are permitted.`;
    }
    cleanedImages.push({
      ...img,
      url: toPublicMediaUrl(rawUrl, rawUrl),
    });
  }
  body.images = cleanedImages;
  return null;
}

function isSkuDuplicateError(err: any): boolean {
  return (
    err?.code === 11000 &&
    (Boolean(err.keyPattern?.sku) || Boolean(err.keyValue?.sku) || String(err.message || '').includes('sku'))
  );
}

function isSlugDuplicateError(err: any): boolean {
  return (
    err?.code === 11000 &&
    (Boolean(err.keyPattern?.slug) || Boolean(err.keyValue?.slug) || String(err.message || '').includes('slug'))
  );
}

export async function getProducts(req: Request, res: Response) {
  try {
    const db = await getDatabaseProvider();
    const { category, featured, search, published, fresh, fields } = req.query;
    const isFresh = fresh === '1' || Boolean(req.headers.authorization);
    if (fresh === '1') {
      readCache.invalidatePrefix('products:');
    }

    const isSeoFields = fields === 'seo';
    const products = await db.getProducts({
      category: category as string,
      isFeatured: featured === 'true' ? true : featured === 'false' ? false : undefined,
      isPublished: published === 'true' ? true : published === 'false' ? false : undefined,
      search: search as string,
      ...(isSeoFields ? { fields: 'seo' as const } : {}),
    });

    if (isFresh) {
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    } else {
      setPublicCacheHeaders(req, res, isSeoFields ? 300 : 60, isSeoFields ? 120 : 30);
    }
    return res.json({
      products,
      orderVersion: computeCatalogOrderVersion(products),
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch products' });
  }
}

export async function getProductBySlug(req: Request, res: Response) {
  try {
    const db = await getDatabaseProvider();
    const isFresh = req.query.fresh === '1' || Boolean(req.headers.authorization);
    if (req.query.fresh === '1') {
      readCache.invalidatePrefix(`product:slug:${req.params.slug}`);
    }
    const product = await db.getProductBySlug(req.params.slug);
    if (!product) {
      return res.status(404).json({ error: 'Product not found' });
    }
    if (isFresh) {
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    } else {
      setPublicCacheHeaders(req, res, 60, 30);
    }
    return res.json({ product });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch product' });
  }
}

export async function getProductById(req: Request, res: Response) {
  try {
    const db = await getDatabaseProvider();
    const product = await db.getProductById(req.params.id);
    if (!product) {
      return res.status(404).json({ error: 'Product not found' });
    }
    setPublicCacheHeaders(req, res, 60, 30);
    return res.json({ product });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch product' });
  }
}

export async function createProduct(req: Request, res: Response) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  try {
    const db = await getDatabaseProvider();
    await connectToDatabase();

    const rawBody = req.body && typeof req.body === 'object' ? { ...req.body } : {};
    const trimmedName = typeof rawBody.name === 'string' ? rawBody.name.trim() : '';
    if (!trimmedName) {
      return res.status(400).json({ error: 'Product Title / Name is required.' });
    }
    rawBody.name = trimmedName;

    const rawSlug = typeof rawBody.slug === 'string' ? rawBody.slug.trim() : '';
    const normalizedSlug = (rawSlug || trimmedName)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    if (!normalizedSlug) {
      return res.status(400).json({ error: 'A valid product URL slug is required.' });
    }
    rawBody.slug = normalizedSlug;

    const trimmedDescription = typeof rawBody.description === 'string' ? rawBody.description.trim() : '';
    if (!trimmedDescription) {
      return res.status(400).json({ error: 'Product Description is required.' });
    }
    rawBody.description = trimmedDescription;

    const parsedPrice = Number(rawBody.price);
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      return res.status(400).json({ error: 'Selling Price must be greater than 0.' });
    }
    rawBody.price = parsedPrice;

    const parsedCompareAt = Number(rawBody.compareAtPrice);
    rawBody.compareAtPrice =
      Number.isFinite(parsedCompareAt) && parsedCompareAt >= 0 ? parsedCompareAt : parsedPrice;

    const parsedStock = Number(rawBody.stock);
    rawBody.stock = Number.isFinite(parsedStock) && parsedStock >= 0 ? Math.floor(parsedStock) : 0;

    rawBody.isPublished = typeof rawBody.isPublished === 'boolean' ? rawBody.isPublished : true;
    rawBody.isFeatured = Boolean(rawBody.isFeatured);
    rawBody.isComingSoon = Boolean(rawBody.isComingSoon);

    if (rawBody.sku) {
      const sanitizedSku = String(rawBody.sku).trim().toUpperCase();
      rawBody.sku = sanitizedSku;
      const existingSku = await ProductModel.findOne({ sku: sanitizedSku })
        .collation({ locale: 'en', strength: 2 })
        .select('_id')
        .lean();
      if (existingSku) {
        return res.status(400).json({
          error: `Product Code (SKU) "${sanitizedSku}" is already assigned to another product.`,
        });
      }
    }

    const existingSlug = await ProductModel.findOne({ slug: normalizedSlug }).select('_id').lean();
    if (existingSlug) {
      return res.status(400).json({
        error: `Product with URL slug "${normalizedSlug}" already exists.`,
      });
    }

    const imageValidationError = sanitizeIncomingProductImages(rawBody);
    if (imageValidationError) {
      return res.status(400).json({ error: imageValidationError });
    }

    const newProduct = await db.createProduct(rawBody as any);
    return res.status(201).json({ product: newProduct });
  } catch (err: any) {
    if (isSkuDuplicateError(err)) {
      return res.status(400).json({
        error: `Product Code (SKU) "${req.body?.sku || ''}" is already assigned to another product.`,
      });
    }
    if (isSlugDuplicateError(err)) {
      return res.status(400).json({
        error: `Product with URL slug "${req.body?.slug || ''}" already exists.`,
      });
    }
    return res.status(err.status || 400).json({ error: err.message || 'Failed to create product' });
  }
}

export async function updateProduct(req: Request, res: Response) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  try {
    const db = await getDatabaseProvider();
    const id = req.params.id;
    await connectToDatabase();
    if (req.body.sku) {
      const sanitizedSku = String(req.body.sku).trim().toUpperCase();
      req.body.sku = sanitizedSku;
      const query: any = {
        sku: sanitizedSku,
      };
      if (id) {
        if (mongoose.isValidObjectId(id)) {
          query._id = { $ne: id };
        }
        query.slug = { $ne: id };
      }
      const existing = await ProductModel.findOne(query)
        .collation({ locale: 'en', strength: 2 })
        .select('_id')
        .lean();
      if (existing) {
        return res.status(400).json({
          error: `Product Code (SKU) "${sanitizedSku}" is already assigned to another product.`,
        });
      }
    }
    // Fetch previous product state to detect true threshold crossing
    const previous =
      (mongoose.isValidObjectId(id) ? await ProductModel.findById(id).select('stock').lean() : null) ||
      (await ProductModel.findOne({ slug: id }).select('stock').lean());
    const prevStock = typeof previous?.stock === 'number' ? previous.stock : undefined;

    const imageValidationError = sanitizeIncomingProductImages(req.body);
    if (imageValidationError) {
      return res.status(400).json({ error: imageValidationError });
    }
    const updated = await db.updateProduct(id, req.body);
    if (!updated) {
      return res.status(404).json({ error: 'Product not found' });
    }

    // Trigger inventory alert ONLY when crossing a threshold:
    // 1. Dropped to 0 from > 0 (Out of stock)
    // 2. Dropped to <= 5 from > 5 (Low stock threshold crossed)
    const newStock = typeof (updated as any).stock === 'number' ? (updated as any).stock : undefined;
    if (newStock !== undefined && prevStock !== undefined && newStock !== prevStock) {
      const crossedZero = prevStock > 0 && newStock === 0;
      const crossedLow = prevStock > 5 && newStock > 0 && newStock <= 5;

      if (crossedZero || crossedLow) {
        const isOutOfStock = newStock === 0;
        createNotification({
          type: 'inventory_alert',
          title: isOutOfStock ? 'Out of Stock Alert' : 'Low Stock Alert',
          message: `${(updated as any).name || 'Product'} inventory changed from ${prevStock} to ${newStock} unit${newStock === 1 ? '' : 's'}`,
          entityId: (updated as any)._id?.toString() || id,
          entityType: 'product',
          metadata: {
            productId: (updated as any)._id?.toString() || id,
            sku: (updated as any).sku,
            prevStock,
            stock: newStock,
          },
          dedupKey: `inv_${(updated as any)._id?.toString() || id}_${isOutOfStock ? 'zero' : 'low'}_${newStock}`,
          isDemo: false,
        }).catch((err) => console.error('[Notification Trigger Error]', err.message));
      }
    }

    return res.json({ product: updated });
  } catch (err: any) {
    if (isSkuDuplicateError(err)) {
      return res.status(400).json({
        error: `Product Code (SKU) "${req.body.sku || ''}" is already assigned to another product.`,
      });
    }
    if (isSlugDuplicateError(err)) {
      return res.status(400).json({
        error: `Product with URL slug "${req.body.slug || ''}" already exists.`,
      });
    }
    return res.status(err.status || 400).json({ error: err.message || 'Failed to update product' });
  }
}

export async function deleteProduct(req: Request, res: Response) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  try {
    const db = await getDatabaseProvider();
    const success = await db.deleteProduct(req.params.id);
    if (!success) {
      return res.status(404).json({ error: 'Product not found' });
    }
    return res.json({ success: true, message: 'Product deleted' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to delete product' });
  }
}

export async function reorderProducts(req: Request, res: Response) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  try {
    const { orderedIds, expectedVersion } = req.body || {};
    if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
      return res.status(400).json({
        error: 'orderedIds must be a non-empty array of product IDs',
      });
    }

    const db = await getDatabaseProvider();
    const result = await db.reorderProducts(
      orderedIds.map((id: unknown) => String(id || '')),
      typeof expectedVersion === 'string' && expectedVersion.trim() ? expectedVersion.trim() : undefined
    );

    return res.json({
      success: true,
      products: result.products,
      orderVersion: result.orderVersion,
    });
  } catch (err: any) {
    if (err?.status === 409) {
      return res.status(409).json({
        error: err.message,
        code: err.code || 'ORDER_CONFLICT',
        products: err.products,
        orderVersion: err.orderVersion,
      });
    }
    return res.status(err?.status || 500).json({ error: err?.message || 'Failed to save product order' });
  }
}
