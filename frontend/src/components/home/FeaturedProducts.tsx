'use client';

import React, { useState, useRef, useMemo, useEffect } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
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
  const [canScrollNext, setCanScrollNext] = useState(true);
  const trackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialProducts && initialProducts.length > 0) {
      hydrateCatalog(initialProducts, initialCategories);
    }
  }, [initialProducts, initialCategories, hydrateCatalog]);

  const effectiveProducts = products.length > 0 ? products : (initialProducts || []);

  const featuredList: Product[] = useMemo(() => {
    return effectiveProducts.filter((p) => p.isPublished !== false && p.isFeatured === true);
  }, [effectiveProducts]);

  // Synchronize mobile active index & next-button availability on scroll
  const handleScroll = () => {
    const track = trackRef.current;
    if (!track) return;
    const { scrollLeft, scrollWidth, clientWidth, children } = track;
    if (scrollWidth > clientWidth) {
      let closestIdx = 0;
      let minDist = Infinity;
      const firstOffset = (children[0] as HTMLElement | undefined)?.offsetLeft ?? 0;
      for (let i = 0; i < children.length; i++) {
        const child = children[i] as HTMLElement;
        const dist = Math.abs(child.offsetLeft - firstOffset - scrollLeft);
        if (dist < minDist) {
          minDist = dist;
          closestIdx = i;
        }
      }
      setActiveMobileIndex(Math.min(featuredList.length - 1, Math.max(0, closestIdx)));
      setCanScrollNext(scrollLeft + clientWidth < scrollWidth - 4);
    } else {
      setCanScrollNext(false);
    }
  };

  useEffect(() => {
    handleScroll();
  }, [featuredList.length]);

  const scrollToProduct = (index: number) => {
    const track = trackRef.current;
    if (!track) return;
    const targetCard = track.children[index] as HTMLElement;
    if (targetCard) {
      targetCard.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' });
      setActiveMobileIndex(index);
      setCanScrollNext(index < featuredList.length - 1);
    }
  };

  const handlePrev = () => {
    const nextIndex = Math.max(0, activeMobileIndex - 1);
    scrollToProduct(nextIndex);
  };

  const handleNext = () => {
    const nextIndex = Math.min(featuredList.length - 1, activeMobileIndex + 1);
    scrollToProduct(nextIndex);
  };

  return (
    <section className="py-10 sm:py-14 lg:py-16 bg-white overflow-x-clip" aria-label="Our Collection">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header with Left/Right Selectable Controls on Mobile */}
        <div className="flex items-end justify-between mb-5 sm:mb-8">
          <h2 className="font-primary text-[22px] sm:text-3xl lg:text-4xl font-medium text-ink tracking-tight leading-none">
            Our Collection
          </h2>

          <div className="flex items-center gap-3">
            {/* Mobile Left & Right Selectable Buttons */}
            <div className="flex lg:hidden items-center gap-1.5">
              <button
                type="button"
                onClick={handlePrev}
                disabled={activeMobileIndex === 0}
                className={`w-8 h-8 rounded-full border border-line flex items-center justify-center text-ink transition-all ${activeMobileIndex === 0
                  ? 'opacity-30 cursor-not-allowed'
                  : 'hover:border-black hover:bg-canvas-card active:scale-95'
                  }`}
                aria-label="Previous product"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleNext}
                disabled={activeMobileIndex >= featuredList.length - 1 || !canScrollNext}
                className={`w-8 h-8 rounded-full border border-line flex items-center justify-center text-ink transition-all ${activeMobileIndex >= featuredList.length - 1 || !canScrollNext
                  ? 'opacity-30 cursor-not-allowed'
                  : 'hover:border-black hover:bg-canvas-card active:scale-95'
                  }`}
                aria-label="Next product"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Desktop View All Link */}
            <Link
              href="/shop"
              className="hidden sm:inline-flex items-center gap-1.5 font-primary text-xs sm:text-sm font-medium tracking-normal text-ink hover:text-[#b4b4b4] transition-colors shrink-0"
            >
              <span>View All Bags</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* Product Display:
            - Mobile: Horizontal swipeable & selectable carousel showing 1-2 products at a time
            - Desktop: Full 4-Column Luxury Grid (lg:grid lg:grid-cols-4) */}
        {featuredList.length === 0 ? (
          <div className="text-center py-12 px-4 rounded-xl border border-line bg-canvas/40 space-y-2">
            <p className="text-sm font-medium text-ink">No featured silhouettes currently selected</p>
            <p className="text-xs text-ink-muted">
              Select &quot;Featured on Homepage&quot; in Admin Product Studio to curate silhouettes here.
            </p>
          </div>
        ) : (
          <div
            ref={trackRef}
            onScroll={handleScroll}
            className="flex lg:grid lg:grid-cols-4 overflow-x-auto lg:overflow-visible snap-x snap-mandatory scroll-smooth no-scrollbar gap-3.5 sm:gap-5 lg:gap-7 pb-2 -mx-4 px-4 sm:mx-0 sm:px-0"
            style={{
              scrollbarWidth: 'none',
              msOverflowStyle: 'none',
              WebkitOverflowScrolling: 'touch',
              touchAction: 'pan-x pan-y',
              overscrollBehaviorX: 'contain',
            }}
          >
            {featuredList.map((product) => (
              <div
                key={product.id}
                className="w-[46vw] min-w-[160px] max-w-[210px] sm:w-[32vw] lg:w-auto lg:max-w-none shrink-0 snap-start"
              >
                <ProductCard
                  product={product}
                  onQuickView={(p) => setQuickViewProduct(p)}
                />
              </div>
            ))}
          </div>
        )}

        {/* Mobile Slide Position Indicators (Dots) */}
        {featuredList.length > 1 && (
          <div className="flex lg:hidden items-center justify-center gap-1.5 mt-3 mb-2">
            {featuredList.map((product, idx) => (
              <button
                key={'dot-' + product.id}
                type="button"
                onClick={() => scrollToProduct(idx)}
                className={`transition-all duration-300 rounded-full ${activeMobileIndex === idx
                  ? 'w-5 h-1 bg-ink'
                  : 'w-1 h-1 bg-line hover:bg-ink-muted'
                  }`}
                aria-label={`Go to product ${idx + 1}`}
              />
            ))}
          </div>
        )}

        {/* View All CTA Button — Mobile & Desktop */}
        <div className="mt-7 sm:mt-12 text-center">
          <Link
            href="/shop"
            className="group inline-flex items-center justify-center gap-2 px-7 py-2.5 sm:px-10 sm:py-3.5 rounded-full border border-ink text-ink hover:bg-ink hover:text-white transition-all duration-300 font-primary text-[13px] sm:text-sm font-medium tracking-normal shadow-xs hover:shadow-md hover:scale-[1.02] active:scale-[0.98]"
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
