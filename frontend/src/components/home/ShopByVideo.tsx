'use client';

import React, { useRef, useEffect, useState, useMemo, useCallback, memo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ChevronLeft, ChevronRight, ShoppingBag, Check, Play, Pause } from 'lucide-react';
import { Product } from '@/types';
import { useCart } from '@/context/CartContext';
import { useProducts } from '@/context/ProductContext';
import { SOCIAL_LINKS } from '@/data/social';
import { apiFetch } from '@/lib/api';
import {
  getCloudinaryVideoPosterUrl,
  optimizeCloudinaryImageUrl,
  optimizeCloudinaryVideoUrl,
} from '@/lib/cloudinaryUrl';

export interface ReelConfigItem {
  id: string;
  title: string;
  videoUrl: string;
  posterUrl: string;
  instagramUrl?: string;
  productSlug?: string;
}

export interface ShoppableVideoItem {
  id: string;
  videoUrl: string;
  posterUrl: string;
  title: string;
  instagramUrl?: string;
  product: Product;
}

interface ShoppableVideoCardProps {
  item: ShoppableVideoItem;
  isActive: boolean;
  onTogglePlay: (id: string) => void;
  onDeactivate: (id: string) => void;
  onAddToCart: (product: Product, e: React.MouseEvent) => void;
  isAdded: boolean;
}

/**
 * Bandwidth-efficient shoppable video card:
 * - Renders only its genuine lightweight WebP/Cloudinary poster on initial load (0 video bytes).
 * - Mounts and streams <video> (capped at 720px width) ONLY when explicitly clicked by the user.
 * - Only one card can be active at a time; leaving the viewport or switching tabs pauses & releases resources.
 */
const ShoppableVideoCard = memo<ShoppableVideoCardProps>(({
  item,
  isActive,
  onTogglePlay,
  onDeactivate,
  onAddToCart,
  isAdded,
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  const optimizedPoster = useMemo(() => {
    if (item.posterUrl) {
      return optimizeCloudinaryImageUrl(item.posterUrl, 480);
    }
    return getCloudinaryVideoPosterUrl(item.videoUrl, 480);
  }, [item.posterUrl, item.videoUrl]);

  const optimizedVideoSrc = useMemo(
    () => (isActive ? optimizeCloudinaryVideoUrl(item.videoUrl, 720) : ''),
    [isActive, item.videoUrl]
  );

  // Pause and release inactive video if card scrolls out of viewport
  useEffect(() => {
    if (!isActive) {
      setIsPlaying(false);
      return;
    }

    const cardEl = cardRef.current;
    if (!cardEl || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || entry.intersectionRatio < 0.2) {
          onDeactivate(item.id);
        }
      },
      { threshold: [0, 0.2] }
    );

    observer.observe(cardEl);
    return () => {
      observer.disconnect();
    };
  }, [isActive, item.id, onDeactivate]);

  // Pause active video when browser tab becomes hidden
  useEffect(() => {
    if (!isActive || typeof document === 'undefined') return;
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden' && videoRef.current) {
        videoRef.current.pause();
        setIsPlaying(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isActive]);

  // Play when activated and abort any pending network fetch on deactivation/unmount
  useEffect(() => {
    const videoEl = videoRef.current;
    if (!isActive || !videoEl) return;

    videoEl.play().catch(() => { });

    return () => {
      videoEl.pause();
      videoEl.removeAttribute('src');
      videoEl.load();
    };
  }, [isActive, optimizedVideoSrc]);

  return (
    <div
      ref={cardRef}
      className="group relative flex-none w-[68vw] min-w-[236px] max-w-[268px] sm:w-[240px] md:w-[260px] aspect-[9/16] rounded-xl overflow-hidden bg-neutral-900 shadow-sm snap-start select-none transform-gpu isolate border border-line/40"
      style={{
        contain: 'paint layout',
        contentVisibility: 'auto',
      }}
    >
      {/* Poster image always rendered underneath for instant zero-video-byte initial paint */}
      {optimizedPoster && (
        <Image
          src={optimizedPoster}
          alt={item.title}
          fill
          loading="lazy"
          decoding="async"
          sizes="(max-width: 640px) 220px, 260px"
          className="object-cover transition-transform duration-500 group-hover:scale-105 pointer-events-none"
        />
      )}

      {/* Lazy-mounted video: only present for the single user-selected active card */}
      {isActive && optimizedVideoSrc && (
        <video
          ref={videoRef}
          src={optimizedVideoSrc}
          poster={optimizedPoster || undefined}
          loop
          muted
          playsInline
          autoPlay
          preload="none"
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          aria-label={item.title}
          className="relative z-[1] w-full h-full object-cover pointer-events-none"
          style={{
            transform: 'translateZ(0)',
            backfaceVisibility: 'hidden',
          }}
        />
      )}

      {/* Click-to-play / pause overlay button (excludes bottom product card) */}
      <button
        type="button"
        onClick={() => onTogglePlay(item.id)}
        aria-label={isActive && isPlaying ? `Pause ${item.title}` : `Play ${item.title}`}
        aria-pressed={isActive && isPlaying}
        className="absolute inset-0 z-[5] flex items-center justify-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
      >
        <span
          className={`w-11 h-11 rounded-full bg-black/45 backdrop-blur-xs border border-white/30 text-white flex items-center justify-center transition-all duration-200 shadow-sm ${
            isActive && isPlaying
              ? 'opacity-0 group-hover:opacity-100 scale-95'
              : 'opacity-90 group-hover:opacity-100 group-hover:scale-105'
          }`}
        >
          {isActive && isPlaying ? (
            <Pause className="w-4 h-4 fill-white" />
          ) : (
            <Play className="w-4 h-4 fill-white ml-0.5" />
          )}
        </span>
      </button>

      {/* Subtle bottom gradient shade for text legibility */}
      <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/80 via-black/25 to-transparent pointer-events-none z-10" />

      {/* Miraggio-Style Floating Shoppable Product Tag */}
      <div className="absolute bottom-2.5 left-2.5 right-2.5 z-20 pointer-events-auto">
        <div className="bg-white/95 hover:bg-white backdrop-blur-xs rounded-lg p-2 sm:p-2.5 shadow-sm border border-line/60 transition-all">
          <div className="flex items-center gap-2">
            {/* Thumbnail */}
            <Link
              href={`/product/${item.product.slug}`}
              className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-md bg-canvas shrink-0 overflow-hidden block"
            >
              <Image
                src={item.product.images[0]?.url || item.posterUrl}
                alt={item.product.name}
                fill
                loading="lazy"
                decoding="async"
                sizes="40px"
                className="object-contain p-0.5"
              />
            </Link>

            {/* Product Meta */}
            <Link
              href={`/product/${item.product.slug}`}
              className="min-w-0 flex-1 block group/link"
            >
              <p className="font-primary text-[11px] sm:text-xs font-normal text-ink truncate leading-tight group-hover/link:text-[#b4b4b4] transition-colors">
                {item.product.name}
              </p>
              <p className="font-secondary text-[11px] sm:text-xs font-bold text-ink mt-0.5">
                ₹{item.product.price.toLocaleString('en-IN')}
              </p>
            </Link>

            {/* Quick Add Action Button */}
            <button
              type="button"
              onClick={(e) => onAddToCart(item.product, e)}
              className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center shrink-0 transition-all active:scale-90 shadow-2xs ${isAdded
                ? 'bg-emerald-600 text-white'
                : 'bg-ink hover:bg-ink-secondary text-white'
                }`}
              aria-label={`Add ${item.product.name} to bag`}
              title="Add to Bag"
            >
              {isAdded ? (
                <Check className="w-3.5 h-3.5 stroke-[2.2]" />
              ) : (
                <ShoppingBag className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});

ShoppableVideoCard.displayName = 'ShoppableVideoCard';

interface ShopByVideoProps {
  initialReels?: ReelConfigItem[];
  initialProducts?: Product[];
}

export const ShopByVideo: React.FC<ShopByVideoProps> = ({
  initialReels,
  initialProducts,
}) => {
  const { addItem } = useCart();
  const { products, getProductBySlug, isLoading: isProductsLoading } = useProducts();
  const [addedProductId, setAddedProductId] = useState<string | null>(null);
  const [reelsConfig, setReelsConfig] = useState<ReelConfigItem[]>(
    Array.isArray(initialReels) ? initialReels : []
  );
  const [isLoadingReels, setIsLoadingReels] = useState(initialReels === undefined);
  const [activeMobileIndex, setActiveMobileIndex] = useState(0);
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const handleTogglePlay = useCallback((id: string) => {
    setActiveVideoId((current) => (current === id ? null : id));
  }, []);

  const handleDeactivateVideo = useCallback((id: string) => {
    setActiveVideoId((current) => (current === id ? null : current));
  }, []);

  // Fetch dynamic shoppable reels only when not already hydrated by SSR
  useEffect(() => {
    if (initialReels !== undefined) return;
    let isMounted = true;
    apiFetch('/api/content/homepage')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!isMounted) return;
        const liveReels = data?.content?.data?.reels;
        if (Array.isArray(liveReels) && liveReels.length > 0) {
          setReelsConfig(liveReels);
        }
      })
      .catch((err) => {
        console.warn('[ShopByVideo] Live reels fetch notice:', err.message);
      })
      .finally(() => {
        if (isMounted) setIsLoadingReels(false);
      });

    return () => {
      isMounted = false;
    };
  }, [initialReels]);

  const effectiveProducts = products.length > 0 ? products : (initialProducts || []);

  // Map each reel dynamically to its genuine MongoDB Product document
  const shoppableVideos: ShoppableVideoItem[] = useMemo(() => {
    if (!reelsConfig || reelsConfig.length === 0 || effectiveProducts.length === 0) return [];

    const items: ShoppableVideoItem[] = [];
    for (const reel of reelsConfig) {
      const matchedProduct =
        (reel.productSlug
          ? getProductBySlug(reel.productSlug) || effectiveProducts.find((p) => p.slug === reel.productSlug)
          : undefined) ||
        effectiveProducts[0];

      if (matchedProduct && reel.videoUrl) {
        items.push({
          id: reel.id || `video-${items.length + 1}`,
          videoUrl: reel.videoUrl,
          posterUrl: reel.posterUrl || matchedProduct.images[0]?.url || '',
          title: reel.title || matchedProduct.name,
          instagramUrl: reel.instagramUrl,
          product: matchedProduct,
        });
      }
    }
    return items;
  }, [reelsConfig, effectiveProducts, getProductBySlug]);

  const scrollTrack = (direction: 'left' | 'right') => {
    if (!scrollContainerRef.current) return;
    const offset = direction === 'left' ? -280 : 280;
    scrollContainerRef.current.scrollBy({ left: offset, behavior: 'smooth' });
  };

  const handleTrackScroll = () => {
    const el = scrollContainerRef.current;
    if (!el || !el.firstElementChild) return;
    const firstCard = el.firstElementChild as HTMLElement;
    const step = firstCard.offsetWidth + 12;
    if (step > 0) {
      const idx = Math.min(
        Math.max(0, shoppableVideos.length - 1),
        Math.round(el.scrollLeft / step)
      );
      setActiveMobileIndex(idx);
    }
  };

  const scrollToReel = (index: number) => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const target = el.children[index] as HTMLElement | undefined;
    if (target) {
      el.scrollTo({ left: Math.max(0, target.offsetLeft - 16), behavior: 'smooth' });
    }
  };

  const addedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (addedTimerRef.current) clearTimeout(addedTimerRef.current);
    };
  }, []);

  const handleAddToCartFromVideo = (product: Product, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (product.isComingSoon || (typeof product.stock === 'number' && product.stock <= 0)) {
      return;
    }
    addItem(product, 1, product.sizes?.[0] || 'Standard');
    setAddedProductId(product.id);
    if (addedTimerRef.current) clearTimeout(addedTimerRef.current);
    addedTimerRef.current = setTimeout(() => {
      setAddedProductId((current) => (current === product.id ? null : current));
    }, 1800);
  };

  // Do not render section if there are no videos configured and loading completed
  if (!isLoadingReels && !isProductsLoading && shoppableVideos.length === 0) {
    return null;
  }

  return (
    <section
      className="py-10 sm:py-14 lg:py-16 bg-white select-none overflow-x-clip content-auto"
      aria-label="Shop by Video"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Clean, Clutter-Free Header */}
        <div className="flex items-end justify-between gap-4 mb-5 sm:mb-7">
          <div>
            <h2 className="font-primary text-[22px] sm:text-2xl md:text-3xl font-medium text-ink tracking-tight leading-tight">
              Shop by Video
            </h2>
            <p className="text-[13px] text-ink-muted mt-1.5 font-normal max-w-lg leading-relaxed">
              Experience how each handbag fits, moves, and styles in real workday motion.{' '}
              <a
                href={SOCIAL_LINKS.instagram}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center text-ink hover:underline font-medium"
              >
                Follow @zimorworld ↗
              </a>
            </p>
          </div>

          {/* Minimalist Carousel Controls (Desktop & Tablet) */}
          <div className="hidden sm:flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => scrollTrack('left')}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full border border-line hover:border-ink hover:bg-canvas-card text-ink flex items-center justify-center transition-all shadow-2xs active:scale-95"
              aria-label="Previous video"
            >
              <ChevronLeft className="w-4 h-4 stroke-[1.8]" />
            </button>
            <button
              type="button"
              onClick={() => scrollTrack('right')}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full border border-line hover:border-ink hover:bg-canvas-card text-ink flex items-center justify-center transition-all shadow-2xs active:scale-95"
              aria-label="Next video"
            >
              <ChevronRight className="w-4 h-4 stroke-[1.8]" />
            </button>
          </div>
        </div>

        {/* Mobile-Optimized Horizontal Swipeable Carousel */}
        <div
          ref={scrollContainerRef}
          onScroll={handleTrackScroll}
          className="flex overflow-x-auto overflow-y-hidden snap-x snap-mandatory no-scrollbar gap-3 sm:gap-4 md:gap-5 pb-3 -mx-4 px-4 scroll-px-4 sm:mx-0 sm:px-0 sm:scroll-px-0"
          style={{
            scrollbarWidth: 'none',
            msOverflowStyle: 'none',
            WebkitOverflowScrolling: 'touch',
            touchAction: 'pan-x pan-y',
            overscrollBehaviorX: 'contain',
            overscrollBehaviorY: 'auto',
          }}
        >
          {isLoadingReels || (isProductsLoading && effectiveProducts.length === 0)
            ? Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={`video-skeleton-${idx}`}
                className="flex-none w-[68vw] min-w-[236px] max-w-[268px] sm:w-[240px] md:w-[260px] aspect-[9/16] rounded-xl bg-canvas-card animate-pulse border border-line/40 snap-start"
              />
            ))
            : shoppableVideos.map((item) => (
              <ShoppableVideoCard
                key={item.id}
                item={item}
                isActive={activeVideoId === item.id}
                onTogglePlay={handleTogglePlay}
                onDeactivate={handleDeactivateVideo}
                onAddToCart={handleAddToCartFromVideo}
                isAdded={addedProductId === item.product.id}
              />
            ))}
        </div>

        {/* Mobile Carousel Position Indicators */}
        {shoppableVideos.length > 1 && (
          <div className="flex sm:hidden items-center justify-center gap-1.5 mt-1.5">
            {shoppableVideos.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToReel(idx)}
                className={`h-1 transition-all duration-300 rounded-full ${
                  activeMobileIndex === idx ? 'w-6 bg-ink' : 'w-1.5 bg-line hover:bg-ink-muted'
                }`}
                aria-label={`View video ${idx + 1}: ${item.title}`}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
