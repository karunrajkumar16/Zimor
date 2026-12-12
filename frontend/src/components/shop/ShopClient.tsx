'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useLenisScroll } from '@/components/layout/SmoothScroll';
import {
  X,
  Grid,
  LayoutGrid,
  Briefcase,
  Laptop,
  Sparkles,
  SlidersHorizontal,
  Check,
  RotateCcw,
  ChevronDown,
} from 'lucide-react';
import { useProducts } from '@/context/ProductContext';
import { ProductCard } from '@/components/product/ProductCard';
import { Product, Category } from '@/types';
import { apiFetch } from '@/lib/api';

const QuickViewModal = dynamic(() => import('@/components/product/QuickViewModal'), {
  ssr: false,
});

const LIFESTYLE_BASE_CONFIG = [
  {
    id: 'everyday',
    eyebrow: 'EVERYDAY',
    title: 'Everyday',
    archetype: 'EVERYDAY',
    tagline: 'For the everyday.',
    description:
      'Sleek crescent contours, refined underarm proportions, and luminous hardware engineered for effortless daily carrying and modern essentials.',
    specs: [
      'Fits iPad mini, phone & daily essentials',
      'Superior faux leather with refined trim',
      'Secure top zip & magnetic flap closure',
    ],
    horizontalImage: '',
    editorialImage: '',
    subtitleFilterText: 'Everyday Carry · Classic Silhouette',
    icon: Sparkles,
    slugs: ['zimor-classic-shoulder-bag'],
  },
  {
    id: 'work',
    eyebrow: 'WORK',
    title: 'Work',
    archetype: 'WORK',
    tagline: 'For what lies ahead.',
    description:
      'Dual-carry versatility with detachable sling, dedicated padded protection for laptops up to 16", and multi-compartment organization designed for focus and productivity.',
    specs: [
      'Dedicated cushioned protection for laptops up to 16"',
      'Dual grab handles + detachable crossbody sling',
      'Structured silhouette with protective base studs',
    ],
    horizontalImage: '',
    editorialImage: '',
    subtitleFilterText: 'Work & Focus · Laptop Totes Up to 16"',
    icon: Laptop,
    slugs: ['zimor-rabota-tote', 'zimor-delo-tote'],
  },
  {
    id: 'travel',
    eyebrow: 'TRAVEL',
    title: 'Travel',
    archetype: 'TRAVEL',
    tagline: 'For places beyond.',
    description:
      'Spacious capacity, secure top closures, and durable structured craftsmanship designed for weekend escapes, transit convenience, and journeys near and far.',
    specs: [
      'Spacious multi-compartment travel capacity',
      'Fits laptops up to 16" & travel essentials',
      'Upright stability with solid protective bottom studs',
    ],
    horizontalImage: '',
    editorialImage: '',
    subtitleFilterText: 'Travel & Transit · Structured Totes',
    icon: Briefcase,
    slugs: ['zimor-rabota-tote', 'zimor-delo-tote'],
  },
];

type LifestyleMediaMap = Record<string, { horizontalImage?: string; editorialImage?: string }>;

function extractLifestyleMap(ls: any): LifestyleMediaMap {
  const mapping: LifestyleMediaMap = {};
  if (!ls) return mapping;
  if (Array.isArray(ls.cards)) {
    ls.cards.forEach((c: any) => {
      if (c.id) {
        mapping[c.id] = {
          editorialImage: c.editorialImage || '',
          horizontalImage: c.horizontalImage || '',
        };
      }
    });
  }
  if (ls.subsections) {
    Object.keys(ls.subsections).forEach((k) => {
      mapping[k] = { ...mapping[k], ...ls.subsections[k] };
    });
  }
  return mapping;
}

interface ShopClientProps {
  initialProducts: Product[];
  initialCategories: Category[];
  initialLifestyleData?: any;
  initialCategorySlug?: string;
  initialSeoHeading?: string;
  initialSeoDescription?: string;
  breadcrumbLabel?: string;
}

export function ShopClient({
  initialProducts,
  initialCategories,
  initialLifestyleData,
  initialCategorySlug,
  initialSeoHeading,
  initialSeoDescription,
  breadcrumbLabel,
}: ShopClientProps) {
  const { products: contextProducts, categories: contextCategories, hydrateCatalog } = useProducts();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { scrollTo } = useLenisScroll();
  const initialCategory = searchParams.get('category') || initialCategorySlug || 'all';
  const initialProfession = searchParams.get('profession') || 'all';

  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory);
  const [selectedProfession, setSelectedProfession] = useState<string>(initialProfession);
  const [sortBy, setSortBy] = useState<'featured' | 'price-asc' | 'price-desc' | 'newest' | 'rating'>('featured');
  const [columns, setColumns] = useState<2 | 3>(3);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);

  const [dynamicLifestyle, setDynamicLifestyle] = useState<LifestyleMediaMap>(() =>
    extractLifestyleMap(initialLifestyleData)
  );

  // Sync SSR products/categories into global context without triggering duplicate API fetches
  useEffect(() => {
    if (initialProducts.length > 0) {
      hydrateCatalog(initialProducts, initialCategories);
    }
  }, [initialProducts, initialCategories, hydrateCatalog]);

  // Only fetch lifestyle media client-side if not passed from SSR
  useEffect(() => {
    if (initialLifestyleData) return;
    let isMounted = true;
    apiFetch('/api/content/homepage')
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!isMounted || !json?.content?.data?.lifestyle) return;
        setDynamicLifestyle(extractLifestyleMap(json.content.data.lifestyle));
      })
      .catch((err) => {
        console.warn('[ShopPage] Offline or API unavailable; using static layout:', err);
      });

    return () => {
      isMounted = false;
    };
  }, [initialLifestyleData]);

  // Synchronize query param changes during client-side Link transitions within /shop
  useEffect(() => {
    const cat = searchParams.get('category') || initialCategorySlug || 'all';
    const prof = searchParams.get('profession') || 'all';
    setSelectedCategory(cat);
    setSelectedProfession(prof);
  }, [searchParams, initialCategorySlug]);

  const products = contextProducts.length > 0 ? contextProducts : initialProducts;
  const categories = contextCategories.length > 0 ? contextCategories : initialCategories;

  const clearAllFilters = () => {
    setSelectedCategory('all');
    setSelectedProfession('all');
    if (searchParams.get('category') || searchParams.get('profession')) {
      router.replace('/shop', { scroll: false });
    }
  };

  const bagCategories = useMemo(() => {
    const base =
      categories.length > 0
        ? categories.filter((c) => !['everyday', 'work', 'travel'].includes(c.slug))
        : [
            { slug: 'tote-bags', name: 'Totes' },
            { slug: 'shoulder-bags', name: 'Shoulder Bags' },
          ];
    const seen = new Set(base.map((c) => c.slug));
    const extras: { slug: string; name: string }[] = [];
    for (const p of products) {
      const slug = (p.category || '').trim().toLowerCase();
      if (slug && !seen.has(slug)) {
        seen.add(slug);
        extras.push({
          slug,
          name:
            p.categoryLabel ||
            (slug === 'laptop-bags'
              ? 'Laptop Bags'
              : slug === 'handbags'
                ? 'Handbags'
                : slug === 'crossbody'
                  ? 'Crossbody Bags'
                  : slug),
        });
      }
    }
    return [...base, ...extras];
  }, [categories, products]);

  const lifestyleSubsections = useMemo(() => {
    return LIFESTYLE_BASE_CONFIG.map((cfg) => {
      const matched = cfg.slugs
        .map((slug) =>
          products.find(
            (p) =>
              p.slug === slug ||
              p.id === slug ||
              (slug === 'zimor-classic-shoulder-bag' &&
                (p.slug === 'zimor-classic-shoulder-bag' || p.id === 'zimor-classic-shoulder-bag-cream')) ||
              (slug === 'zimor-rabota-tote' &&
                (p.slug === 'zimor-rabota-tote' || p.id === 'zimor-rabota-tote-cognac')) ||
              (slug === 'zimor-delo-tote' &&
                (p.slug === 'zimor-delo-tote' || p.id === 'zimor-delo-tote-rust'))
          )
        )
        .filter((p): p is Product => Boolean(p));

      const fallbackProducts = matched.length > 0 ? matched : products.slice(0, cfg.slugs.length);
      const dynamicMedia = dynamicLifestyle[cfg.id];
      const horizontalImage = (dynamicMedia?.horizontalImage || cfg.horizontalImage || '').trim();
      const editorialImage = (dynamicMedia?.editorialImage || cfg.editorialImage || '').trim();

      return {
        ...cfg,
        horizontalImage,
        editorialImage,
        number: '',
        products: fallbackProducts,
      };
    });
  }, [products, dynamicLifestyle]);

  const categoryCounts = useMemo(() => {
    const total = products.length;
    const totes = products.filter((p) => {
      const cat = (p.category || '').toLowerCase();
      const catLabel = (p.categoryLabel || '').toLowerCase();
      const name = (p.name || '').toLowerCase();
      return cat === 'tote-bags' || catLabel.includes('tote') || name.includes('tote');
    }).length;

    const laptop = products.filter((p) => {
      const cat = (p.category || '').toLowerCase();
      const catLabel = (p.categoryLabel || '').toLowerCase();
      const name = (p.name || '').toLowerCase();
      return (
        cat === 'laptop-bags' ||
        catLabel.includes('laptop') ||
        Boolean(p.laptopCompatibility) ||
        name.includes('laptop') ||
        name.includes('rabota')
      );
    }).length;

    const shoulder = products.filter((p) => {
      const cat = (p.category || '').toLowerCase();
      const catLabel = (p.categoryLabel || '').toLowerCase();
      const name = (p.name || '').toLowerCase();
      return (
        cat === 'shoulder-bags' ||
        catLabel.includes('shoulder') ||
        name.includes('shoulder') ||
        name.includes('classic')
      );
    }).length;

    return { total, totes, laptop, shoulder };
  }, [products]);

  const filteredProducts = useMemo(() => {
    let result = [...products];

    if (selectedCategory !== 'all') {
      result = result.filter((p) => {
        const cat = (p.category || '').toLowerCase();
        const catLabel = (p.categoryLabel || '').toLowerCase();
        const name = (p.name || '').toLowerCase();

        if (selectedCategory === 'office-bags') {
          return (
            cat === 'office-bags' ||
            cat === 'tote-bags' ||
            catLabel.includes('office') ||
            catLabel.includes('tote') ||
            name.includes('delo') ||
            name.includes('rabota')
          );
        }
        if (selectedCategory === 'tote-bags') {
          return cat === 'tote-bags' || catLabel.includes('tote') || name.includes('tote');
        }
        if (selectedCategory === 'laptop-bags') {
          return (
            cat === 'laptop-bags' ||
            catLabel.includes('laptop') ||
            Boolean(p.laptopCompatibility) ||
            name.includes('laptop') ||
            name.includes('rabota')
          );
        }
        if (selectedCategory === 'shoulder-bags') {
          return (
            cat === 'shoulder-bags' ||
            catLabel.includes('shoulder') ||
            name.includes('shoulder') ||
            name.includes('classic')
          );
        }
        if (selectedCategory === 'crossbody' || selectedCategory === 'crossbody-bags') {
          return (
            cat === 'crossbody' ||
            cat === 'crossbody-bags' ||
            catLabel.includes('crossbody') ||
            name.includes('crossbody')
          );
        }
        return cat === selectedCategory || catLabel.includes(selectedCategory);
      });
    }

    if (selectedProfession !== 'all') {
      if (selectedProfession === 'everyday' || selectedProfession === 'corporate-executive') {
        result = result.filter(
          (p) =>
            (p.slug && p.slug.startsWith('zimor-classic')) ||
            (p.id && p.id.startsWith('zimor-classic')) ||
            p.category === 'shoulder-bags' ||
            (p.suitableProfessions && p.suitableProfessions.includes(selectedProfession))
        );
      } else if (
        selectedProfession === 'work' ||
        selectedProfession === 'tech-transit' ||
        selectedProfession === 'tech-founder' ||
        selectedProfession === 'travel' ||
        selectedProfession === 'creative-studio' ||
        selectedProfession === 'creative-director'
      ) {
        result = result.filter(
          (p) =>
            (p.slug && (p.slug.startsWith('zimor-rabota') || p.slug.startsWith('zimor-delo'))) ||
            (p.id && (p.id.startsWith('zimor-rabota') || p.id.startsWith('zimor-delo'))) ||
            p.category === 'laptop-bags' ||
            p.category === 'tote-bags' ||
            (p.suitableProfessions && p.suitableProfessions.includes(selectedProfession))
        );
      } else {
        result = result.filter(
          (p) => p.suitableProfessions && p.suitableProfessions.includes(selectedProfession)
        );
      }
    }

    switch (sortBy) {
      case 'price-asc':
        result.sort((a, b) => a.price - b.price);
        break;
      case 'price-desc':
        result.sort((a, b) => b.price - a.price);
        break;
      case 'newest':
        result.sort((a, b) => {
          const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          return dateB - dateA;
        });
        break;
      case 'rating':
        result.sort((a, b) => (b.averageRating || 0) - (a.averageRating || 0));
        break;
      case 'featured':
      default:
        result.sort((a, b) => {
          const hasOrderA = typeof a.sortOrder === 'number' && Number.isFinite(a.sortOrder);
          const hasOrderB = typeof b.sortOrder === 'number' && Number.isFinite(b.sortOrder);
          if (hasOrderA && hasOrderB) {
            return (a.sortOrder as number) - (b.sortOrder as number);
          }
          if (hasOrderA) return -1;
          if (hasOrderB) return 1;
          if (!a.isComingSoon && b.isComingSoon) return -1;
          if (a.isComingSoon && !b.isComingSoon) return 1;
          return (b.isFeatured ? 1 : 0) - (a.isFeatured ? 1 : 0);
        });
        break;
    }

    return result;
  }, [products, selectedCategory, selectedProfession, sortBy]);

  const hasActiveFilters = selectedCategory !== 'all' || selectedProfession !== 'all';

  const activeFilterTitle = useMemo(() => {
    if (selectedCategory !== 'all') {
      const match = categories.find((c) => c.slug === selectedCategory);
      if (match) return match.name;
      return selectedCategory
        .split('-')
        .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
        .join(' ');
    }
    if (selectedProfession !== 'all') {
      const match = lifestyleSubsections.find((p) => p.id === selectedProfession);
      return match ? match.archetype : selectedProfession;
    }
    return '';
  }, [selectedCategory, selectedProfession, categories, lifestyleSubsections]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const timers: ReturnType<typeof setTimeout>[] = [];
    let cancelled = false;

    const scrollToTarget = () => {
      const hash = window.location.hash ? window.location.hash.slice(1) : '';
      const sectionParam = searchParams.get('section') || '';

      let targetId = hash;
      if (!targetId && sectionParam) {
        if (sectionParam === 'everyday' || sectionParam === 'corporate-executive') targetId = 'everyday';
        else if (sectionParam === 'work' || sectionParam === 'tech-transit') targetId = 'work';
        else if (sectionParam === 'travel' || sectionParam === 'creative-studio') targetId = 'travel';
        else if (sectionParam === 'lifestyle' || sectionParam === 'profession') targetId = 'lifestyle';
        else targetId = sectionParam;
      }

      if (!targetId) return;

      let attempts = 0;
      const pollAndScroll = () => {
        if (cancelled) return;
        const el =
          document.getElementById(targetId) ||
          (targetId === 'profession' ? document.getElementById('lifestyle') : null);

        if (el) {
          const header = document.querySelector('header');
          const headerHeight = header ? header.offsetHeight : 80;
          const rect = el.getBoundingClientRect();
          if (Math.abs(rect.top - headerHeight) > 8) {
            scrollTo(el, { offset: -headerHeight, duration: 0.9 });
          }
        } else if (attempts < 25) {
          attempts++;
          timers.push(setTimeout(pollAndScroll, 50));
        }
      };

      timers.push(setTimeout(pollAndScroll, 60));
    };

    scrollToTarget();
    window.addEventListener('hashchange', scrollToTarget);
    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
      window.removeEventListener('hashchange', scrollToTarget);
    };
  }, [searchParams, scrollTo]);

  return (
    <div className="bg-white text-ink min-h-screen">
      {/* SECTION 1: ALL PRODUCTS COLLECTION */}
      <section className="pt-3 sm:pt-4 pb-14 sm:pb-20 bg-white" aria-label="All Products Collection">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <nav className="text-[11px] uppercase tracking-[0.2em] text-ink-muted flex items-center gap-2 mb-1.5 font-secondary">
            <Link href="/" className="hover:text-ink transition-colors">
              Home
            </Link>
            <span className="text-ink-muted">/</span>
            {breadcrumbLabel ? (
              <>
                <Link href="/shop" className="hover:text-ink transition-colors">
                  Collection
                </Link>
                <span className="text-ink-muted">/</span>
                <span className="text-ink font-semibold">{breadcrumbLabel}</span>
              </>
            ) : (
              <span className="text-ink font-semibold">Collection</span>
            )}
          </nav>

          <div className="flex flex-col md:flex-row md:items-end justify-between gap-1 sm:gap-4 mb-3 sm:mb-5">
            <div>
              <h1 className="font-primary text-2xl sm:text-[40px] lg:text-[46px] font-normal text-ink tracking-tight leading-tight">
                {initialSeoHeading || "Women's Handbags, Work Tote Bags & Shoulder Bags"}
              </h1>
              <p className="hidden sm:block text-xs sm:text-[13px] text-ink-muted mt-1 max-w-2xl font-normal leading-relaxed">
                {initialSeoDescription ||
                  'Explore Zimor World structured work tote bags fitting laptops up to 16 inches and everyday crescent shoulder bags in Superior Faux Leather.'}
              </p>
            </div>
            <p className="text-[11px] sm:text-xs text-ink-muted font-secondary shrink-0">
              Showing <strong>{filteredProducts.length}</strong> of {categoryCounts.total} silhouettes
            </p>
          </div>

          <div className="mb-6 sm:mb-8 space-y-2.5 sm:space-y-0 sm:flex sm:items-center sm:justify-between sm:gap-4 sm:bg-canvas sm:border sm:border-line sm:rounded-lg sm:p-4 sm:shadow-xs relative z-20">
            <div className="flex items-center gap-2 overflow-x-auto scrollbar-none no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 py-1">
              <div className="hidden sm:flex items-center gap-1.5 text-ink-muted font-medium pr-1 text-xs shrink-0">
                <SlidersHorizontal className="w-3.5 h-3.5 text-black" />
                <span>Filter:</span>
              </div>

              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className={`px-3 sm:px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-all ${
                  selectedCategory === 'all'
                    ? 'bg-ink text-white shadow-xs'
                    : 'bg-white border border-line text-ink-secondary hover:text-ink hover:border-ink/40'
                }`}
              >
                All ({products.length})
              </button>
              {bagCategories.map((cat) => {
                const count = products.filter((p) => {
                  const pCat = (p.category || '').toLowerCase();
                  const pLabel = (p.categoryLabel || '').toLowerCase();
                  const pName = (p.name || '').toLowerCase();
                  return (
                    pCat === cat.slug ||
                    pLabel.includes(cat.name.toLowerCase()) ||
                    pName.includes(cat.name.toLowerCase())
                  );
                }).length;

                return (
                  <button
                    key={cat.slug}
                    type="button"
                    onClick={() => setSelectedCategory(cat.slug)}
                    className={`px-3 sm:px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-all ${
                      selectedCategory === cat.slug
                        ? 'bg-ink text-white shadow-xs'
                        : 'bg-white border border-line text-ink-secondary hover:text-ink hover:border-ink/40'
                    }`}
                  >
                    {cat.name} ({count})
                  </button>
                );
              })}

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="hidden sm:inline-flex items-center gap-1 text-xs text-black hover:text-[#b4b4b4] hover:underline font-medium ml-1 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 pt-2.5 sm:pt-0 border-t border-line/60 sm:border-0 text-xs">
              <div className="flex items-center gap-2">
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="sm:hidden inline-flex items-center gap-1 text-[11px] font-medium text-black bg-neutral-100 border border-[#b4b4b4] px-2.5 py-1 rounded-full whitespace-nowrap shrink-0 transition-colors"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 ml-auto sm:ml-0">
                <div className="relative inline-flex items-center">
                  <label htmlFor="shop-sort" className="text-ink-muted hidden sm:inline text-xs mr-1.5">
                    Sort:
                  </label>
                  <select
                    id="shop-sort"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as any)}
                    className="appearance-none bg-white border border-line text-xs py-1.5 pl-3 pr-7 rounded-full text-ink font-medium focus:outline-none focus:border-ink transition-colors cursor-pointer shadow-2xs"
                  >
                    <option value="featured">Featured First</option>
                    <option value="price-asc">Price: Low to High</option>
                    <option value="price-desc">Price: High to Low</option>
                    <option value="newest">Newest First</option>
                    <option value="rating">Top Rated (4.8+)</option>
                  </select>
                  <ChevronDown className="w-3 h-3 text-ink-muted absolute right-2 pointer-events-none" />
                </div>

                <div className="hidden sm:flex items-center border border-line rounded-full bg-white p-0.5">
                  <button
                    type="button"
                    onClick={() => setColumns(2)}
                    className={`p-1.5 rounded-full transition-colors ${
                      columns === 2 ? 'bg-ink text-white shadow-xs' : 'text-ink-muted hover:text-ink'
                    }`}
                    title="2 Columns (Editorial)"
                    aria-label="2 Columns"
                  >
                    <Grid className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setColumns(3)}
                    className={`p-1.5 rounded-full transition-colors ${
                      columns === 3 ? 'bg-ink text-white shadow-xs' : 'text-ink-muted hover:text-ink'
                    }`}
                    title="3 Columns (Grid)"
                    aria-label="3 Columns"
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {hasActiveFilters && (
            <div className="hidden sm:flex items-center justify-between p-3 sm:p-3.5 mb-6 rounded-md bg-canvas border border-line/80">
              <div className="flex items-center gap-2 flex-wrap text-xs">
                <span className="text-ink-muted">Filtered by:</span>
                <span className="inline-flex items-center gap-1 font-semibold text-ink bg-white px-2.5 py-0.5 rounded-full border border-line">
                  {activeFilterTitle}
                  <button type="button" onClick={clearAllFilters} aria-label="Clear filter">
                    <X className="w-3 h-3 text-ink-muted hover:text-ink" />
                  </button>
                </span>
                <span className="text-ink-muted">({filteredProducts.length} silhouettes found)</span>
              </div>
              <button
                type="button"
                onClick={clearAllFilters}
                className="text-xs font-semibold text-black hover:text-[#b4b4b4] hover:underline"
              >
                View All 6 Silhouettes →
              </button>
            </div>
          )}

          {filteredProducts.length > 0 ? (
            <div
              className={`grid gap-x-3.5 gap-y-5 md:gap-x-5 md:gap-y-8 lg:gap-x-6 lg:gap-y-9 xl:gap-x-7 relative z-10 ${
                columns === 2
                  ? 'grid-cols-2 md:grid-cols-2 md:max-w-[564px] md:mx-auto'
                  : 'grid-cols-2 md:grid-cols-3 md:max-w-[700px] lg:max-w-[780px] xl:max-w-[860px] md:mx-auto'
              }`}
            >
              {filteredProducts.map((product, index) => (
                <div key={product.id} className="w-full md:max-w-[268px] md:mx-auto min-w-0">
                  <ProductCard
                    product={product}
                    priority={index === 0}
                    columns={columns}
                    collectionCompact
                    onQuickView={(p) => setQuickViewProduct(p)}
                  />
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-16 sm:py-20 bg-canvas rounded-lg border border-line space-y-4">
              <h2 className="text-lg font-primary font-normal text-ink">
                No silhouettes match your selected filters
              </h2>
              <p className="text-xs text-ink-muted max-w-md mx-auto font-normal">
                Reset your filter criteria to display the full permanent collection of six bags.
              </p>
              <button
                type="button"
                onClick={clearAllFilters}
                className="inline-flex items-center gap-2 bg-ink text-white text-xs font-semibold uppercase tracking-[0.16em] py-2.5 px-6 rounded-full hover:bg-ink/85 transition-colors"
              >
                <span>Reset Filters</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {/* SECTION 2: SHOP BY LIFESTYLE */}
      <section
        id="lifestyle"
        className="pt-8 sm:pt-12 pb-16 sm:pb-24 bg-canvas border-t border-line scroll-mt-0 relative content-auto"
        aria-label="Shop by Lifestyle"
      >
        <span id="profession" className="sr-only" />
        <span id="shop-by-profession" className="sr-only" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-12 sm:mb-16">
            <p className="text-[11px] sm:text-xs uppercase tracking-[0.25em] text-black font-bold mb-1.5 font-secondary">
              Curated For Your Routine &amp; Beyond
            </p>
            <h2 className="font-primary text-[34px] sm:text-[42px] lg:text-[48px] font-normal text-ink tracking-tight leading-none">
              Shop by Lifestyle
            </h2>
            <p className="text-xs sm:text-sm text-ink-muted mt-2 max-w-2xl font-normal leading-relaxed">
              Three distinct carry archetypes engineered with specific tech dimensions, internal partitions, and ergonomic drops. Explore the curated silhouettes for each lifestyle below.
            </p>
          </div>

          <div className="space-y-16 sm:space-y-24">
            {lifestyleSubsections.map((subsection) => {
              const IconComp = subsection.icon;

              return (
                <div
                  key={subsection.id}
                  id={subsection.id}
                  className="pt-8 sm:pt-10 border-t border-line/70 scroll-mt-20 sm:scroll-mt-24 relative"
                >
                  {subsection.id === 'everyday' && (
                    <>
                      <span id="corporate-executive" className="sr-only" />
                      <span id="01-everyday" className="sr-only" />
                    </>
                  )}
                  {subsection.id === 'work' && (
                    <>
                      <span id="tech-transit" className="sr-only" />
                      <span id="02-work" className="sr-only" />
                    </>
                  )}
                  {subsection.id === 'travel' && (
                    <>
                      <span id="creative-studio" className="sr-only" />
                      <span id="03-travel" className="sr-only" />
                    </>
                  )}

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 lg:gap-10 items-stretch">
                    <div className="lg:col-span-6 flex flex-col justify-between space-y-6 sm:space-y-8">
                      <div className="relative w-full aspect-[4/3] sm:aspect-[21/9] lg:aspect-[16/9] min-h-[290px] sm:min-h-[250px] overflow-hidden border-0 bg-ink group rounded-none">
                        {Boolean(subsection.horizontalImage) ? (
                          <Image
                            src={subsection.horizontalImage}
                            alt={`${subsection.archetype}`}
                            fill
                            loading="lazy"
                            decoding="async"
                            sizes="(max-width: 1024px) 100vw, 50vw"
                            className="object-cover object-center"
                          />
                        ) : (
                          <div
                            className="w-full h-full bg-gradient-to-br from-[#1C1A18] via-[#141312] to-[#0E0D0C] flex items-center justify-center select-none"
                            aria-label={`${subsection.archetype} Lifestyle`}
                          >
                            <div className="text-center opacity-25 pointer-events-none transform -translate-y-4">
                              <div className="w-12 h-12 mx-auto rounded-full border border-white/20 flex items-center justify-center mb-2">
                                <IconComp className="w-5 h-5 text-white/50" />
                              </div>
                              <span className="font-primary text-[10px] uppercase tracking-[0.25em] text-white/50">
                                {subsection.archetype}
                              </span>
                            </div>
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/55 to-black/25 pointer-events-none" />
                        <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/45 to-transparent pointer-events-none" />

                        <div className="absolute inset-0 p-5 sm:p-7 lg:p-8 flex flex-col justify-end text-white z-10">
                          <div className="flex items-center gap-2 mb-2">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 backdrop-blur-md border border-white/25 text-white text-[10px] uppercase tracking-[0.22em] font-primary font-semibold">
                              <IconComp className="w-3.5 h-3.5 text-[#b4b4b4]" />
                              <span>{subsection.archetype}</span>
                            </span>
                          </div>

                          <h3 className="font-primary text-[24px] sm:text-[30px] lg:text-[34px] font-normal text-white tracking-tight leading-[1.1] mb-1 sm:mb-1.5">
                            {subsection.archetype}
                          </h3>

                          <p className="text-xs sm:text-sm text-white/90 italic font-primary mb-2 sm:mb-2.5">
                            “{subsection.tagline}”
                          </p>

                          <p className="text-xs sm:text-[13px] text-white/85 leading-relaxed font-normal max-w-lg mb-3">
                            {subsection.description}
                          </p>

                          <div className="flex flex-wrap gap-1.5 sm:gap-2">
                            {subsection.specs.map((spec, specIdx) => (
                              <span
                                key={specIdx}
                                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-black/40 backdrop-blur-md border border-white/20 text-white/95 text-[10px] sm:text-[11px] font-secondary"
                              >
                                <Check className="w-3.5 h-3.5 text-[#b4b4b4]" />
                                <span>{spec}</span>
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="space-y-3">
                        <div className="flex items-center justify-between border-b border-line pb-2">
                          <p className="text-[11px] uppercase tracking-[0.18em] text-black font-bold font-secondary">
                            Matching Silhouettes
                          </p>
                          <p className="text-[11px] text-ink-muted font-secondary">
                            Showing {subsection.products.length} {subsection.products.length === 1 ? 'model' : 'models'} · {subsection.subtitleFilterText}
                          </p>
                        </div>
                        <div className="grid grid-cols-2 gap-3.5 sm:gap-5">
                          {subsection.products.map((product) => (
                            <ProductCard
                              key={product.id}
                              product={product}
                              columns={2}
                              collectionCompact
                              onQuickView={(p) => setQuickViewProduct(p)}
                            />
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="lg:col-span-6 relative w-full h-full min-h-[480px] sm:min-h-[560px] lg:min-h-[660px] overflow-hidden border-0 bg-ink group rounded-none">
                      {Boolean(subsection.editorialImage) ? (
                        <Image
                          src={subsection.editorialImage}
                          alt={`${subsection.archetype} - ${subsection.tagline}`}
                          fill
                          loading="lazy"
                          decoding="async"
                          sizes="(max-width: 1024px) 100vw, 50vw"
                          className="object-cover object-[center_24%]"
                        />
                      ) : (
                        <div
                          className="w-full h-full bg-gradient-to-br from-[#1C1A18] via-[#141312] to-[#0E0D0C] flex items-center justify-center select-none"
                          aria-label={`${subsection.archetype} Editorial`}
                        >
                          <div className="text-center opacity-25 pointer-events-none">
                            <div className="w-16 h-16 mx-auto rounded-full border border-white/20 flex items-center justify-center mb-3">
                              <IconComp className="w-7 h-7 text-white/50" />
                            </div>
                            <span className="font-primary text-[10px] uppercase tracking-[0.25em] text-white/50">
                              {subsection.archetype} Editorial
                            </span>
                          </div>
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent pointer-events-none" />

                      <div className="absolute bottom-5 left-5 right-5 z-10 text-white">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/60 backdrop-blur-md text-white/95 text-[10px] uppercase tracking-[0.2em] font-primary font-semibold border border-white/20">
                          <IconComp className="w-3.5 h-3.5 text-[#b4b4b4]" />
                          <span>{subsection.archetype} · {subsection.tagline}</span>
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {quickViewProduct && (
        <QuickViewModal
          product={quickViewProduct}
          onClose={() => setQuickViewProduct(null)}
        />
      )}
    </div>
  );
}
