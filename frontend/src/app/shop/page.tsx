import React, { Suspense } from 'react';
import { ShopClient } from '@/components/shop/ShopClient';
import {
  getHomepageContentServer,
  getStorefrontCatalogServer,
} from '@/lib/serverStorefrontData';

export const revalidate = 60;

export default async function ShopPage() {
  const [catalog, homepageData] = await Promise.all([
    getStorefrontCatalogServer(),
    getHomepageContentServer(),
  ]);

  return (
    <Suspense fallback={<div className="min-h-screen bg-white" />}>
      <ShopClient
        initialProducts={catalog.products}
        initialCategories={catalog.categories}
        initialLifestyleData={homepageData?.lifestyle}
      />
    </Suspense>
  );
}
