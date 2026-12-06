'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { ArrowRight } from 'lucide-react';
import { Product, Category } from '@/types';
import { useProducts } from '@/context/ProductContext';
import { ProductCard } from '@/components/product/ProductCard';

const QuickViewModal = dynamic(() => import('@/components/product/QuickViewModal'), {
  ssr: false,
});

interface FeaturedProductsProps {
  initialProducts?: Product[];
  initialCategories?: Category[];
}

export const FeaturedProducts: React.FC<FeaturedProductsProps> = ({
  initialProducts,
  initialCategories,
}) => {
  const { products, hydrateCatalog } = useProducts();
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [activeMobileIndex, setActiveMobileIndex] = useState(0);
  const carouselRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialProducts && initialProducts.length > 0) {
      hydrateCatalog(initialProducts, initialCategories);
    }
  }, [initialProducts, initialCategories, hydrateCatalog]);

  const effectiveProducts = products.length > 0 ? products : (initialProducts || []);

  const featuredList: Product[] = useMemo(() => {
    return effectiveProducts.filter((p) => p.isPublished !== false && p.isFeatured === true);
  }, [effectiveProducts]);

  const handleTrackScroll = () => {
    const el = carouselRef.current;
    if (!el || !el.firstElementChild) return;
    const firstCard = el.firstElementChild as HTMLElement;
    const step = firstCard.offsetWidth + 14;
    if (step > 0) {
      const idx = Math.min(
        Math.max(0, featuredList.length - 1),
        Math.round(el.scrollLeft / step)
      );
      setActiveMobileIndex(idx);
    }
  };

  const scrollToSlide = (index: number) => {
    const el = carouselRef.current;
    if (!el) return;
    const target = el.children[index] as HTMLElement | undefined;
    if (target) {
      el.scrollTo({ left: Math.max(0, target.offsetLeft - 16), behavior: 'smooth' });
    }
  };

  // Mobile (<768px): horizontal swipeable flex carousel (1 full card + visible peek of next card)
  // Tablet/Desktop (>=768px): centered, constrained 3-column grid avoiding oversized cards
  const responsiveContainerClasses =
    featuredList.length === 1
      ? 'flex justify-center md:grid md:grid-cols-1 md:max-w-[268px] md:mx-auto'
      : featuredList.length === 2
        ? 'flex md:grid md:grid-cols-2 md:max-w-[564px] md:mx-auto overflow-x-auto overflow-y-hidden md:overflow-visible snap-x snap-mandatory md:snap-none no-scrollbar gap-3.5 md:gap-6 lg:gap-7 pb-2 -mx-4 px-4 scroll-px-4 md:mx-auto md:px-0 md:scroll-px-0'
        : 'flex md:grid md:grid-cols-3 md:max-w-[700px] lg:max-w-[780px] xl:max-w-[860px] md:mx-auto overflow-x-auto overflow-y-hidden md:overflow-visible snap-x snap-mandatory md:snap-none no-scrollbar gap-3.5 md:gap-5 lg:gap-6 xl:gap-7 pb-2 -mx-4 px-4 scroll-px-4 md:mx-auto md:px-0 md:scroll-px-0';

  return (
    <section className="py-6 sm:py-8 lg:py-10 bg-white overflow-x-clip" aria-label="Our Collection">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="flex items-end justify-between mb-3.5 sm:mb-5 lg:mb-6">
          <h2 className="font-primary text-[22px] sm:text-3xl lg:text-4xl font-medium text-ink tracking-tight leading-none">
            Our Collection
          </h2>

          <Link
            href="/shop"
            className="hidden sm:inline-flex items-center gap-1.5 font-primary text-xs sm:text-sm font-medium tracking-normal text-ink hover:text-[#b4b4b4] transition-colors shrink-0"
          >
            <span>View All Bags</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {/* Mobile Horizontal Carousel / Tablet & Desktop Centered 3-Column Grid */}
        {featuredList.length === 0 ? (
          <div className="text-center py-12 px-4 rounded-xl border border-line bg-canvas/40 space-y-2">
            <p className="text-sm font-medium text-ink">No featured silhouettes currently selected</p>
            <p className="text-xs text-ink-muted">
              Select &quot;Featured on Homepage&quot; in Admin Product Studio to curate silhouettes here.
            </p>
          </div>
        ) : (
          <>
            <div
              ref={carouselRef}
              onScroll={handleTrackScroll}
              className={responsiveContainerClasses}
              style={{
                scrollbarWidth: 'none',
                msOverflowStyle: 'none',
                WebkitOverflowScrolling: 'touch',
                touchAction: 'pan-x pan-y',
                overscrollBehaviorX: 'contain',
                overscrollBehaviorY: 'auto',
              }}
            >
              {featuredList.map((product) => (
                <div
                  key={product.id}
                  className={
                    featuredList.length === 1
                      ? 'w-[248px] md:w-full md:max-w-[268px] mx-auto min-w-0'
                      : 'flex-none w-[64vw] min-w-[228px] max-w-[260px] md:flex-auto md:w-full md:min-w-0 md:max-w-[268px] md:mx-auto snap-start'
                  }
                >
                  <ProductCard
                    product={product}
                    columns={featuredList.length === 2 ? 2 : 3}
                    collectionCompact
                    onQuickView={(p) => setQuickViewProduct(p)}
                  />
                </div>
              ))}
            </div>

            {/* Mobile Carousel Position Indicators */}
            {featuredList.length > 1 && (
              <div className="flex md:hidden items-center justify-center gap-1.5 mt-2">
                {featuredList.map((product, idx) => (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => scrollToSlide(idx)}
                    className={`h-1 transition-all duration-300 rounded-full ${
                      activeMobileIndex === idx ? 'w-6 bg-ink' : 'w-1.5 bg-line hover:bg-ink-muted'
                    }`}
                    aria-label={`View product ${idx + 1}: ${product.name}`}
                  />
                ))}
              </div>
            )}
          </>
        )}

        {/* View All CTA Button — Mobile & Desktop */}
        <div className="mt-4 sm:mt-7 text-center">
          <Link
            href="/shop"
            className="group inline-flex items-center justify-center gap-2 px-6 py-2 sm:px-9 sm:py-3 rounded-full border border-ink text-ink hover:bg-ink hover:text-white transition-all duration-300 font-primary text-[13px] sm:text-sm font-medium tracking-normal shadow-xs hover:shadow-md hover:scale-[1.02] active:scale-[0.98]"
          >
            <span>View All Bags ({effectiveProducts.length})</span>
            <ArrowRight className="w-3.5 h-3.5 transition-transform duration-300 group-hover:translate-x-1" />
          </Link>
        </div>
      </div>

      {/* Quick View Modal — loaded lazily only when opened */}
      {quickViewProduct && (
        <QuickViewModal
          product={quickViewProduct}
          onClose={() => setQuickViewProduct(null)}
        />
      )}
    </section>
  );
};
