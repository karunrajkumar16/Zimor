import { HeroBanner } from '@/components/home/HeroBanner';
import { FeaturedProducts } from '@/components/home/FeaturedProducts';
import { LifestyleDiscovery } from '@/components/home/LifestyleDiscovery';
import { AboutZimor } from '@/components/home/AboutZimor';
import { ShopByVideo } from '@/components/home/ShopByVideo';
import {
  getHomepageContentServer,
  getStorefrontCatalogServer,
} from '@/lib/serverStorefrontData';

export const revalidate = 60;

export default async function HomePage() {
  const [data, catalog] = await Promise.all([
    getHomepageContentServer(),
    getStorefrontCatalogServer(),
  ]);

  return (
    <main>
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
