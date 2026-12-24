import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ShopClient } from '@/components/shop/ShopClient';
import { PRODUCTS } from '@/data/products';
import {
  getHomepageContentServer,
  getStorefrontCatalogServer,
} from '@/lib/serverStorefrontData';
import {
  buildPageMetadata,
  buildCollectionPageJsonLd,
  buildBreadcrumbJsonLd,
  serializeJsonLd,
} from '@/lib/seo';

export const revalidate = 120;
export const dynamicParams = true;

interface CategorySeoConfig {
  slug: string;
  label: string;
  title: string;
  description: string;
  heading: string;
  intro: string;
}

const CATEGORY_SEO_CONFIG: Record<string, CategorySeoConfig> = {
  'tote-bags': {
    slug: 'tote-bags',
    label: 'Tote Bags',
    title: "Women's Tote Bags — Work & Everyday Tote Bags | Zimor World",
    description:
      "Shop spacious women's tote bags in Superior Faux Leather. Structured office tote bags built to fit laptops up to 16 inches with organized interior pockets across India.",
    heading: "Women's Structured Tote Bags",
    intro:
      'Spacious work and everyday tote bags crafted from Superior Faux Leather with dedicated laptop compartments fitting laptops up to 16 inches, quick-access pockets, and structured bases.',
  },
  'laptop-bags': {
    slug: 'laptop-bags',
    label: 'Laptop Bags',
    title: "Women's Laptop & Office Work Bags — Up to 16\" Totes | Zimor World",
    description:
      'Discover structured laptop bags and executive work totes for women. Designed for laptops up to 16 inches with organized compartments, pockets, and durable hardware.',
    heading: "Women's Laptop & Office Work Bags",
    intro:
      'Executive work tote bags engineered to carry laptops up to 16 inches, planners, and workday essentials cleanly from daily commutes to boardroom meetings.',
  },
  'shoulder-bags': {
    slug: 'shoulder-bags',
    label: 'Shoulder Bags',
    title: "Women's Shoulder Bags — Everyday Crescent Handbags | Zimor World",
    description:
      "Explore stylish women's crescent shoulder bags for daily use in India. Lightweight silhouettes with magnetic flap closures, gold-tone hardware, and organized pockets.",
    heading: "Women's Everyday Shoulder Bags",
    intro:
      'Minimalist crescent shoulder bags sized comfortably for your smartphone, wallet, Kindle or iPad mini, and everyday essentials from daytime to evening.',
  },
  handbags: {
    slug: 'handbags',
    label: 'Handbags',
    title: "Premium Handbags for Women — Everyday & Work Styles | Zimor World",
    description:
      "Browse Zimor World women's handbags in India combining structured silhouettes, quality faux leather construction, and practical everyday organization.",
    heading: "Women's Handbags Collection",
    intro:
      'Refined everyday and work-ready handbags crafted in Superior Faux Leather with thoughtful interior organization.',
  },
  crossbody: {
    slug: 'crossbody',
    label: 'Crossbody Bags',
    title: "Women's Crossbody & Convertible Sling Bags | Zimor World",
    description:
      "Shop women's crossbody and convertible dual-carry handbags crafted from Superior Faux Leather for hands-free workday commuting and travel in India.",
    heading: "Women's Crossbody & Dual-Carry Bags",
    intro:
      'Hands-free crossbody silhouettes and convertible sling totes crafted for balanced daily commuting and travel comfort.',
  },
};

export async function generateStaticParams() {
  return ['tote-bags', 'laptop-bags', 'shoulder-bags'].map((slug) => ({ slug }));
}

function filterProductsByCategorySlug(products: any[], slug: string) {
  return products.filter((p) => {
    const cat = (p.category || '').toLowerCase();
    const catLabel = (p.categoryLabel || '').toLowerCase();
    const name = (p.name || '').toLowerCase();
    if (slug === 'tote-bags') return cat === 'tote-bags' || catLabel.includes('tote') || name.includes('tote');
    if (slug === 'laptop-bags') {
      return (
        cat === 'laptop-bags' ||
        catLabel.includes('laptop') ||
        Boolean(p.laptopCompatibility) ||
        name.includes('laptop') ||
        name.includes('rabota')
      );
    }
    if (slug === 'shoulder-bags') {
      return cat === 'shoulder-bags' || catLabel.includes('shoulder') || name.includes('shoulder');
    }
    return cat === slug || catLabel.includes(slug.replace(/-/g, ' '));
  });
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const cfg = CATEGORY_SEO_CONFIG[slug];
  if (!cfg) {
    return buildPageMetadata({
      title: 'Category Not Found — Zimor World',
      description: 'Browse our complete collection of women handbags and work totes.',
      path: `/category/${slug}`,
      noIndex: true,
    });
  }

  const catalog = await getStorefrontCatalogServer();
  const sourceProducts = catalog.products.length > 0 ? catalog.products : PRODUCTS;
  const matched = filterProductsByCategorySlug(sourceProducts, slug);
  const firstImage = matched[0]?.images?.[0]?.url;

  return buildPageMetadata({
    title: cfg.title,
    description: cfg.description,
    path: `/category/${slug}`,
    imageUrl: firstImage,
    omitImageDimensions: Boolean(firstImage),
    noIndex: matched.length === 0,
  });
}

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const cfg = CATEGORY_SEO_CONFIG[slug];
  if (!cfg) {
    notFound();
  }

  const [catalog, homepageData] = await Promise.all([
    getStorefrontCatalogServer(),
    getHomepageContentServer(),
  ]);

  const sourceProducts = catalog.products.length > 0 ? catalog.products : PRODUCTS;
  const matchingProducts = filterProductsByCategorySlug(sourceProducts, slug);
  const collectionJsonLd = buildCollectionPageJsonLd(matchingProducts, {
    name: cfg.title,
    path: `/category/${slug}`,
    description: cfg.description,
  });
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Shop Collection', path: '/shop' },
    { name: cfg.label, path: `/category/${slug}` },
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(collectionJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      <Suspense
        fallback={
          <div className="bg-white text-ink min-h-screen">
            <section className="pt-3 sm:pt-4 pb-14 sm:pb-20 bg-white" aria-label={cfg.heading}>
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <h1 className="font-primary text-2xl sm:text-[40px] lg:text-[46px] font-normal text-ink tracking-tight leading-tight">
                  {cfg.heading}
                </h1>
                <p className="hidden sm:block text-xs sm:text-[13px] text-ink-muted mt-1 max-w-2xl font-normal leading-relaxed">
                  {cfg.intro}
                </p>
              </div>
            </section>
          </div>
        }
      >
        <ShopClient
          initialProducts={catalog.products}
          initialCategories={catalog.categories}
          initialLifestyleData={homepageData?.lifestyle}
          initialCategorySlug={slug}
          initialSeoHeading={cfg.heading}
          initialSeoDescription={cfg.intro}
          breadcrumbLabel={cfg.label}
        />
      </Suspense>
    </>
  );
}
