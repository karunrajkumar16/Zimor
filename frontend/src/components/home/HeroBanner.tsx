'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import Image, { getImageProps } from 'next/image';
import { ArrowUpRight, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { apiFetch } from '@/lib/api';

export interface HeroSlide {
  id: string;
  badge?: string;
  eyebrow?: string;
  title: string;
  headline?: string;
  subtitle: string;
  description?: string;
  image?: string;
  mobileImage?: string;
  editorialImage?: string;
  editorialAlt?: string;
  ctaText?: string;
  ctaLink?: string;
  slug?: string;
  isActive?: boolean;
  order?: number;
}

// ============================================================================
// 1. HARD-CODED STATIC FRONTEND PRESENTATION & STRUCTURAL FALLBACK
// Renders immediately with zero API latency; holds zero hardcoded media URLs.
// ============================================================================
export const STATIC_HERO_SLIDES: HeroSlide[] = [
  {
    id: 'hero-slide-1',
    badge: 'PERMANENT ATELIER COLLECTION',
    title: 'ARCHITECTURAL FORM.\nEVERYDAY PURPOSE.',
    subtitle:
      'Discover our permanent collection of structured silhouettes engineered with laptop compartments fitting up to 16 inches.',
    image: '',
    ctaText: 'Shop Collection',
    ctaLink: '/shop',
    isActive: true,
    order: 1,
  },
  {
    id: 'hero-slide-2',
    badge: 'NEW ATELIER EDITION',
    title: 'TIMELESS LUXURY.\nMINIMALIST PURSUIT.',
    subtitle:
      'Engineered with padded protection for laptops up to 16 inches and solid brass hardware for seamless boardroom transitions.',
    image: '',
    ctaText: 'Shop Totes',
    ctaLink: '/shop?category=tote-bags',
    isActive: true,
    order: 2,
  },
  {
    id: 'hero-slide-3',
    badge: 'WEEKEND & TRAVEL',
    title: 'EFFORTLESS TRAVEL.\nCURATED SILHOUETTE.',
    subtitle:
      'French canvas with sculpted crescent contours and luminous gold hardware.',
    image: '',
    ctaText: 'Explore Shoulder Bags',
    ctaLink: '/shop?category=shoulder-bags',
    isActive: true,
    order: 3,
  },
];

interface HeroBannerProps {
  initialSlides?: HeroSlide[] | null;
}

export const HeroBanner: React.FC<HeroBannerProps> = ({ initialSlides }) => {
  // Dynamic CMS state initialized with SSR props or null
  const [dynamicSlides, setDynamicSlides] = useState<HeroSlide[] | null>(
    initialSlides && initialSlides.length > 0 ? initialSlides : null
  );

  const [{ current: currentSlide, prev: prevSlide }, setSlideState] = useState({
    current: 0,
    prev: 0,
  });
  // Defer offscreen hero slide mounts well past initial load so Slide 0 LCP wins 100% of bandwidth
  const [mountedSlides, setMountedSlides] = useState<boolean>(false);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    const id = setTimeout(() => setMountedSlides(true), 3500);
    return () => clearTimeout(id);
  }, []);

  // Auto-advance slide every 5 seconds
  const SLIDE_DURATION = 5000;

  // Hydrate dynamic slides only if SSR did not supply initial slides
  useEffect(() => {
    if (initialSlides && initialSlides.length > 0) return;
    let isMounted = true;

    async function loadLiveBanners() {
      try {
        const res = await apiFetch('/api/content/homepage');
        if (!res.ok) return;
        const json = await res.json();
        const rawSlides = json.content?.data?.heroSlides || json.content?.data?.slides;
        if (Array.isArray(rawSlides) && rawSlides.length > 0 && isMounted) {
          setDynamicSlides(rawSlides);
        }
      } catch (err) {
        console.warn('[HeroBanner] Offline or API unavailable; using static layout:', err);
      }
    }

    loadLiveBanners();

    return () => {
      isMounted = false;
    };
  }, [initialSlides]);

  // ==========================================================================
  // HYBRID CONTENT MERGING
  // Merge dynamic CMS slides over static structural base
  // ==========================================================================
  const activeDynamic = (dynamicSlides || []).filter((s) => s.isActive !== false);

  const effectiveSlides: HeroSlide[] = (
    activeDynamic.length > 0 ? activeDynamic : STATIC_HERO_SLIDES
  ).map((s, idx) => {
    const staticBase =
      STATIC_HERO_SLIDES.find((b) => b.id === s.id) ||
      STATIC_HERO_SLIDES[idx] ||
      STATIC_HERO_SLIDES[0];

    return {
      id: s.id || staticBase.id || `hero-slide-${idx + 1}`,
      badge: s.badge ?? s.eyebrow ?? staticBase.badge ?? 'ZIMOR ATELIER',
      title: s.title ?? s.headline ?? staticBase.title ?? '',
      subtitle: s.subtitle ?? s.description ?? staticBase.subtitle ?? '',
      image: s.image || s.editorialImage || '',
      mobileImage: s.mobileImage || '',
      ctaText: s.ctaText || staticBase.ctaText || 'Shop Collection',
      ctaLink: s.ctaLink || s.slug || staticBase.ctaLink || '/shop',
      isActive: s.isActive !== false,
      order: s.order ?? staticBase.order ?? idx + 1,
    };
  });

  const totalSlides = effectiveSlides.length;

  const goToSlide = useCallback((nextIdx: number) => {
    setSlideState((s) => ({ current: nextIdx, prev: s.current }));
  }, []);

  const handleNext = useCallback(() => {
    setSlideState((s) => ({
      current: (s.current + 1) % (totalSlides || 1),
      prev: s.current,
    }));
  }, [totalSlides]);

  const handlePrev = useCallback(() => {
    setSlideState((s) => ({
      current: (s.current - 1 + (totalSlides || 1)) % (totalSlides || 1),
      prev: s.current,
    }));
  }, [totalSlides]);

  useEffect(() => {
    if (totalSlides <= 1) return;
    let timer: ReturnType<typeof setInterval> | null = null;

    const syncTimer = () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      timer = setInterval(handleNext, SLIDE_DURATION);
    };

    syncTimer();
    document.addEventListener('visibilitychange', syncTimer);
    return () => {
      if (timer) clearInterval(timer);
      document.removeEventListener('visibilitychange', syncTimer);
    };
  }, [handleNext, totalSlides]);

  // Keep currentSlide within valid bounds if slides count changes
  useEffect(() => {
    if (currentSlide >= totalSlides && totalSlides > 0) {
      setSlideState({ current: 0, prev: 0 });
    }
  }, [currentSlide, totalSlides]);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const diff = touchStartX.current - e.changedTouches[0].clientX;
    if (Math.abs(diff) > 50) {
      if (diff > 0) {
        handleNext();
      } else {
        handlePrev();
      }
    }
    touchStartX.current = null;
  };

  return (
    <section
      className="relative w-full overflow-hidden bg-canvas-dark select-none group -mt-16 sm:-mt-20"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      aria-label="Editorial Hero Campaign"
    >
      {/* Viewport Canvas (Tucks under the transparent Cafuné header with pt-16 sm:pt-20) */}
      <div className="relative w-full h-[76svh] sm:h-[90vh] lg:h-screen min-h-[500px] sm:min-h-[640px] max-h-[680px] sm:max-h-[1020px] pt-16 sm:pt-20">
        {/* Coordinated Slide Layers with Smooth Cross-Dissolve */}
        {effectiveSlides.map((slide, index) => {
          const isCurrent = index === currentSlide;
          const isPrevious = index === prevSlide && prevSlide !== currentSlide;
          const titleText = slide.title || '';
          const subtitleText = slide.subtitle || '';
          const imageUrl = (slide.image || slide.editorialImage || '').trim();
          const mobileImageUrl = (slide.mobileImage || '').trim();
          const hasDedicatedMobile = Boolean(mobileImageUrl && mobileImageUrl !== imageUrl);
          const hasImage = Boolean(imageUrl || mobileImageUrl);
          const ctaLink = slide.ctaLink || '/shop';
          const ctaText = slide.ctaText || 'Shop Collection';

          return (
            <div
              key={slide.id || index}
              className={`absolute inset-0 transition-opacity ease-in-out ${isCurrent
                ? 'z-20 opacity-100 pointer-events-auto'
                : isPrevious
                  ? 'z-10 opacity-100 pointer-events-none'
                  : 'z-0 opacity-0 pointer-events-none'
                }`}
              style={{
                transitionDuration: '1800ms',
                transitionTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)',
              }}
            >
              {/* Background Editorial Image or Neutral Luxury Fallback */}
              <div className="absolute inset-0 overflow-hidden bg-[#141312]">
                {hasImage && (index === 0 || isCurrent || isPrevious || mountedSlides) ? (
                  hasDedicatedMobile ? (
                    (() => {
                      const desktopImg = getImageProps({
                        src: imageUrl || mobileImageUrl,
                        alt: titleText || 'Zimor World Editorial Campaign',
                        fill: true,
                        priority: index === 0,
                        sizes: '100vw',
                      });
                      const mobileImg = getImageProps({
                        src: mobileImageUrl,
                        alt: titleText || 'Zimor World Editorial Campaign',
                        fill: true,
                        priority: false,
                        sizes: '100vw',
                      });
                      return (
                        <picture className="block w-full h-full">
                          <source
                            media="(min-width: 768px)"
                            srcSet={desktopImg.props.srcSet || desktopImg.props.src}
                            sizes={desktopImg.props.sizes}
                          />
                          <img
                            {...mobileImg.props}
                            alt={titleText || 'Zimor World Editorial Campaign'}
                            fetchPriority={index === 0 ? 'high' : 'low'}
                            loading={index === 0 ? 'eager' : 'lazy'}
                            decoding="async"
                            className="w-full h-full object-cover object-center scale-100 transition-transform duration-[5000ms] ease-out"
                            style={{
                              ...mobileImg.props.style,
                              transform: isCurrent ? 'scale(1.035)' : 'scale(1.0)',
                            }}
                          />
                        </picture>
                      );
                    })()
                  ) : (
                    <Image
                      src={imageUrl || mobileImageUrl}
                      alt={titleText || 'Zimor World Editorial Campaign'}
                      fill
                      priority={index === 0}
                      fetchPriority={index === 0 ? 'high' : 'low'}
                      loading={index === 0 ? 'eager' : 'lazy'}
                      decoding="async"
                      sizes="100vw"
                      className="object-cover object-center scale-100 transition-transform duration-[5000ms] ease-out"
                      style={{
                        transform: isCurrent ? 'scale(1.035)' : 'scale(1.0)',
                      }}
                    />
                  )
                ) : (
                  /* Neutral Media Fallback: Preserves container & visual design when image is unavailable */
                  <div
                    className="w-full h-full bg-gradient-to-br from-[#1C1A18] via-[#141312] to-[#0E0D0C] flex items-center justify-center select-none"
                    aria-label={titleText || 'Zimor Atelier Campaign'}
                  >
                    <div className="text-center opacity-25 pointer-events-none transform -translate-y-6">
                      <div className="w-16 h-16 sm:w-20 sm:h-20 mx-auto rounded-full border border-white/20 flex items-center justify-center mb-3">
                        <Sparkles className="w-7 h-7 sm:w-8 sm:h-8 text-white/40" />
                      </div>
                      <span className="font-primary text-[10px] sm:text-xs uppercase tracking-[0.3em] text-white/50">
                        Zimor Atelier
                      </span>
                    </div>
                  </div>
                )}
                {/* Balanced gradient overlay so header and bottom-left typography remain crisp */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-black/30 pointer-events-none" />
              </div>

              {/* Bottom-Left Editorial Headline, Description & Pill CTA */}
              <div
                className={`absolute bottom-10 left-5 right-5 sm:right-auto sm:bottom-10 sm:left-8 md:bottom-14 md:left-12 lg:left-16 z-20 max-w-xl sm:max-w-2xl text-white transition-all ${isCurrent
                  ? 'opacity-100 translate-y-0 duration-[1200ms] delay-[250ms] ease-out'
                  : 'opacity-0 -translate-y-2 duration-[500ms] ease-in pointer-events-none'
                  }`}
                style={{
                  transitionTimingFunction: isCurrent
                    ? 'cubic-bezier(0.25, 1, 0.5, 1)'
                    : 'cubic-bezier(0.4, 0, 1, 1)',
                }}
              >
                {/* Editorial Headline (rendered only when slide provides visible title text) */}
                {titleText && (
                  <h2 className="font-primary text-[26px] sm:text-3xl md:text-5xl lg:text-6xl font-medium sm:font-semibold tracking-tight uppercase leading-[1.12] sm:leading-[1.05] mb-3 sm:mb-4 text-white drop-shadow-md whitespace-pre-line">
                    {titleText}
                  </h2>
                )}

                {/* Description Paragraph (Visible on tablet & desktop) */}
                {subtitleText && (
                  <p className="hidden sm:block text-xs sm:text-sm lg:text-base text-white/90 font-normal leading-relaxed max-w-lg mb-4 sm:mb-6 md:mb-8 drop-shadow-sm">
                    {subtitleText}
                  </p>
                )}

                {/* Pill Outline CTA Button */}
                <div>
                  <Link
                    href={ctaLink}
                    className="inline-flex items-center gap-1.5 sm:gap-2 px-6 py-2.5 sm:px-7 sm:py-3.5 rounded-full border border-white text-white hover:bg-white hover:text-ink font-primary text-[13px] sm:text-[13.5px] font-medium tracking-normal transition-all duration-300 shadow-md backdrop-blur-xs whitespace-nowrap"
                  >
                    <span>{ctaText}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          );
        })}

        {/* Subtle Slide Indicator Dots */}
        {totalSlides > 1 && (
          <div className="absolute bottom-3 sm:bottom-5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2">
            {effectiveSlides.map((slide, idx) => (
              <button
                key={slide.id || idx}
                onClick={() => goToSlide(idx)}
                aria-label={`Go to slide ${idx + 1}`}
                className={`h-1 rounded-full transition-all duration-700 cursor-pointer ${idx === currentSlide
                  ? 'w-7 bg-white shadow-sm'
                  : 'w-2 bg-white/40 hover:bg-white/70'
                  }`}
              />
            ))}
          </div>
        )}

        {/* Left & Right Edge Navigation Arrows (Tablet & Desktop; Mobile uses swipe + dots) */}
        {totalSlides > 1 && (
          <>
            <button
              type="button"
              onClick={handlePrev}
              className="hidden sm:flex absolute left-4 md:left-6 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full border border-white/30 hover:border-white bg-black/25 hover:bg-black/50 text-white items-center justify-center transition-all duration-200 backdrop-blur-xs shadow-md"
              aria-label="Previous slide"
            >
              <ChevronLeft className="w-5 h-5 stroke-[1.5]" />
            </button>
            <button
              type="button"
              onClick={handleNext}
              className="hidden sm:flex absolute right-4 md:right-6 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full border border-white/30 hover:border-white bg-black/25 hover:bg-black/50 text-white items-center justify-center transition-all duration-200 backdrop-blur-xs shadow-md"
              aria-label="Next slide"
            >
              <ChevronRight className="w-5 h-5 stroke-[1.5]" />
            </button>
          </>
        )}
      </div>
    </section>
  );
};
