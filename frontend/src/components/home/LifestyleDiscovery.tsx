'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, Sparkles, Video, Image as ImageIcon } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import {
  optimizeCloudinaryImageUrl,
  optimizeCloudinaryVideoUrl,
  toPublicMediaUrl,
} from '@/lib/cloudinaryUrl';
import type { ProfessionCardConfig, ProfessionCardId } from '@/types';

export interface LifestyleCardItem {
  id: string;
  name: string;
  subtitle: string;
  description?: string;
  silhouette: string;
  linkText?: string;
  href: string;
  editorialImage?: string;
  desktopImage?: string;
  mobileImage?: string;
  objectPosition?: string;
  alt?: string;
  topTitle?: string;
  eyebrow?: string;
  order?: number;
  isPublished?: boolean;
}

export interface LifestyleSectionData {
  isPublished?: boolean;
  eyebrow?: string;
  heading?: string;
  subheading?: string;
  exploreLink?: string;
  exploreText?: string;
  cards: LifestyleCardItem[];
}

export interface CraftedSectionData {
  isPublished?: boolean;
  heading?: string;
  description?: string;
  videoUrl?: string;
  posterUrl?: string;
  supportingImage?: string;
  supportingAlt?: string;
  ctaText?: string;
  ctaLink?: string;
}

interface LifestyleDiscoveryProps {
  initialLifestyle?: LifestyleSectionData | null;
  initialCrafted?: CraftedSectionData | null;
  initialProfessionCards?: ProfessionCardConfig[] | null;
  previewProfessionCards?: ProfessionCardConfig[] | null;
  previewCrafted?: CraftedSectionData | null;
  forcedViewport?: 'desktop' | 'tablet' | 'mobile';
  cardsOnlyPreview?: boolean;
  craftedOnlyPreview?: boolean;
  showCraftedVideoInPreview?: boolean;
  selectedPreviewCardId?: ProfessionCardId | null;
  onSelectPreviewCard?: (id: ProfessionCardId) => void;
}

// ============================================================================
// 1. HARD-CODED STATIC FRONTEND PRESENTATION & STRUCTURAL CONTENT
// These elements never depend on an API response or MongoDB to render.
// ============================================================================
export const STATIC_LIFESTYLE_CONFIG: LifestyleSectionData = {
  isPublished: true,
  eyebrow: 'FIND YOUR EVERYDAY MATCH',
  heading: 'Shop by Lifestyle',
  subheading:
    'Select your lifestyle to explore the silhouette engineered for your everyday rhythm, work focus, and travel escapes.',
  exploreLink: '/shop',
  exploreText: 'Explore All Silhouettes',
  cards: [
    {
      id: 'everyday',
      name: 'EVERYDAY',
      subtitle: 'For the everyday.',
      silhouette: 'The Classic Shoulder Bag',
      href: '/shop?section=everyday#everyday',
      topTitle: '',
      eyebrow: '',
      order: 1,
      isPublished: true,
    },
    {
      id: 'work',
      name: 'WORK',
      subtitle: 'For what lies ahead.',
      silhouette: 'The Rabota & Delo Totes',
      href: '/shop?section=work#work',
      topTitle: '',
      eyebrow: '',
      order: 2,
      isPublished: true,
    },
    {
      id: 'travel',
      name: 'TRAVEL',
      subtitle: 'For places beyond.',
      silhouette: 'The Rabota & Delo Totes',
      href: '/shop?section=travel#travel',
      topTitle: '',
      eyebrow: '',
      order: 3,
      isPublished: true,
    },
  ],
};

export const STATIC_CRAFTED_CONFIG: CraftedSectionData = {
  isPublished: true,
  heading: 'Crafted in India',
  description:
    'Rooted in centuries of master leatherworking traditions, every Zimor silhouette is meticulously crafted in the renowned artisan clusters of India. Combining generational hand-stitching with refined architectural precision, our craftsmen transform premium materials into enduring modern heirlooms.',
  ctaText: 'Discover More',
  ctaLink: '/about',
  supportingAlt: 'Crafted in India artisan heritage and leatherwork atelier',
};

export const LifestyleDiscovery: React.FC<LifestyleDiscoveryProps> = ({
  initialLifestyle,
  initialCrafted,
  initialProfessionCards,
  previewProfessionCards,
  previewCrafted,
  forcedViewport,
  cardsOnlyPreview = false,
  craftedOnlyPreview = false,
  showCraftedVideoInPreview = false,
  selectedPreviewCardId,
  onSelectPreviewCard,
}) => {
  const sectionRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const craftContainerRef = useRef<HTMLDivElement>(null);
  const craftVideoRef = useRef<HTMLVideoElement>(null);
  const isVisibleRef = useRef(false);
  const imgRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [activeMobileIndex, setActiveMobileIndex] = useState(0);
  const [shouldLoadCraftVideo, setShouldLoadCraftVideo] = useState(false);

  // Dynamic CMS state initialized with SSR props or null
  const [dynamicLifestyle, setDynamicLifestyle] = useState<LifestyleSectionData | null>(
    initialLifestyle || null
  );
  const [dynamicCrafted, setDynamicCrafted] = useState<CraftedSectionData | null>(
    initialCrafted || null
  );
  const [liveProfessionCards, setLiveProfessionCards] = useState<ProfessionCardConfig[] | null>(
    initialProfessionCards || null
  );
  const [craftVideoFailed, setCraftVideoFailed] = useState(false);

  // Hydrate dynamic data only if SSR props were not provided
  useEffect(() => {
    if (cardsOnlyPreview || craftedOnlyPreview || initialLifestyle || initialCrafted) return;
    let isMounted = true;
    apiFetch('/api/content/homepage')
      .then((res) => {
        if (!res.ok) return null;
        return res.json();
      })
      .then((data) => {
        if (!isMounted || !data?.content?.data) return;
        const pageData = data.content.data;
        if (pageData.lifestyle) {
          setDynamicLifestyle(pageData.lifestyle);
        }
        if (pageData.craftedInIndia) {
          setDynamicCrafted(pageData.craftedInIndia);
        }
      })
      .catch((err) => {
        console.warn('[LifestyleDiscovery] Offline or API unavailable; using static layout:', err);
      });

    return () => {
      isMounted = false;
    };
  }, [initialLifestyle, initialCrafted, cardsOnlyPreview]);

  // Keep live storefront profession cards fresh only when SSR didn't supply them
  useEffect(() => {
    if (
      cardsOnlyPreview ||
      craftedOnlyPreview ||
      previewProfessionCards ||
      (initialProfessionCards && initialProfessionCards.length > 0)
    ) {
      return;
    }
    let isMounted = true;
    apiFetch('/api/visual-media/profession')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!isMounted || !Array.isArray(data?.cards) || data.cards.length === 0) return;
        setLiveProfessionCards(data.cards);
      })
      .catch(() => {
        // Ignore transient offline errors; keep SSR initialProfessionCards
      });
    return () => {
      isMounted = false;
    };
  }, [cardsOnlyPreview, craftedOnlyPreview, previewProfessionCards, initialProfessionCards]);

  // Defer downloading the below-the-fold craftsmanship video until near the viewport
  useEffect(() => {
    const target = craftContainerRef.current;
    if (!target || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setShouldLoadCraftVideo(true);
          craftVideoRef.current?.play().catch(() => { });
        } else {
          craftVideoRef.current?.pause();
        }
      },
      { rootMargin: '250px 0px' }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  // Reconcile mounted video source and ensure playback starts when visible or previewed
  // ==========================================================================
  // HYBRID CONTENT MERGING
  // Combines static frontend layout/text with dynamic CMS media and overrides
  // ==========================================================================
  const effectiveCrafted = previewCrafted || dynamicCrafted;

  useEffect(() => {
    setCraftVideoFailed(false);
    const videoEl = craftVideoRef.current;
    if (!videoEl || (!shouldLoadCraftVideo && !showCraftedVideoInPreview)) return;
    try {
      videoEl.load();
      videoEl.play().catch(() => { });
    } catch {
      // Ignore autoplay blocks; muted inline video still buffers
    }
  }, [shouldLoadCraftVideo, showCraftedVideoInPreview, effectiveCrafted?.videoUrl]);
  const isLifestylePublished = dynamicLifestyle?.isPublished ?? STATIC_LIFESTYLE_CONFIG.isPublished;
  const isCraftedPublished = effectiveCrafted?.isPublished ?? STATIC_CRAFTED_CONFIG.isPublished;

  const lifestyleHeading = dynamicLifestyle?.heading || STATIC_LIFESTYLE_CONFIG.heading;
  const lifestyleSubheading = dynamicLifestyle?.subheading || STATIC_LIFESTYLE_CONFIG.subheading;
  const lifestyleExploreLink = dynamicLifestyle?.exploreLink || STATIC_LIFESTYLE_CONFIG.exploreLink;
  const lifestyleExploreText = dynamicLifestyle?.exploreText || STATIC_LIFESTYLE_CONFIG.exploreText;

  const effectiveProfessionCards = previewProfessionCards || liveProfessionCards;

  // Merge cards: Shop by Profession exclusively manages the 3 existing cards (everyday, work, travel)
  const mergedCards: LifestyleCardItem[] = (
    effectiveProfessionCards && effectiveProfessionCards.length > 0
      ? effectiveProfessionCards
      : dynamicLifestyle?.cards && dynamicLifestyle.cards.length > 0
        ? dynamicLifestyle.cards
        : STATIC_LIFESTYLE_CONFIG.cards
  ).map((card: any, idx) => {
    const staticBase =
      STATIC_LIFESTYLE_CONFIG.cards.find((c) => c.id === card.id) || STATIC_LIFESTYLE_CONFIG.cards[idx];
    const hasDedicatedDesktopField = 'desktopImage' in card;
    const rawDesktop = hasDedicatedDesktopField
      ? card.desktopImage || ''
      : card.editorialImage || '';
    const rawMobile = hasDedicatedDesktopField
      ? card.mobileImage || ''
      : '';

    const desktopImage = rawDesktop
      ? toPublicMediaUrl(rawDesktop, { fallback: rawDesktop })
      : '';
    const mobileImage = rawMobile
      ? toPublicMediaUrl(rawMobile, { fallback: rawMobile })
      : '';

    return {
      id: card.id || staticBase?.id || `lifestyle-${idx}`,
      name: card.name !== undefined && card.name !== '' ? card.name : staticBase?.name || 'LIFESTYLE',
      subtitle: card.subtitle !== undefined ? card.subtitle : staticBase?.subtitle || '',
      description: typeof card.description === 'string' ? card.description : '',
      silhouette:
        card.silhouette !== undefined ? card.silhouette : staticBase?.silhouette || '',
      linkText:
        typeof card.linkText === 'string' && card.linkText.trim()
          ? card.linkText.trim()
          : 'Explore',
      href: card.href || staticBase?.href || '/shop',
      editorialImage: desktopImage || mobileImage,
      desktopImage,
      mobileImage,
      objectPosition: card.objectPosition || '50% 50%',
      alt: card.alt || `${card.name || staticBase?.name || 'Lifestyle'}`,
      topTitle: card.topTitle ?? staticBase?.topTitle ?? '',
      eyebrow: card.eyebrow ?? staticBase?.eyebrow ?? '',
      order: card.order ?? staticBase?.order ?? idx + 1,
      isPublished: card.isPublished ?? staticBase?.isPublished ?? true,
    };
  });

  const visibleCards = mergedCards
    .filter((card) => card.isPublished !== false)
    .sort((a, b) => (a.order || 0) - (b.order || 0));

  // Crafted in India merged fields
  const craftedHeading = effectiveCrafted?.heading || STATIC_CRAFTED_CONFIG.heading;
  const craftedDescription = effectiveCrafted?.description || STATIC_CRAFTED_CONFIG.description;
  const craftedCtaText = effectiveCrafted?.ctaText || STATIC_CRAFTED_CONFIG.ctaText;
  const craftedCtaLink = effectiveCrafted?.ctaLink || STATIC_CRAFTED_CONFIG.ctaLink;
  const craftedVideoUrl = effectiveCrafted?.videoUrl || '';
  const craftedPosterUrl = effectiveCrafted?.posterUrl || '';
  const craftedSupportingImage = effectiveCrafted?.supportingImage || '';
  const craftedSupportingAlt = effectiveCrafted?.supportingAlt || STATIC_CRAFTED_CONFIG.supportingAlt;

  const handleTrackScroll = () => {
    if (!trackRef.current) return;
    const { scrollLeft, clientWidth } = trackRef.current;
    if (clientWidth === 0 || visibleCards.length === 0) return;
    const firstCard = trackRef.current.firstElementChild as HTMLElement;
    const cardWidth = firstCard?.clientWidth || clientWidth * 0.82;
    const gap = 14;
    const index = Math.round(scrollLeft / (cardWidth + gap));
    setActiveMobileIndex(Math.min(visibleCards.length - 1, Math.max(0, index)));
  };

  const scrollToPillar = (idx: number) => {
    if (!trackRef.current) return;
    const cardEl = trackRef.current.children[idx] as HTMLElement;
    if (cardEl) {
      cardEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  };

  // Parallax animation on desktop fine-pointer devices only; keeps mobile touch scrolling native
  useEffect(() => {
    if (cardsOnlyPreview || typeof window === 'undefined') return;
    const isFinePointer = window.matchMedia('(pointer: fine)').matches;
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!isFinePointer || prefersReducedMotion) return;

    let isTicking = false;

    const updateParallax = () => {
      if (!isVisibleRef.current) return;
      const windowHeight = window.innerHeight;
      const isDesktop = window.innerWidth >= 768;
      if (!isDesktop) return;

      imgRefs.current.forEach((imgEl, idx) => {
        if (!imgEl) return;
        const parentCard = imgEl.parentElement;
        if (!parentCard) return;

        const rect = parentCard.getBoundingClientRect();
        const elementCenter = rect.top + rect.height / 2;
        const viewportCenter = windowHeight / 2;
        const totalSpan = (windowHeight + rect.height) / 2;
        const rawProgress = (viewportCenter - elementCenter) / (totalSpan || 1);
        const p = Math.max(-0.9, Math.min(0.9, rawProgress));

        const speeds = [75, 95, 80];
        const offset = p * (speeds[idx % speeds.length] || 85);
        imgEl.style.transform = `translate3d(0, ${offset.toFixed(1)}px, 0)`;
      });
    };

    const handleScroll = () => {
      if (!isVisibleRef.current) return;
      if (!isTicking) {
        window.requestAnimationFrame(() => {
          updateParallax();
          isTicking = false;
        });
        isTicking = true;
      }
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        isVisibleRef.current = entry.isIntersecting;
        if (entry.isIntersecting) {
          updateParallax();
        }
      },
      { rootMargin: '150px 0px' }
    );

    if (sectionRef.current) {
      observer.observe(sectionRef.current);
    }

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleScroll, { passive: true });

    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
    };
  }, [visibleCards.length]);

  if (!isLifestylePublished && !isCraftedPublished) {
    return null;
  }

  return (
    <section
      ref={sectionRef}
      className={`${craftedOnlyPreview ? 'pt-0' : 'pt-10 sm:pt-14'
        } pb-0 bg-canvas overflow-x-clip content-auto`}
      aria-label="Shop by Lifestyle"
    >
      {/* 1. SHOP BY LIFESTYLE */}
      {!craftedOnlyPreview && isLifestylePublished && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Section Header */}
          <div className="mb-5 sm:mb-9">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2.5 sm:gap-3">
              <div>
                {lifestyleHeading && (
                  <h2 className="font-primary text-[22px] sm:text-3xl lg:text-4xl font-medium text-ink tracking-tight leading-tight">
                    {lifestyleHeading}
                  </h2>
                )}
                {lifestyleSubheading && (
                  <p className="text-[13px] sm:text-sm text-ink-secondary mt-1.5 font-normal max-w-xl leading-relaxed">
                    {lifestyleSubheading}
                  </p>
                )}
              </div>
              {lifestyleExploreLink && (
                <Link
                  href={lifestyleExploreLink}
                  className="inline-flex items-center gap-1.5 font-primary text-[13px] sm:text-sm font-medium tracking-normal text-ink hover:text-ink-muted transition-colors shrink-0 pt-0.5 sm:pt-0"
                >
                  <span>{lifestyleExploreText}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              )}
            </div>
          </div>

          {/* Editorial Photography Cards:
              - Mobile: Comfortable horizontal swipable carousel with natural peek (~74vw) & snap
              - Desktop: Pure 3-Column Luxury Grid (md:grid-cols-3) */}
          <div
            ref={trackRef}
            onScroll={handleTrackScroll}
            className={
              forcedViewport === 'mobile'
                ? 'flex overflow-x-auto snap-x snap-mandatory scroll-smooth no-scrollbar gap-3.5 pb-2 -mx-4 px-4 mb-3'
                : forcedViewport === 'tablet'
                  ? 'grid grid-cols-3 gap-3.5 pb-2 mb-6'
                  : forcedViewport === 'desktop'
                    ? 'grid grid-cols-3 gap-4 pb-2 mb-8'
                    : 'flex md:grid md:grid-cols-3 overflow-x-auto md:overflow-visible snap-x snap-mandatory scroll-smooth no-scrollbar gap-3.5 sm:gap-4 lg:gap-4 pb-2 -mx-4 px-4 sm:mx-0 sm:px-0 mb-3 sm:mb-8 md:mb-12'
            }
            style={{
              scrollbarWidth: 'none',
              msOverflowStyle: 'none',
              WebkitOverflowScrolling: 'touch',
              touchAction: 'pan-x pan-y',
              overscrollBehaviorX: 'contain',
              overscrollBehaviorY: 'auto',
            }}
          >
            {visibleCards.map((pillar, idx) => {
              const desktopSrc = (pillar.desktopImage || pillar.editorialImage || '').trim();
              const mobileSrc = (pillar.mobileImage || desktopSrc).trim();
              const hasImage =
                forcedViewport === 'mobile'
                  ? Boolean(mobileSrc)
                  : forcedViewport === 'desktop' || forcedViewport === 'tablet'
                    ? Boolean(desktopSrc)
                    : Boolean(desktopSrc || mobileSrc);
              const objectPosition = pillar.objectPosition || '50% 50%';
              const isSelectedPreview =
                cardsOnlyPreview && selectedPreviewCardId === pillar.id;

              const cardSizeClasses =
                forcedViewport === 'mobile'
                  ? 'h-[360px] w-[260px] shrink-0 snap-start rounded-xl'
                  : forcedViewport === 'tablet'
                    ? 'h-[440px] w-full rounded-xs'
                    : forcedViewport === 'desktop'
                      ? 'h-[560px] w-full rounded-xs'
                      : 'h-[360px] sm:h-[440px] md:h-[520px] lg:h-[600px] w-[74vw] min-w-[245px] max-w-[300px] sm:w-[320px] sm:max-w-none md:w-full shrink-0 snap-start rounded-xl md:rounded-xs';

              return (
                <Link
                  key={pillar.id || idx}
                  href={pillar.href || '/shop'}
                  onClick={(e) => {
                    if (cardsOnlyPreview) {
                      e.preventDefault();
                      if (
                        onSelectPreviewCard &&
                        (pillar.id === 'everyday' ||
                          pillar.id === 'work' ||
                          pillar.id === 'travel')
                      ) {
                        onSelectPreviewCard(pillar.id);
                      }
                    }
                  }}
                  className={`group relative ${cardSizeClasses} overflow-hidden text-left transition-all duration-500 cursor-pointer block border bg-[#1A1816] shadow-sm hover:shadow-lg ${isSelectedPreview
                    ? 'border-[#5146E5] ring-2 ring-[#5146E5]'
                    : 'border-line/20'
                    }`}
                >
                  {/* Inner Image Canvas: Oversized & Translates Smoothly Inside the Locked Fixed Container */}
                  <div
                    ref={(el) => {
                      imgRefs.current[idx] = el;
                    }}
                    className={`absolute ${cardsOnlyPreview
                      ? 'inset-0 h-full w-full'
                      : '-top-[20%] -bottom-[20%] left-0 right-0 h-[140%] w-full'
                      } will-change-transform pointer-events-none`}
                  >
                    {hasImage ? (
                      forcedViewport === 'mobile' ? (
                        <Image
                          src={mobileSrc}
                          alt={pillar.alt || pillar.name || 'Lifestyle Silhouette'}
                          fill
                          unoptimized
                          loading="lazy"
                          decoding="async"
                          sizes="280px"
                          className="object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                          style={{ objectPosition }}
                        />
                      ) : forcedViewport === 'desktop' || forcedViewport === 'tablet' ? (
                        <Image
                          src={desktopSrc}
                          alt={pillar.alt || pillar.name || 'Lifestyle Silhouette'}
                          fill
                          unoptimized
                          loading="lazy"
                          decoding="async"
                          sizes="420px"
                          className="object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                          style={{ objectPosition }}
                        />
                      ) : desktopSrc && mobileSrc && desktopSrc !== mobileSrc ? (
                        <>
                          <Image
                            src={desktopSrc}
                            alt={pillar.alt || pillar.name || 'Lifestyle Silhouette'}
                            fill
                            loading="lazy"
                            decoding="async"
                            sizes="33vw"
                            className="hidden md:block object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                            style={{ objectPosition }}
                          />
                          <Image
                            src={mobileSrc}
                            alt={pillar.alt || pillar.name || 'Lifestyle Silhouette'}
                            fill
                            loading="lazy"
                            decoding="async"
                            sizes="68vw"
                            className="block md:hidden object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                            style={{ objectPosition }}
                          />
                        </>
                      ) : (
                        <Image
                          src={desktopSrc || mobileSrc}
                          alt={pillar.alt || pillar.name || 'Lifestyle Silhouette'}
                          fill
                          loading="lazy"
                          decoding="async"
                          sizes="(max-width: 768px) 68vw, 33vw"
                          className="object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                          style={{ objectPosition }}
                        />
                      )
                    ) : (
                      /* Neutral Media Fallback: Preserves container & parallax without crashing */
                      <div
                        className="w-full h-full bg-[#181614] flex flex-col items-center justify-center p-6 text-center select-none"
                        aria-label={`${pillar.name} - ${pillar.silhouette}`}
                      >
                        <div className="w-12 h-12 rounded-full border border-white/10 flex items-center justify-center text-white/20 mb-2">
                          <Sparkles className="w-5 h-5" />
                        </div>
                        <span className="text-[10px] uppercase tracking-[0.25em] text-white/30 font-primary">
                          {pillar.name}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Balanced Vignette Gradient for Top Title & Bottom Content */}
                  <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-black/85 group-hover:from-black/60 group-hover:to-black/90 transition-opacity duration-300 pointer-events-none" />

                  {/* Top Title: 1-2 Word Representative Category Title (if present) */}
                  {pillar.topTitle && (
                    <div className="absolute top-4 sm:top-5 left-4 sm:left-5 z-10 pointer-events-none drop-shadow-[0_1.5px_3px_rgba(0,0,0,0.85)]">
                      <h4 className="font-primary font-semibold text-white text-base sm:text-lg lg:text-xl tracking-tight leading-tight">
                        {pillar.topTitle}
                      </h4>
                    </div>
                  )}

                  {/* Bottom Overlay Content */}
                  <div className="absolute bottom-0 left-0 right-0 p-4 sm:p-5 text-white z-10 space-y-1 sm:space-y-1.5 pointer-events-none drop-shadow-[0_1.5px_3px_rgba(0,0,0,0.85)]">
                    <h3 className="font-primary font-semibold text-white text-lg sm:text-xl lg:text-2xl leading-tight tracking-tight">
                      {pillar.name}
                    </h3>
                    <p className="font-secondary text-xs text-white/90 font-normal leading-relaxed line-clamp-1 sm:line-clamp-none">
                      {pillar.subtitle}
                    </p>
                    {pillar.description && pillar.description.trim() && (
                      <p className="font-secondary text-[11px] sm:text-xs text-white/80 font-normal leading-relaxed line-clamp-2">
                        {pillar.description}
                      </p>
                    )}

                    {/* Bottom Action Line */}
                    <div className="pt-2 border-t border-white/20 flex items-center justify-between text-xs pointer-events-auto">
                      <span className="font-primary font-medium text-white/90 flex items-center gap-1 group-hover:text-white text-[11.5px] sm:text-xs truncate pr-2">
                        <span>{pillar.silhouette}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 font-primary text-xs font-medium text-white/95 group-hover:text-white group-hover:translate-x-1 transition-all shrink-0">
                        <span>{pillar.linkText || 'Explore'}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>

          {/* Mobile Slide Position Indicators */}
          {visibleCards.length > 1 && (!forcedViewport || forcedViewport === 'mobile') && (
            <div
              className={`${forcedViewport === 'mobile' ? 'flex' : 'flex md:hidden'
                } items-center justify-center gap-1.5 mt-2 mb-8`}
            >
              {visibleCards.map((pillar, idx) => (
                <button
                  key={pillar.id || idx}
                  type="button"
                  onClick={() => scrollToPillar(idx)}
                  className={`h-1 transition-all duration-300 rounded-full ${activeMobileIndex === idx ? 'w-6 bg-ink' : 'w-1.5 bg-line hover:bg-ink-muted'
                    }`}
                  aria-label={`Go to slide - ${pillar.name}`}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* 2. CRAFTED IN INDIA: Strathberry/Cafuné-Style 50/50 Full-Width Split Showcase */}
      {!cardsOnlyPreview && isCraftedPublished && (
        <div className="w-full">
          <div
            className={`grid w-full ${forcedViewport === 'desktop'
              ? 'grid-cols-2 min-h-[640px]'
              : forcedViewport === 'tablet' || forcedViewport === 'mobile'
                ? 'grid-cols-1 min-h-[460px]'
                : 'grid-cols-1 lg:grid-cols-2 min-h-[460px] lg:min-h-[640px]'
              }`}
          >
            {/* Left 50%: Full Bleed Craftsmanship Video Container (Deferred until near viewport) */}
            <div
              ref={craftContainerRef}
              className={`relative w-full bg-[#1A1816] overflow-hidden ${forcedViewport === 'desktop'
                ? 'h-full min-h-[640px]'
                : forcedViewport === 'tablet'
                  ? 'h-[440px]'
                  : forcedViewport === 'mobile'
                    ? 'h-[300px]'
                    : 'h-[300px] sm:h-[460px] lg:h-full min-h-[300px] lg:min-h-[640px]'
                }`}
            >
              {craftedPosterUrl && craftedPosterUrl.trim() && (
                <Image
                  src={craftedPosterUrl}
                  alt={craftedHeading || 'Crafted in India'}
                  fill
                  unoptimized={Boolean(forcedViewport)}
                  loading="lazy"
                  decoding="async"
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  className="object-cover object-center"
                />
              )}
              {(!craftedOnlyPreview || showCraftedVideoInPreview) &&
                craftedVideoUrl &&
                craftedVideoUrl.trim() &&
                !craftVideoFailed &&
                (showCraftedVideoInPreview || shouldLoadCraftVideo) ? (
                <video
                  key={craftedVideoUrl}
                  ref={craftVideoRef}
                  autoPlay
                  loop
                  muted
                  playsInline
                  preload="metadata"
                  poster={
                    craftedPosterUrl && craftedPosterUrl.trim()
                      ? optimizeCloudinaryImageUrl(craftedPosterUrl, 1080)
                      : undefined
                  }
                  onError={() => setCraftVideoFailed(true)}
                  className="relative z-10 w-full h-full object-cover object-center"
                  aria-label={craftedHeading || 'Crafted in India video'}
                >
                  <source
                    src={optimizeCloudinaryVideoUrl(craftedVideoUrl)}
                    {...(!craftedVideoUrl.startsWith('blob:') ? { type: 'video/mp4' } : {})}
                  />
                  Your browser does not support the video tag.
                </video>
              ) : !(craftedPosterUrl && craftedPosterUrl.trim()) ? (
                /* Neutral Video Placeholder: Preserves 50% split dimensions when video is empty */
                <div
                  className="w-full h-full bg-[#161412] flex flex-col items-center justify-center p-8 text-center select-none"
                  aria-label="Artisanal Leather Craftsmanship"
                >
                  <div className="w-16 h-16 rounded-full border border-white/15 flex items-center justify-center text-white/30 mb-3">
                    <Video className="w-7 h-7 stroke-[1.5]" />
                  </div>
                  <p className="text-xs uppercase tracking-[0.2em] text-white/40 font-primary">
                    Atelier Craftsmanship
                  </p>
                </div>
              ) : null}
            </div>

            {/* Right 50%: Seamless Continuous Clean Editorial Panel */}
            <div
              className={`${forcedViewport === 'mobile'
                ? 'px-4 py-9'
                : forcedViewport === 'tablet'
                  ? 'p-12'
                  : forcedViewport === 'desktop'
                    ? 'p-16 xl:p-20'
                    : 'px-4 py-9 sm:p-14 lg:p-20 xl:p-24'
                } flex flex-col items-center justify-center text-center bg-white`}
            >
              {/* Title: Crafted in India (Static Heading) */}
              <h3
                className={`font-primary text-ink tracking-tight leading-[1.12] ${forcedViewport === 'mobile'
                  ? 'text-[26px] font-medium mb-5'
                  : forcedViewport === 'tablet'
                    ? 'text-[40px] font-normal mb-7'
                    : forcedViewport === 'desktop'
                      ? 'text-[48px] font-normal mb-8'
                      : 'text-[26px] sm:text-[42px] md:text-[52px] font-medium sm:font-normal mb-5 sm:mb-8'
                  }`}
              >
                {craftedHeading}
              </h3>

              {/* Inset Landscape Photograph Container: Dimensions strictly preserved to prevent layout shift */}
              <div className="relative w-full max-w-[460px] aspect-[3/2] overflow-hidden mb-5 sm:mb-8 bg-neutral-100 dark:bg-neutral-900 rounded-xs">
                {craftedSupportingImage && craftedSupportingImage.trim() ? (
                  <Image
                    src={craftedSupportingImage}
                    alt={craftedSupportingAlt || 'Crafted in India artisan heritage'}
                    fill
                    unoptimized={Boolean(forcedViewport)}
                    loading="lazy"
                    decoding="async"
                    sizes="(max-width: 768px) 92vw, 460px"
                    className="object-cover object-center"
                  />
                ) : (
                  /* Neutral Image Placeholder: Preserves aspect-[3/2] and margins */
                  <div
                    className="w-full h-full bg-[#F5F2EC] dark:bg-[#1E1C1A] flex flex-col items-center justify-center text-neutral-400 select-none"
                    aria-label="Artisan Heritage Atelier"
                  >
                    <ImageIcon className="w-8 h-8 opacity-40 stroke-[1.5] mb-2" />
                    <span className="text-[11px] uppercase tracking-wider text-neutral-400 font-primary">
                      Artisan Heritage
                    </span>
                  </div>
                )}
              </div>

              {/* Editorial Body Paragraph */}
              <p className="font-secondary text-[13px] sm:text-[14px] text-ink-secondary font-normal leading-[1.8] max-w-[440px] mx-auto text-center mb-6 sm:mb-8">
                {craftedDescription}
              </p>

              {/* Underlined Call to Action: Static label & dynamic destination */}
              {craftedCtaLink && (
                <Link
                  href={craftedCtaLink}
                  className="font-primary text-xs sm:text-sm font-medium tracking-normal text-ink hover:text-[#b4b4b4] underline underline-offset-8 transition-colors"
                >
                  {craftedCtaText || 'Discover More'}
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
