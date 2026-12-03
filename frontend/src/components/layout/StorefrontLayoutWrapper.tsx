'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import dynamic from 'next/dynamic';
import { CartProvider, useCart } from '@/context/CartContext';
import { WishlistProvider } from '@/context/WishlistContext';
import { AuthProvider } from '@/context/AuthContext';
import { ProductProvider } from '@/context/ProductContext';
import { AnnouncementBar } from '@/components/layout/AnnouncementBar';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { SmoothScroll } from '@/components/layout/SmoothScroll';
import { MetaPixel } from '@/components/analytics/MetaPixel';
import { CookieConsentBanner } from '@/components/analytics/CookieConsentBanner';

const CartDrawer = dynamic(
  () => import('@/components/cart/CartDrawer').then((m) => m.CartDrawer),
  { ssr: false }
);

function LazyCartDrawerGate() {
  const { isCartDrawerOpen } = useCart();
  const [hasOpened, setHasOpened] = React.useState(false);

  React.useEffect(() => {
    if (isCartDrawerOpen && !hasOpened) {
      setHasOpened(true);
    }
  }, [isCartDrawerOpen, hasOpened]);

  if (!isCartDrawerOpen && !hasOpened) return null;
  return <CartDrawer />;
}

export function StorefrontLayoutWrapper({
  children,
  metaPixelId = '1565867585601395',
}: {
  children: React.ReactNode;
  metaPixelId?: string;
}) {
  const pathname = usePathname();
  const isAdmin =
    pathname?.startsWith('/admin') ||
    (typeof window !== 'undefined' && window.location.pathname.startsWith('/admin'));

  if (isAdmin) {
    // Admin routes render in their own dedicated portal layout without customer storefront chrome
    return <>{children}</>;
  }

  return (
    <SmoothScroll>
      <AuthProvider>
        <ProductProvider>
          <WishlistProvider>
            <CartProvider>
              <MetaPixel pixelId={metaPixelId} />
              <AnnouncementBar />
              <Header />
              <div className="flex-1 min-w-0 w-full overflow-x-clip">{children}</div>
              <Footer />
              <LazyCartDrawerGate />
              <CookieConsentBanner />
            </CartProvider>
          </WishlistProvider>
        </ProductProvider>
      </AuthProvider>
    </SmoothScroll>
  );
}
