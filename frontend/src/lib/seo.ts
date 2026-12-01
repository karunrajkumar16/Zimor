import type { Metadata } from 'next';
import { SOCIAL_LINKS } from '@/data/social';
import { toPublicAbsoluteMediaUrl, DEFAULT_PRODUCT_MEDIA_URL } from '@/lib/cloudinaryUrl';
import type { Product } from '@/types';

export const SITE_URL = 'https://www.zimorworld.com';
export const BRAND_NAME = 'Zimor World';
export const SHORT_BRAND_NAME = 'ZIMOR';
export const LEGAL_ENTITY_NAME = 'V.S. Creation';
export const CUSTOMER_CARE_EMAIL = 'care@zimorworld.com';
export const DEFAULT_OG_IMAGE = `${SITE_URL}${DEFAULT_PRODUCT_MEDIA_URL}`;

export function buildCanonicalUrl(path: string): string {
  if (!path || path === '/') return `${SITE_URL}/`;
  const clean = path.startsWith('/') ? path : `/${path}`;
  return `${SITE_URL}${clean}`;
}

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

interface BuildPageMetadataOptions {
  title: string;
  description: string;
  path: string;
  canonicalPath?: string;
  keywords?: string[];
  imageUrl?: string;
  noIndex?: boolean;
  follow?: boolean;
}

export function buildPageMetadata({
  title,
  description,
  path,
  canonicalPath,
  keywords,
  imageUrl,
  noIndex = false,
  follow,
}: BuildPageMetadataOptions): Metadata {
  const canonical = buildCanonicalUrl(canonicalPath || path);
  const resolvedOgImage = imageUrl ? toPublicAbsoluteMediaUrl(imageUrl) : DEFAULT_OG_IMAGE;

  return {
    title,
    description,
    ...(keywords && keywords.length > 0 ? { keywords } : {}),
    alternates: {
      canonical,
    },
    robots: {
      index: !noIndex,
      follow: follow !== undefined ? follow : !noIndex,
    },
    openGraph: {
      type: 'website',
      locale: 'en_IN',
      siteName: BRAND_NAME,
      title,
      description,
      url: canonical,
      images: [
        {
          url: resolvedOgImage,
          width: 1200,
          height: 800,
          alt: title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [resolvedOgImage],
    },
  };
}

export function buildOrganizationJsonLd() {
  const sameAs = [
    SOCIAL_LINKS.instagram,
    SOCIAL_LINKS.pinterest,
    SOCIAL_LINKS.youtube,
    SOCIAL_LINKS.facebook,
    SOCIAL_LINKS.threads,
  ].filter(Boolean);

  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: BRAND_NAME,
    alternateName: SHORT_BRAND_NAME,
    url: `${SITE_URL}/`,
    logo: toPublicAbsoluteMediaUrl('/media/image/v1794917824/zimor/brand/logo.png'),
    email: CUSTOMER_CARE_EMAIL,
    contactPoint: [
      {
        '@type': 'ContactPoint',
        contactType: 'customer service',
        email: CUSTOMER_CARE_EMAIL,
        areaServed: 'IN',
        availableLanguage: ['English'],
      },
    ],
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };
}

export function buildWebSiteJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: BRAND_NAME,
    alternateName: SHORT_BRAND_NAME,
    url: `${SITE_URL}/`,
  };
}

export function buildBreadcrumbJsonLd(items: Array<{ name: string; path: string }>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: buildCanonicalUrl(item.path),
    })),
  };
}

export function buildCollectionPageJsonLd(products: Product[]) {
  const published = products.filter((p) => p.isPublished !== false && p.slug);
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: `Shop Women's Handbags, Office Totes & Shoulder Bags — ${BRAND_NAME}`,
    url: buildCanonicalUrl('/shop'),
    description:
      'Explore structured women’s tote bags, 15 to 15.6-inch laptop work bags, and everyday shoulder bags designed for modern professionals in India.',
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: published.length,
      itemListElement: published.map((p, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        url: buildCanonicalUrl(`/product/${p.slug}`),
        name: p.name,
      })),
    },
  };
}

export function buildFaqPageJsonLd(items: Array<{ question: string; answer: string }>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer,
      },
    })),
  };
}

export function buildProductJsonLd(
  product: Product,
  reviewStats?: { averageRating: number; count: number }
) {
  const canonical = buildCanonicalUrl(`/product/${product.slug}`);
  const images = (product.images || [])
    .map((img) => toPublicAbsoluteMediaUrl(img.url))
    .filter(Boolean);

  const combinedSpecText = `${product.description || ''} ${(product.features || []).join(' ')}`.toLowerCase();
  const hasFauxLeather = combinedSpecText.includes('faux leather');

  const inStock = !product.isComingSoon && (typeof product.stock !== 'number' || product.stock > 0);
  const priceValidUntil = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

  const schema: Record<string, any> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    url: canonical,
    description: product.description,
    image: images.length > 0 ? images : [DEFAULT_OG_IMAGE],
    brand: {
      '@type': 'Brand',
      name: BRAND_NAME,
    },
    category: product.categoryLabel || 'Women Handbags',
    ...(product.sku ? { sku: product.sku } : {}),
    ...(hasFauxLeather ? { material: 'Superior Faux Leather' } : {}),
    offers: {
      '@type': 'Offer',
      url: canonical,
      priceCurrency: 'INR',
      price: product.price,
      priceValidUntil,
      availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      itemCondition: 'https://schema.org/NewCondition',
      seller: {
        '@type': 'Organization',
        name: BRAND_NAME,
      },
    },
  };

  if (reviewStats && reviewStats.count > 0 && reviewStats.averageRating > 0) {
    schema.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: Number(reviewStats.averageRating.toFixed(1)),
      reviewCount: reviewStats.count,
      bestRating: 5,
      worstRating: 1,
    };
  }

  return schema;
}
