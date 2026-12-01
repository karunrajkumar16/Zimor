import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { ProductDetailView } from '@/components/product/ProductDetailView';
import {
  getProductBySlugServer,
  getProductReviewsServer,
  getStorefrontCatalogServer,
} from '@/lib/serverStorefrontData';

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
    };
  }

  return {
    title: `${product.name} — Zimor World`,
    description: product.description,
    openGraph: {
      title: `${product.name} — Zimor World`,
      description: product.description,
      images: [
        {
          url:
            product.images?.[0]?.url ||
            'https://res.cloudinary.com/kbeyfu3d/image/upload/v1794917827/zimor/products/delo-1.webp',
          width: 1200,
          height: 800,
          alt: product.name,
        },
      ],
    },
  };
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

  return (
    <ProductDetailView
      product={product}
      initialProducts={catalog.products}
      initialReviews={reviews}
    />
  );
}
