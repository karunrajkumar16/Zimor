import type { MetadataRoute } from 'next';
import { getPublishedProductsForSeoServer } from '@/lib/serverStorefrontData';
import { buildCanonicalUrl } from '@/lib/seo';

export const revalidate = 3600;

const FALLBACK_PUBLISHED_SLUGS = [
  'zimor-delo-tote',
  'zimor-rabota-tote',
  'zimor-classic-shoulder-bag',
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: buildCanonicalUrl('/'),
      lastModified: now,
      changeFrequency: 'daily',
      priority: 1.0,
    },
    {
      url: buildCanonicalUrl('/shop'),
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: buildCanonicalUrl('/about'),
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.7,
    },
    {
      url: buildCanonicalUrl('/faq'),
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.7,
    },
    {
      url: buildCanonicalUrl('/contact'),
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.6,
    },
    {
      url: buildCanonicalUrl('/policy'),
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    {
      url: buildCanonicalUrl('/privacy-policy'),
      lastModified: now,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
    {
      url: buildCanonicalUrl('/terms-of-service'),
      lastModified: now,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
  ];

  const baseCategories = ['tote-bags', 'laptop-bags', 'shoulder-bags'];
  let categoryRoutes: MetadataRoute.Sitemap = [];
  let productRoutes: MetadataRoute.Sitemap = [];
  try {
    const products = await getPublishedProductsForSeoServer();
    const published = products.filter((p) => p.isPublished !== false && Boolean(p.slug));
    if (published.length > 0) {
      productRoutes = published.map((product) => {
        const updated = (product as any).updatedAt ? new Date((product as any).updatedAt) : now;
        return {
          url: buildCanonicalUrl(`/product/${product.slug}`),
          lastModified: isNaN(updated.getTime()) ? now : updated,
          changeFrequency: 'weekly' as const,
          priority: 0.85,
        };
      });
    }
    const activeExtraCats = Array.from(
      new Set(
        published
          .map((p) => (p.category || '').trim().toLowerCase())
          .filter((slug) => Boolean(slug) && !baseCategories.includes(slug))
      )
    );
    categoryRoutes = [...baseCategories, ...activeExtraCats].map((slug) => ({
      url: buildCanonicalUrl(`/category/${slug}`),
      lastModified: now,
      changeFrequency: 'weekly' as const,
      priority: 0.85,
    }));
  } catch {
    // Fall back safely during offline builds
  }

  if (categoryRoutes.length === 0) {
    categoryRoutes = baseCategories.map((slug) => ({
      url: buildCanonicalUrl(`/category/${slug}`),
      lastModified: now,
      changeFrequency: 'weekly' as const,
      priority: 0.85,
    }));
  }

  if (productRoutes.length === 0) {
    productRoutes = FALLBACK_PUBLISHED_SLUGS.map((slug) => ({
      url: buildCanonicalUrl(`/product/${slug}`),
      lastModified: now,
      changeFrequency: 'weekly' as const,
      priority: 0.85,
    }));
  }

  return [...staticRoutes, ...categoryRoutes, ...productRoutes];
}
