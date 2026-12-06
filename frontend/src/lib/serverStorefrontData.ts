import { apiUrl } from './api';
import { toPublicMediaUrl } from './cloudinaryUrl';
import type {
  Product,
  Category,
  CustomerReview,
  AboutMediaMapping,
  ProfessionCardConfig,
} from '@/types';

const DEFAULT_REVALIDATE_SECONDS = 60;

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
    const freshEndpoint = endpoint.includes('?') ? `${endpoint}&fresh=1` : `${endpoint}?fresh=1`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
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

export async function getHomepageContentServer(): Promise<Record<string, any> | null> {
  const json = await fetchJsonWithRevalidate<{ content?: { data?: Record<string, any> } }>(
    '/api/content/homepage',
    DEFAULT_REVALIDATE_SECONDS,
    ['api-content']
  );
  return json?.content?.data || null;
}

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
      DEFAULT_REVALIDATE_SECONDS,
      ['api-content']
    ),
    fetchJsonWithRevalidate<{ media?: Partial<AboutMediaMapping> }>(
      '/api/about-media',
      DEFAULT_REVALIDATE_SECONDS,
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
    15,
    ['api-media-config']
  );
  if (!Array.isArray(json?.cards) || json!.cards.length === 0) return null;

  return json!.cards.map((card) => ({
    ...card,
    desktopImage: card.desktopImage
      ? toPublicMediaUrl(card.desktopImage, { fallback: card.desktopImage })
      : '',
    mobileImage: card.mobileImage
      ? toPublicMediaUrl(card.mobileImage, { fallback: card.mobileImage })
      : '',
  }));
}
