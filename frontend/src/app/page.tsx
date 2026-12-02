import type { Metadata } from 'next';
import { HeroBanner } from '@/components/home/HeroBanner';
import { FeaturedProducts } from '@/components/home/FeaturedProducts';
import { LifestyleDiscovery } from '@/components/home/LifestyleDiscovery';
import { AboutZimor } from '@/components/home/AboutZimor';
import { ShopByVideo } from '@/components/home/ShopByVideo';
import {
  getHomepageContentServer,
  getShopByProfessionServer,
  getStorefrontCatalogServer,
} from '@/lib/serverStorefrontData';
import { buildPageMetadata } from '@/lib/seo';

export const revalidate = 60;

export const metadata: Metadata = buildPageMetadata({
  title: "Zimor World — Structured Women's Handbags, Office Totes & Shoulder Bags in India",
  description:
    "Discover Zimor World's structured handbags for working women in India: 15–15.6 inch laptop tote bags, dual-carry workbags, and minimalist shoulder bags in Superior Faux Leather.",
  path: '/',
  keywords: [
    'Zimor World',
    'buy handbags online India',
    'handbags for women',
    'tote bags for women',
    'office bags for women',
    'laptop tote bags',
    'shoulder bags for women',
  ],
});

export default async function HomePage() {
  const [data, catalog, professionCards] = await Promise.all([
    getHomepageContentServer(),
    getStorefrontCatalogServer(),
    getShopByProfessionServer(),
  ]);

  return (
    <main>
      <h1 className="sr-only">
        Zimor World — Women&apos;s Handbags, Office Totes, Laptop Bags &amp; Shoulder Bags in India
      </h1>
      <HeroBanner
        initialSlides={data?.heroSlides || data?.slides}
      />
      <FeaturedProducts
        initialProducts={catalog.products}
        initialCategories={catalog.categories}
      />
      <LifestyleDiscovery
        initialLifestyle={data?.lifestyle}
        initialCrafted={data?.craftedInIndia}
        initialProfessionCards={professionCards}
      />
      <AboutZimor
        initialSpotlight={data?.spotlight}
      />
      <ShopByVideo
        initialReels={data?.reels}
        initialProducts={catalog.products}
      />
    </main>
  );
}
