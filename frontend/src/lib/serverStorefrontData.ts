import { cache } from 'react';
import { apiUrl } from './api';
import { toPublicMediaUrl } from './cloudinaryUrl';
import type {
  Product,
  Category,
  CustomerReview,
  AboutMediaMapping,
  ProfessionCardConfig,
} from '@/types';

const DEFAULT_REVALIDATE_SECONDS = 300;

export function normalizeProduct(p: any): Product {
  return {
    ...p,
    id: p.id || p._id?.toString() || p.slug,
    categoryLabel:
      p.categoryLabel ||
      (p.category === 'tote-bags'
        ? 'Tote Bags'
        : p.category === 'laptop-bags'
          ? 'Laptop Bags'
          : p.category === 'handbags'
            ? 'Handbags'
            : p.category === 'crossbody'
              ? 'Crossbody Bags'
              : 'Shoulder Bags'),
    images: Array.isArray(p.images)
      ? p.images.map((img: any) => ({
          ...img,
          url: toPublicMediaUrl(img?.url, { fallback: img?.url || '' }),
        }))
      : [],
    suitableProfessions: Array.isArray(p.suitableProfessions) ? p.suitableProfessions : [],
    isPublished: p.isPublished !== false,
    isFeatured: Boolean(p.isFeatured),
  };
}

async function fetchJsonWithRevalidate<T>(
  endpoint: string,
  revalidate = DEFAULT_REVALIDATE_SECONDS,
  tags: string[] = []
): Promise<T | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      // Append fresh=1 so Next.js ISR/tag revalidation always pulls latest origin state
      // instead of re-caching a stale backend CDN response after admin mutations.
      const sep = endpoint.includes('?') ? '&' : '?';
      const freshEndpoint = `${endpoint}${sep}fresh=1`;
      const res = await fetch(apiUrl(freshEndpoint), {
        next: {
          revalidate,
          ...(tags.length > 0 ? { tags } : {}),
        },
        signal: controller.signal,
      });
      if (!res.ok) return null;
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

export async function getSiteContentServer(pageKey: string): Promise<Record<string, any> | null> {
  const cleanKey = encodeURIComponent(pageKey.trim());
  const json = await fetchJsonWithRevalidate<{ content?: { data?: Record<string, any> } }>(
    `/api/content/${cleanKey}`,
    3600,
    ['api-content']
  );
  return json?.content?.data || null;
}

function normalizeHomepageData(data: Record<string, any> | null | undefined): Record<string, any> | null {
  if (!data) return null;

  const normalizeImg = (val?: string) =>
    val ? toPublicMediaUrl(val, { resourceType: 'image', fallback: val }) : '';
  const normalizeVid = (val?: string) =>
    val ? toPublicMediaUrl(val, { resourceType: 'video', fallback: val }) : '';

  const normalizeSlides = (slides: any) =>
    Array.isArray(slides)
      ? slides.map((s: any) => ({
          ...s,
          ...(s.image ? { image: normalizeImg(s.image) } : {}),
          ...(s.editorialImage ? { editorialImage: normalizeImg(s.editorialImage) } : {}),
          ...(s.mobileImage ? { mobileImage: normalizeImg(s.mobileImage) } : {}),
        }))
      : slides;

  return {
    ...data,
    ...(data.heroSlides ? { heroSlides: normalizeSlides(data.heroSlides) } : {}),
    ...(data.slides ? { slides: normalizeSlides(data.slides) } : {}),
    ...(data.craftedInIndia
      ? {
          craftedInIndia: {
            ...data.craftedInIndia,
            ...(data.craftedInIndia.videoUrl
              ? { videoUrl: normalizeVid(data.craftedInIndia.videoUrl) }
              : {}),
            ...(data.craftedInIndia.posterUrl
              ? { posterUrl: normalizeImg(data.craftedInIndia.posterUrl) }
              : {}),
            ...(data.craftedInIndia.supportingVideo
              ? { supportingVideo: normalizeVid(data.craftedInIndia.supportingVideo) }
              : {}),
            ...(data.craftedInIndia.supportingPoster
              ? { supportingPoster: normalizeImg(data.craftedInIndia.supportingPoster) }
              : {}),
            ...(data.craftedInIndia.supportingImage
              ? { supportingImage: normalizeImg(data.craftedInIndia.supportingImage) }
              : {}),
          },
        }
      : {}),
    ...(data.spotlight
      ? {
          spotlight: {
            ...data.spotlight,
            ...(data.spotlight.image ? { image: normalizeImg(data.spotlight.image) } : {}),
            ...(Array.isArray(data.spotlight.frames)
              ? {
                  frames: data.spotlight.frames.map((f: any) => ({
                    ...f,
                    ...(f.image ? { image: normalizeImg(f.image) } : {}),
                  })),
                }
              : {}),
          },
        }
      : {}),
    ...(Array.isArray(data.reels)
      ? {
          reels: data.reels.map((r: any) => ({
            ...r,
            ...(r.videoUrl ? { videoUrl: normalizeVid(r.videoUrl) } : {}),
            ...(r.posterUrl ? { posterUrl: normalizeImg(r.posterUrl) } : {}),
          })),
        }
      : {}),
  };
}

function normalizeProfessionCards(cards: unknown): ProfessionCardConfig[] | null {
  if (!Array.isArray(cards) || cards.length === 0) return null;
  return (cards as ProfessionCardConfig[]).map((card) => ({
    ...card,
    desktopImage: card.desktopImage
      ? toPublicMediaUrl(card.desktopImage, { fallback: card.desktopImage })
      : '',
    mobileImage: card.mobileImage
      ? toPublicMediaUrl(card.mobileImage, { fallback: card.mobileImage })
      : '',
  }));
}

export async function getHomepageContentServer(): Promise<Record<string, any> | null> {
  const json = await fetchJsonWithRevalidate<{ content?: { data?: Record<string, any> } }>(
    '/api/content/homepage',
    DEFAULT_REVALIDATE_SECONDS,
    ['api-content']
  );
  return normalizeHomepageData(json?.content?.data);
}

/**
 * Single batched SSR call for Homepage, /shop, and /category/[slug]
 * (collapses 4 separate backend calls into 1 invocation).
 */
export const getStorefrontHomeServer = cache(async (): Promise<{
  homepage: Record<string, any> | null;
  products: Product[];
  categories: Category[];
  professionCards: ProfessionCardConfig[] | null;
}> => {
  const json = await fetchJsonWithRevalidate<{
    homepage?: { data?: Record<string, any> } | null;
    products?: any[];
    categories?: Category[];
    professionCards?: ProfessionCardConfig[] | null;
  }>(
    '/api/storefront/home',
    DEFAULT_REVALIDATE_SECONDS,
    ['api-content', 'api-products', 'api-categories', 'api-media-config']
  );

  const rawProducts = Array.isArray(json?.products) ? json!.products : [];
  const products = rawProducts.map(normalizeProduct).filter((p) => p.isPublished !== false);
  const categories = Array.isArray(json?.categories) ? json!.categories : [];

  return {
    homepage: normalizeHomepageData(json?.homepage?.data),
    products,
    categories,
    professionCards: normalizeProfessionCards(json?.professionCards),
  };
});

/**
 * Lightweight SEO product listing for /sitemap.xml, /llms.txt, and generateStaticParams
 * (skips /api/categories and projects only SEO fields from MongoDB).
 */
export async function getPublishedProductsForSeoServer(): Promise<Product[]> {
  const json = await fetchJsonWithRevalidate<{ products?: any[] }>(
    '/api/products?published=true&fields=seo',
    3600,
    ['api-products']
  );
  const rawProducts = Array.isArray(json?.products) ? json!.products : [];
  return rawProducts.map(normalizeProduct).filter((p) => p.isPublished !== false);
}

/**
 * Single batched SSR call for Product Detail Page
 * (collapses 4 separate backend calls into 1 invocation).
 */
export const getStorefrontProductPageServer = cache(async (slug: string): Promise<{
  product: Product | null;
  products: Product[];
  categories: Category[];
  reviews: CustomerReview[];
}> => {
  const json = await fetchJsonWithRevalidate<{
    product?: any;
    products?: any[];
    categories?: Category[];
    reviews?: CustomerReview[];
  }>(
    `/api/storefront/product/${encodeURIComponent(slug)}`,
    DEFAULT_REVALIDATE_SECONDS,
    ['api-products', 'api-categories', 'api-reviews']
  );

  const product =
    json?.product && json.product.isPublished !== false
      ? normalizeProduct(json.product)
      : null;
  const rawProducts = Array.isArray(json?.products) ? json!.products : [];
  const products = rawProducts.map(normalizeProduct).filter((p) => p.isPublished !== false);
  const categories = Array.isArray(json?.categories) ? json!.categories : [];
  const reviews = Array.isArray(json?.reviews) ? json!.reviews : [];

  return { product, products, categories, reviews };
});

export async function getStorefrontCatalogServer(): Promise<{
  products: Product[];
  allProducts: Product[];
  categories: Category[];
}> {
  const [prodJson, catJson] = await Promise.all([
    fetchJsonWithRevalidate<{ products?: any[] }>('/api/products', DEFAULT_REVALIDATE_SECONDS, ['api-products']),
    fetchJsonWithRevalidate<{ categories?: Category[] }>('/api/categories', DEFAULT_REVALIDATE_SECONDS, ['api-categories']),
  ]);

  const rawProducts = Array.isArray(prodJson?.products) ? prodJson!.products : [];
  const allProducts = rawProducts.map(normalizeProduct);
  const products = allProducts.filter((p) => p.isPublished !== false);
  const categories = Array.isArray(catJson?.categories) ? catJson!.categories : [];

  return { products, allProducts, categories };
}

export async function getProductBySlugServer(slug: string): Promise<Product | null> {
  const json = await fetchJsonWithRevalidate<{ product?: any }>(
    `/api/products/slug/${encodeURIComponent(slug)}`,
    DEFAULT_REVALIDATE_SECONDS,
    ['api-products']
  );
  if (!json?.product) return null;
  if (json.product.isPublished === false) return null;
  return normalizeProduct(json.product);
}

export async function getProductReviewsServer(slug: string): Promise<CustomerReview[]> {
  const json = await fetchJsonWithRevalidate<{ reviews?: CustomerReview[] }>(
    `/api/reviews?slug=${encodeURIComponent(slug)}`,
    DEFAULT_REVALIDATE_SECONDS,
    ['api-reviews']
  );
  return Array.isArray(json?.reviews) ? json!.reviews : [];
}

export async function getAboutPageServer(): Promise<{
  aboutContent: Record<string, any> | null;
  aboutMedia: Partial<AboutMediaMapping>;
}> {
  const [contentJson, mediaJson] = await Promise.all([
    fetchJsonWithRevalidate<{ content?: { data?: Record<string, any> } }>(
      '/api/content/about',
      3600,
      ['api-content']
    ),
    fetchJsonWithRevalidate<{ media?: Partial<AboutMediaMapping> }>(
      '/api/about-media',
      3600,
      ['api-media-config']
    ),
  ]);

  return {
    aboutContent: contentJson?.content?.data || null,
    aboutMedia: mediaJson?.media || {},
  };
}

export async function getShopByProfessionServer(): Promise<ProfessionCardConfig[] | null> {
  const json = await fetchJsonWithRevalidate<{ cards?: ProfessionCardConfig[] }>(
    '/api/visual-media/profession',
    DEFAULT_REVALIDATE_SECONDS,
    ['api-media-config']
  );
  return normalizeProfessionCards(json?.cards);
}
