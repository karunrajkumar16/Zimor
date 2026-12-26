import { Request, Response } from 'express';
import { getDatabaseProvider } from '../db/index.js';
import { connectToDatabase } from '../db/mongodb.js';
import { config } from '../config/index.js';
import { setPublicCacheHeaders } from '../utils/cacheHeaders.js';
import { computeCatalogOrderVersion } from '../utils/productOrder.js';
import { readCache } from '../utils/readCache.js';
import { getPublishedProfessionCardsData } from './shopByProfessionController.js';
import { sanitizePublicReview } from './reviewController.js';

/**
 * GET /api/storefront/home
 * Batched public bootstrap endpoint collapsing 4 separate SSR backend requests
 * (/api/content/homepage, /api/products, /api/categories, /api/visual-media/profession)
 * into a single Fluid Function invocation sharing one warm MongoDB connection.
 */
export async function getStorefrontHome(req: Request, res: Response) {
  try {
    const isFresh = req.query.fresh === '1' || Boolean(req.headers.authorization);
    if (req.query.fresh === '1') {
      readCache.invalidatePrefix('products:');
      readCache.invalidatePrefix('categories:');
      readCache.invalidatePrefix('content:homepage:');
      readCache.invalidatePrefix('content:shop_by_profession:');
    }

    const db = await getDatabaseProvider();
    if (!config.useMockDb) {
      await connectToDatabase();
    }

    const [contentItems, products, categories, professionPayload] = await Promise.all([
      db.getContent('homepage'),
      db.getProducts({ isPublished: true }),
      db.getCategories(),
      getPublishedProfessionCardsData(),
    ]);

    const defaultContent = contentItems.find((i) => i.section === 'default');
    const homepage = defaultContent || (contentItems.length > 0 ? contentItems[0] : null);

    if (isFresh) {
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    } else {
      setPublicCacheHeaders(req, res, 60, 30);
    }

    return res.json({
      homepage,
      products,
      categories,
      professionCards: professionPayload.cards,
      orderVersion: computeCatalogOrderVersion(products),
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch storefront bootstrap' });
  }
}

/**
 * GET /api/storefront/product/:slug
 * Batched public product detail endpoint collapsing 4 separate SSR backend requests
 * (/api/products/slug/:slug, /api/products, /api/categories, /api/reviews?slug=...)
 * into a single Fluid Function invocation sharing one warm MongoDB connection.
 */
export async function getStorefrontProductPage(req: Request, res: Response) {
  try {
    const slug = String(req.params.slug || '').trim();
    if (!slug) {
      return res.status(400).json({ error: 'Product slug is required' });
    }

    const isFresh = req.query.fresh === '1' || Boolean(req.headers.authorization);
    if (req.query.fresh === '1') {
      readCache.invalidatePrefix(`product:slug:${slug}`);
      readCache.invalidatePrefix('products:');
      readCache.invalidatePrefix('reviews:');
    }

    const db = await getDatabaseProvider();
    if (!config.useMockDb) {
      await connectToDatabase();
    }

    const [product, products, categories, reviews] = await Promise.all([
      db.getProductBySlug(slug),
      db.getProducts({ isPublished: true }),
      db.getCategories(),
      db.getReviewsBySlug(slug),
    ]);

    if (!product || product.isPublished === false) {
      return res.status(404).json({ error: 'Product not found' });
    }

    if (isFresh) {
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    } else {
      setPublicCacheHeaders(req, res, 60, 30);
    }

    return res.json({
      product,
      products,
      categories,
      reviews: reviews.map(sanitizePublicReview),
      orderVersion: computeCatalogOrderVersion(products),
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch storefront product page' });
  }
}
