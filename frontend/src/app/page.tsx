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

export const revalidate = 120;

export const metadata: Metadata = buildPageMetadata({
  title: "Zimor World — Women's Handbags, Work Tote Bags & Everyday Shoulder Bags",
  description:
    "Explore Zimor World's structured handbags for women in India: work tote bags fitting laptops up to 16 inches, everyday handbags, and crescent shoulder bags crafted in Superior Faux Leather.",
  path: '/',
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
        Zimor World — Women&apos;s Handbags, Structured Work Tote Bags &amp; Everyday Shoulder Bags in India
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
        initialReels={data ? (Array.isArray(data.reels) ? data.reels : []) : undefined}
        initialProducts={catalog.products}
      />
    </main>
  );
}
