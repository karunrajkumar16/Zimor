import { apiUrl } from './api';
import { toPublicMediaUrl } from './cloudinaryUrl';
import type {
  Product,
  Category,
  CustomerReview,
  AboutMediaMapping,
  ProfessionCardConfig,
} from '@/types';

const DEFAULT_REVALIDATE_SECONDS = 120;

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
      const res = await fetch(apiUrl(endpoint), {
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
    DEFAULT_REVALIDATE_SECONDS,
    ['api-content']
  );
  return json?.content?.data || null;
}

export async function getHomepageContentServer(): Promise<Record<string, any> | null> {
  const json = await fetchJsonWithRevalidate<{ content?: { data?: Record<string, any> } }>(
    '/api/content/homepage',
    DEFAULT_REVALIDATE_SECONDS,
    ['api-content']
  );
  const data = json?.content?.data;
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
    DEFAULT_REVALIDATE_SECONDS,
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
