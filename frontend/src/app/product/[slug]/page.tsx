import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { ProductDetailView } from '@/components/product/ProductDetailView';
import {
  getProductBySlugServer,
  getProductReviewsServer,
  getStorefrontCatalogServer,
} from '@/lib/serverStorefrontData';
import { DEFAULT_PRODUCT_MEDIA_URL } from '@/lib/cloudinaryUrl';
import {
  buildPageMetadata,
  buildProductJsonLd,
  buildBreadcrumbJsonLd,
  serializeJsonLd,
} from '@/lib/seo';

export const revalidate = 60;
export const dynamicParams = true;

export async function generateStaticParams() {
  try {
    const { products } = await getStorefrontCatalogServer();
    return products.map((p) => ({ slug: p.slug }));
  } catch {
    return [];
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProductBySlugServer(slug);

  if (!product) {
    return {
      title: 'Product Not Found — Zimor World',
      robots: { index: false, follow: false },
    };
  }

  const categoryText = product.categoryLabel || "Women's Handbag";
  const fitHint = product.laptopCompatibility
    ? ` (${product.laptopCompatibility})`
    : '';

  return buildPageMetadata({
    title: `${product.name} — ${categoryText} | Zimor World`,
    description: `${product.description}${fitHint}`.slice(0, 160),
    path: `/product/${product.slug}`,
    imageUrl: product.images?.[0]?.url || DEFAULT_PRODUCT_MEDIA_URL,
    keywords: [
      product.name,
      categoryText,
      `${categoryText} India`,
      ...(product.laptopCompatibility ? ['laptop tote bag for women', 'office bag for women'] : ['everyday shoulder bag for women']),
      'Zimor World',
    ],
  });
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [product, catalog, reviews] = await Promise.all([
    getProductBySlugServer(slug),
    getStorefrontCatalogServer(),
    getProductReviewsServer(slug),
  ]);

  if (!product) {
    notFound();
  }

  const reviewCount = reviews.length;
  const avgRating =
    reviewCount > 0
      ? reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / reviewCount
      : 0;

  const productJsonLd = buildProductJsonLd(
    product,
    reviewCount > 0 ? { averageRating: avgRating, count: reviewCount } : undefined
  );
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Shop', path: '/shop' },
    { name: product.name, path: `/product/${product.slug}` },
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(productJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      <ProductDetailView
        product={product}
        initialProducts={catalog.products}
        initialCategories={catalog.categories}
        initialReviews={reviews}
      />
    </>
  );
}
