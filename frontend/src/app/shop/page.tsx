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

export const revalidate = 60;

export const metadata: Metadata = buildPageMetadata({
  title: "Shop Women's Tote Bags, Laptop Bags & Shoulder Bags Online India — Zimor World",
  description:
    "Browse Zimor World handbags online in India. Shop structured 15–15.6 inch laptop tote bags, dual-carry office workbags, and lightweight crescent shoulder bags in Superior Faux Leather.",
  path: '/shop',
  keywords: [
    'tote bags for women',
    'laptop bags for women',
    'office bags for women',
    'shoulder bags for women',
    'work bags for women',
    'women handbags online India',
    'spacious tote bags',
    'Zimor World',
  ],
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
      <Suspense fallback={<div className="min-h-screen bg-white" />}>
        <ShopClient
          initialProducts={catalog.products}
          initialCategories={catalog.categories}
          initialLifestyleData={homepageData?.lifestyle}
        />
      </Suspense>
    </>
  );
}
