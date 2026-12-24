import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { ShopClient } from '@/components/shop/ShopClient';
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

export const metadata: Metadata = buildPageMetadata({
  title: "Shop Women's Handbags, Work Totes & Shoulder Bags | Zimor World",
  description:
    "Browse Zimor World structured women's handbags in India. Shop laptop work tote bags up to 16 inches, dual-carry office bags, and everyday crescent shoulder bags in Superior Faux Leather.",
  path: '/shop',
});

export default async function ShopPage() {
  const [catalog, homepageData] = await Promise.all([
    getStorefrontCatalogServer(),
    getHomepageContentServer(),
  ]);

  const collectionJsonLd = buildCollectionPageJsonLd(catalog.products);
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Shop Collection', path: '/shop' },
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
            <section className="pt-3 sm:pt-4 pb-14 sm:pb-20 bg-white" aria-label="All Products Collection">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <h1 className="font-primary text-2xl sm:text-[40px] lg:text-[46px] font-normal text-ink tracking-tight leading-tight">
                  Women&apos;s Handbags, Work Tote Bags &amp; Shoulder Bags
                </h1>
                <p className="hidden sm:block text-xs sm:text-[13px] text-ink-muted mt-1 max-w-2xl font-normal leading-relaxed">
                  Explore Zimor World structured work tote bags fitting laptops up to 16 inches and everyday crescent shoulder bags in Superior Faux Leather.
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
        />
      </Suspense>
    </>
  );
}
