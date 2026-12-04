'use client';

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  Star,
  Search,
  CheckCircle,
  Trash2,
  Eye,
  ShieldCheck,
  MessageSquare,
  Camera,
  ExternalLink,
  X,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAdminTheme } from '@/context/AdminThemeContext';
import { optimizeCloudinaryImageUrl, optimizeCloudinaryVideoUrl } from '@/lib/cloudinaryUrl';
import type { AdminReviewStats, CustomerReview, ReviewMediaItem } from '@/types';

interface AdminReviewRow extends CustomerReview {
  productLinkSlug?: string;
}

interface AdminProductOption {
  id: string;
  slug: string;
  name: string;
}

const DEFAULT_STATS: AdminReviewStats = {
  totalReviews: 0,
  approvedReviews: 0,
  pendingReviews: 0,
  rejectedReviews: 0,
  averageRating: 0,
  averageApprovedRating: 0,
};

export default function AdminReviewsPage() {
  const { isDark } = useAdminTheme();

  const [reviews, setReviews] = useState<AdminReviewRow[]>([]);
  const [products, setProducts] = useState<AdminProductOption[]>([]);
  const [stats, setStats] = useState<AdminReviewStats>(DEFAULT_STATS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Query state
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedProductSlug, setSelectedProductSlug] = useState<string>('all');
  const [ratingFilter, setRatingFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'highest' | 'lowest'>('newest');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const limit = 15;

  // Searchable Product Dropdown state
  const [isProductMenuOpen, setIsProductMenuOpen] = useState(false);
  const [productSearch, setProductSearch] = useState('');
  const productMenuRef = useRef<HTMLDivElement | null>(null);

  // Action / modal state
  const [mutatingId, setMutatingId] = useState<string | null>(null);
  const [selectedReview, setSelectedReview] = useState<AdminReviewRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminReviewRow | null>(null);
  const [zoomMedia, setZoomMedia] = useState<ReviewMediaItem | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  // Close product dropdown on outside click
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (productMenuRef.current && !productMenuRef.current.contains(e.target as Node)) {
        setIsProductMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const reviewsAbortRef = useRef<AbortController | null>(null);

  const fetchReviews = useCallback(async () => {
    reviewsAbortRef.current?.abort();
    const controller = new AbortController();
    reviewsAbortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(limit),
        sort: sortBy,
      });
      if (debouncedSearch) params.set('search', debouncedSearch);
      if (selectedProductSlug !== 'all') params.set('productSlug', selectedProductSlug);
      if (ratingFilter !== 'all') params.set('rating', ratingFilter);

      const res = await apiFetch(`/api/reviews/admin?${params.toString()}`, {
        cache: 'no-store',
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (controller.signal.aborted) return;
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load reviews');
      }

      setReviews(Array.isArray(data.reviews) ? data.reviews : []);
      if (Array.isArray(data.products)) {
        setProducts(data.products);
      }
      setStats(data.stats || DEFAULT_STATS);
      setTotal(Number(data.total || 0));
      setTotalPages(Math.max(1, Number(data.totalPages || 1)));
    } catch (err: any) {
      if (controller.signal.aborted || err?.name === 'AbortError') return;
      setError(err.message || 'Unable to load customer reviews.');
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [page, debouncedSearch, selectedProductSlug, ratingFilter, sortBy]);

  useEffect(() => {
    fetchReviews();
    return () => {
      reviewsAbortRef.current?.abort();
    };
  }, [fetchReviews]);

  const filteredProductOptions = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) => p.name.toLowerCase().includes(q) || p.slug.toLowerCase().includes(q)
    );
  }, [products, productSearch]);

  const selectedProductLabel = useMemo(() => {
    if (selectedProductSlug === 'all') return 'All Products';
    return products.find((p) => p.slug === selectedProductSlug)?.name || selectedProductSlug;
  }, [products, selectedProductSlug]);

  const handleSelectProduct = (slug: string) => {
    setSelectedProductSlug(slug);
    setPage(1);
    setIsProductMenuOpen(false);
    setProductSearch('');
  };

  const confirmDeleteReview = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setMutatingId(target.id);
    try {
      const res = await apiFetch(`/api/reviews/admin/${encodeURIComponent(target.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to delete review');
      }

      setToast({
        type: 'success',
        message: `Deleted review by ${target.userName} and updated product rating.`,
      });
      setDeleteTarget(null);
      if (selectedReview?.id === target.id) {
        setSelectedReview(null);
      }
      await fetchReviews();
    } catch (err: any) {
      setToast({ type: 'error', message: err.message || 'Delete failed.' });
    } finally {
      setMutatingId(null);
    }
  };

  const cardBg = isDark
    ? 'bg-[#24211F] border-[#36312C]'
    : 'bg-[#FFFFFF] border-[#E5DFD7] shadow-xs';
  const inputBg = isDark
    ? 'bg-[#1E1C1A] border-[#36312C] text-[#E8E1DA] placeholder-[#8A837C]'
    : 'bg-[#FAF7F2] border-[#E5DFD7] text-[#24211F] placeholder-[#8C837A]';
  const mutedText = isDark ? 'text-[#B4B4B4]' : 'text-[#5A534E]';
  const subtleText = isDark ? 'text-[#8A837C]' : 'text-[#8C837A]';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Customer Reviews</h1>
          <p className={`text-xs mt-1 ${mutedText}`}>
            Inspect customer reviews, browse uploaded product photos, filter by product, and remove unwanted reviews.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchReviews}
          disabled={loading}
          className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border transition-colors self-start sm:self-auto ${
            isDark
              ? 'bg-[#1E1C1A] border-[#36312C] text-[#E8E1DA] hover:border-[#5146E5]'
              : 'bg-white border-[#E5DFD7] text-[#24211F] hover:border-[#5146E5]'
          }`}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Inline Toast Feedback */}
      {toast && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-lg border text-xs font-medium ${
            toast.type === 'success'
              ? 'bg-[#2E7D5A]/15 border-[#2E7D5A]/30 text-[#2E7D5A] dark:text-[#52B788]'
              : 'bg-[#B9382C]/15 border-[#B9382C]/30 text-[#B9382C] dark:text-[#F87171]'
          }`}
        >
          <span>{toast.message}</span>
          <button type="button" onClick={() => setToast(null)} aria-label="Dismiss notification">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Summary KPI Cards (Total Reviews, Published Reviews, Average Rating) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className={`p-4 rounded-lg border ${cardBg}`}>
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-semibold uppercase tracking-wider ${mutedText}`}>
              Total Reviews
            </span>
            <MessageSquare className="w-4 h-4 text-[#5146E5]" />
          </div>
          <p className="text-2xl font-bold mt-1.5">{stats.totalReviews}</p>
          <p className={`text-[11px] mt-0.5 ${subtleText}`}>All database review records</p>
        </div>

        <div className={`p-4 rounded-lg border ${cardBg}`}>
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-semibold uppercase tracking-wider ${mutedText}`}>
              Published Reviews
            </span>
            <CheckCircle className="w-4 h-4 text-[#2E7D5A] dark:text-[#52B788]" />
          </div>
          <p className="text-2xl font-bold mt-1.5 text-[#2E7D5A] dark:text-[#52B788]">
            {stats.approvedReviews}
          </p>
          <p className={`text-[11px] mt-0.5 ${subtleText}`}>Live across product pages</p>
        </div>

        <div className={`p-4 rounded-lg border ${cardBg}`}>
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-semibold uppercase tracking-wider ${mutedText}`}>
              Average Rating
            </span>
            <Star className="w-4 h-4 fill-[#C07D2B] text-[#C07D2B]" />
          </div>
          <p className="text-2xl font-bold mt-1.5">
            {stats.averageApprovedRating.toFixed(1)}{' '}
            <span className={`text-xs font-normal ${subtleText}`}>/ 5.0</span>
          </p>
          <p className={`text-[11px] mt-0.5 ${subtleText}`}>
            Across {stats.approvedReviews} published review{stats.approvedReviews === 1 ? '' : 's'}
          </p>
        </div>
      </div>

      {/* Main Reviews Table Card */}
      <div className={`rounded-lg border overflow-hidden ${cardBg}`}>
        {/* Search, Searchable Product Dropdown, Rating Filter & Sort Bar */}
        <div
          className={`p-4 border-b flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
            isDark ? 'border-[#36312C]' : 'border-[#E5DFD7]'
          }`}
        >
          <div className="relative w-full lg:max-w-xs">
            <Search className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${subtleText}`} />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search customer, product, or review text..."
              className={`w-full pl-9 pr-4 py-2 border rounded-md text-xs focus:outline-none focus:border-[#5146E5] transition-colors ${inputBg}`}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Searchable Product Selector */}
            <div ref={productMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setIsProductMenuOpen((o) => !o)}
                aria-label="Filter by product"
                aria-expanded={isProductMenuOpen}
                className={`inline-flex items-center justify-between gap-2 min-w-[200px] max-w-[260px] px-3 py-2 border rounded-md text-xs font-medium focus:outline-none focus:border-[#5146E5] ${inputBg}`}
              >
                <span className="truncate">{selectedProductLabel}</span>
                <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-70" />
              </button>

              {isProductMenuOpen && (
                <div
                  className={`absolute right-0 lg:left-0 lg:right-auto mt-1.5 w-[calc(100vw-2rem)] max-w-72 sm:w-72 rounded-lg border shadow-xl z-40 overflow-hidden ${
                    isDark ? 'bg-[#1E1C1A] border-[#36312C]' : 'bg-white border-[#E5DFD7]'
                  }`}
                >
                  <div className={`p-2 border-b ${isDark ? 'border-[#36312C]' : 'border-[#E5DFD7]'}`}>
                    <div className="relative">
                      <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${subtleText}`} />
                      <input
                        type="text"
                        autoFocus
                        value={productSearch}
                        onChange={(e) => setProductSearch(e.target.value)}
                        placeholder="Search products..."
                        className={`w-full pl-8 pr-3 py-1.5 border rounded text-xs focus:outline-none focus:border-[#5146E5] ${inputBg}`}
                      />
                    </div>
                  </div>

                  <div className="max-h-60 overflow-y-auto py-1 text-xs">
                    <button
                      type="button"
                      onClick={() => handleSelectProduct('all')}
                      className={`w-full text-left px-3 py-2 transition-colors ${
                        selectedProductSlug === 'all'
                          ? 'bg-[#5146E5]/10 text-[#5146E5] dark:text-[#818CF8] font-semibold'
                          : isDark
                            ? 'hover:bg-[#2C2825] text-[#E8E1DA]'
                            : 'hover:bg-[#FAF7F2] text-[#24211F]'
                      }`}
                    >
                      All Products
                    </button>

                    {filteredProductOptions.length === 0 ? (
                      <div className={`px-3 py-3 text-center ${subtleText}`}>
                        No products match &ldquo;{productSearch}&rdquo;
                      </div>
                    ) : (
                      filteredProductOptions.map((prod) => (
                        <button
                          key={prod.slug}
                          type="button"
                          onClick={() => handleSelectProduct(prod.slug)}
                          className={`w-full text-left px-3 py-2 truncate transition-colors ${
                            selectedProductSlug === prod.slug
                              ? 'bg-[#5146E5]/10 text-[#5146E5] dark:text-[#818CF8] font-semibold'
                              : isDark
                                ? 'hover:bg-[#2C2825] text-[#E8E1DA]'
                                : 'hover:bg-[#FAF7F2] text-[#24211F]'
                          }`}
                        >
                          {prod.name}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <select
              value={ratingFilter}
              onChange={(e) => {
                setRatingFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by star rating"
              className={`px-3 py-2 border rounded-md text-xs font-medium focus:outline-none focus:border-[#5146E5] ${inputBg}`}
            >
              <option value="all">All Ratings</option>
              <option value="5">5 Stars</option>
              <option value="4">4 Stars</option>
              <option value="3">3 Stars</option>
              <option value="2">2 Stars</option>
              <option value="1">1 Star</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as 'newest' | 'oldest' | 'highest' | 'lowest');
                setPage(1);
              }}
              aria-label="Sort reviews"
              className={`px-3 py-2 border rounded-md text-xs font-medium focus:outline-none focus:border-[#5146E5] ${inputBg}`}
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="highest">Highest Rating</option>
              <option value="lowest">Lowest Rating</option>
            </select>
          </div>
        </div>

        {/* Active Product Filter Summary Banner */}
        {selectedProductSlug !== 'all' && (
          <div
            className={`px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs ${
              isDark
                ? 'border-[#36312C] bg-[#1E1C1A]/60 text-[#E8E1DA]'
                : 'border-[#E5DFD7] bg-[#FAF7F2] text-[#24211F]'
            }`}
          >
            <div>
              Filtering by <span className="font-semibold">{selectedProductLabel}</span> —{' '}
              <span className="font-semibold">{total}</span> matching review{total === 1 ? '' : 's'}
            </div>
            <button
              type="button"
              onClick={() => handleSelectProduct('all')}
              className="text-[11px] font-medium text-[#5146E5] dark:text-[#818CF8] hover:underline"
            >
              Show All Products
            </button>
          </div>
        )}

        {/* Error banner */}
        {error && (
          <div className="p-4 bg-[#B9382C]/10 border-b border-[#B9382C]/20 text-xs text-[#B9382C] dark:text-[#F87171]">
            {error}
          </div>
        )}

        {/* Table Content */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr
                className={`border-b text-[11px] uppercase tracking-wider font-semibold ${
                  isDark
                    ? 'border-[#36312C] bg-[#1E1C1A] text-[#8A837C]'
                    : 'border-[#E5DFD7] bg-[#FAF7F2] text-[#8C837A]'
                }`}
              >
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Product</th>
                <th className="py-3 px-4">Rating</th>
                <th className="py-3 px-4">Review Title</th>
                <th className="py-3 px-4">Review Date</th>
                <th className="py-3 px-4 text-center">Photos</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className={`divide-y text-xs ${isDark ? 'divide-[#36312C]' : 'divide-[#E5DFD7]'}`}>
              {loading && reviews.length === 0 ? (
                <tr>
                  <td colSpan={7} className={`py-14 text-center ${subtleText}`}>
                    Loading customer reviews...
                  </td>
                </tr>
              ) : reviews.length === 0 ? (
                <tr>
                  <td colSpan={7} className={`py-14 text-center ${subtleText}`}>
                    No reviews match your current filters.
                  </td>
                </tr>
              ) : (
                reviews.map((rev) => {
                  const photoCount = (rev.media || []).length;
                  const isBusy = mutatingId === rev.id;

                  return (
                    <tr
                      key={rev.id}
                      className={`transition-colors ${
                        isDark ? 'hover:bg-[#2C2825]' : 'hover:bg-[#FAF7F2]'
                      }`}
                    >
                      {/* Customer */}
                      <td className="py-3.5 px-4 align-top">
                        <div className="font-semibold text-xs whitespace-nowrap">{rev.userName}</div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          {rev.userCity && <span className={`text-[11px] ${subtleText}`}>{rev.userCity}</span>}
                          {rev.verifiedPurchase && (
                            <span
                              title="Verified Purchase"
                              className="inline-flex items-center gap-0.5 text-[10px] font-medium text-[#2E7D5A] dark:text-[#52B788]"
                            >
                              <ShieldCheck className="w-3 h-3" />
                              Verified
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Product */}
                      <td className="py-3.5 px-4 align-top">
                        <div className="flex items-center gap-2.5 min-w-[160px]">
                          {rev.productImage ? (
                            <div className="w-9 h-9 rounded relative overflow-hidden border border-[#E5DFD7] dark:border-[#36312C] shrink-0 bg-white">
                              <Image
                                src={rev.productImage}
                                alt={rev.productName}
                                fill
                                sizes="36px"
                                className="object-contain p-0.5"
                              />
                            </div>
                          ) : null}
                          <div className="min-w-0">
                            <p className="font-medium text-xs truncate max-w-[190px]" title={rev.productName}>
                              {rev.productName}
                            </p>
                            <Link
                              href={`/product/${rev.productLinkSlug || rev.productSlug}`}
                              target="_blank"
                              className={`text-[10px] hover:underline inline-flex items-center gap-1 ${subtleText}`}
                            >
                              <span>View product</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </Link>
                          </div>
                        </div>
                      </td>

                      {/* Rating */}
                      <td className="py-3.5 px-4 align-top whitespace-nowrap">
                        <div className="flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star
                              key={s}
                              className={`w-3.5 h-3.5 ${
                                s <= rev.rating
                                  ? 'fill-[#C07D2B] text-[#C07D2B]'
                                  : isDark
                                    ? 'text-[#36312C]'
                                    : 'text-[#E5DFD7]'
                              }`}
                            />
                          ))}
                        </div>
                        <span className={`text-[10px] ${subtleText}`}>{rev.rating}.0 / 5</span>
                      </td>

                      {/* Review Title */}
                      <td className="py-3.5 px-4 align-top max-w-[280px]">
                        <p className="font-semibold text-xs truncate" title={rev.title}>
                          {rev.title}
                        </p>
                        <p className={`text-[11px] line-clamp-1 mt-0.5 ${mutedText}`}>{rev.comment}</p>
                      </td>

                      {/* Review Date */}
                      <td className="py-3.5 px-4 align-top whitespace-nowrap">
                        <span className={`text-[11px] ${mutedText}`}>{rev.date}</span>
                      </td>

                      {/* Photos */}
                      <td className="py-3.5 px-4 align-top text-center">
                        {photoCount > 0 ? (
                          <button
                            type="button"
                            onClick={() => setSelectedReview(rev)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#5146E5]/10 text-[#5146E5] dark:text-[#818CF8] hover:bg-[#5146E5]/20 transition-colors"
                          >
                            <Camera className="w-3 h-3" />
                            <span>{photoCount}</span>
                          </button>
                        ) : (
                          <span className={`text-[11px] ${subtleText}`}>0</span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedReview(rev)}
                            title="View review details"
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-medium transition-colors ${
                              isDark
                                ? 'border-[#36312C] hover:border-[#5146E5] text-[#E8E1DA]'
                                : 'border-[#E5DFD7] hover:border-[#5146E5] text-[#24211F]'
                            }`}
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setDeleteTarget(rev)}
                            title="Delete review"
                            className={`p-1.5 rounded border transition-colors disabled:opacity-50 ${
                              isDark
                                ? 'border-[#36312C] text-[#8A837C] hover:text-[#F87171] hover:border-[#B9382C]/40'
                                : 'border-[#E5DFD7] text-[#8C837A] hover:text-[#B9382C] hover:border-[#B9382C]/40'
                            }`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div
          className={`px-4 py-3 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
            isDark ? 'border-[#36312C]' : 'border-[#E5DFD7]'
          }`}
        >
          <span className={subtleText}>
            Showing {reviews.length} of {total} review{total === 1 ? '' : 's'}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded border text-xs disabled:opacity-40 transition-colors ${inputBg}`}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>
            <span className={`px-2 font-medium ${mutedText}`}>
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded border text-xs disabled:opacity-40 transition-colors ${inputBg}`}
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Review Details Modal */}
      {selectedReview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div
            className={`w-full max-w-2xl rounded-xl border shadow-2xl overflow-hidden max-h-[90vh] flex flex-col ${cardBg}`}
          >
            <div
              className={`px-5 py-4 border-b flex items-center justify-between ${
                isDark ? 'border-[#36312C]' : 'border-[#E5DFD7]'
              }`}
            >
              <div>
                <h2 className="text-base font-bold">Review Details</h2>
                <p className={`text-[11px] ${subtleText}`}>Submitted {selectedReview.date}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReview(null)}
                className={`p-1.5 rounded-lg transition-colors ${mutedText}`}
                aria-label="Close details modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5 overflow-y-auto">
              {/* Product Header */}
              <div className="flex items-center gap-3 pb-4 border-b border-[#E5DFD7] dark:border-[#36312C]">
                {selectedReview.productImage && (
                  <div className="w-12 h-12 rounded border border-[#E5DFD7] dark:border-[#36312C] relative overflow-hidden bg-white shrink-0">
                    <Image
                      src={selectedReview.productImage}
                      alt={selectedReview.productName}
                      fill
                      sizes="48px"
                      className="object-contain p-1"
                    />
                  </div>
                )}
                <div>
                  <p className="text-sm font-bold">{selectedReview.productName}</p>
                  <Link
                    href={`/product/${selectedReview.productLinkSlug || selectedReview.productSlug}`}
                    target="_blank"
                    className="text-xs text-[#5146E5] dark:text-[#818CF8] hover:underline inline-flex items-center gap-1"
                  >
                    <span>Open product page</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>
              </div>

              {/* Customer & Rating Metadata */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <span className={`block text-[10px] uppercase tracking-wider font-semibold ${subtleText}`}>
                    Customer
                  </span>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="font-semibold text-sm">{selectedReview.userName}</span>
                    {selectedReview.verifiedPurchase ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#2E7D5A]/15 text-[#2E7D5A] dark:text-[#52B788]">
                        <ShieldCheck className="w-3 h-3" />
                        Verified Buyer
                      </span>
                    ) : (
                      <span className={`text-[10px] ${subtleText}`}>Unverified</span>
                    )}
                  </div>
                  {(selectedReview.customerEmail || selectedReview.userCity) && (
                    <p className={`text-[11px] mt-0.5 ${mutedText}`}>
                      {[selectedReview.customerEmail, selectedReview.userCity].filter(Boolean).join(' • ')}
                    </p>
                  )}
                </div>

                <div>
                  <span className={`block text-[10px] uppercase tracking-wider font-semibold ${subtleText}`}>
                    Rating & Date
                  </span>
                  <div className="flex items-center gap-2 mt-1">
                    <div className="flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star
                          key={s}
                          className={`w-4 h-4 ${
                            s <= selectedReview.rating
                              ? 'fill-[#C07D2B] text-[#C07D2B]'
                              : isDark
                                ? 'text-[#36312C]'
                                : 'text-[#E5DFD7]'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="font-semibold">{selectedReview.rating}.0 / 5</span>
                  </div>
                  <p className={`text-[11px] mt-0.5 ${mutedText}`}>{selectedReview.date}</p>
                </div>
              </div>

              {/* Headline & Written Description */}
              <div className="space-y-1.5">
                <h3 className="text-sm font-bold">{selectedReview.title}</h3>
                <p className={`text-xs leading-relaxed whitespace-pre-line ${mutedText}`}>
                  {selectedReview.comment}
                </p>
              </div>

              {/* Customer Uploaded Photo Gallery */}
              <div>
                <p className={`text-[11px] uppercase tracking-wider font-semibold mb-2 ${subtleText}`}>
                  Uploaded Media ({selectedReview.media?.length || 0})
                </p>
                {selectedReview.media && selectedReview.media.length > 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {selectedReview.media.map((m, idx) => (
                      <button
                        key={`${m.url}-${idx}`}
                        type="button"
                        onClick={() => setZoomMedia(m)}
                        className={`group relative aspect-square rounded-lg overflow-hidden border text-left ${
                          isDark ? 'border-[#36312C] bg-[#1E1C1A]' : 'border-[#E5DFD7] bg-[#FAF7F2]'
                        }`}
                      >
                        {m.type === 'video' ? (
                          <video
                            src={optimizeCloudinaryVideoUrl(m.url)}
                            poster={m.thumbnailUrl ? optimizeCloudinaryImageUrl(m.thumbnailUrl, 400) : undefined}
                            preload="metadata"
                            className="w-full h-full object-cover"
                            muted
                          />
                        ) : (
                          <Image
                            src={optimizeCloudinaryImageUrl(m.url, 400)}
                            alt={m.caption || `Review photo ${idx + 1}`}
                            fill
                            sizes="200px"
                            className="object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        )}
                        <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/70 text-white text-[10px]">
                          View full size
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className={`text-xs ${subtleText}`}>No photos uploaded with this review.</p>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div
              className={`px-5 py-3.5 border-t flex items-center justify-end gap-2 ${
                isDark ? 'border-[#36312C] bg-[#1E1C1A]' : 'border-[#E5DFD7] bg-[#FAF7F2]'
              }`}
            >
              <button
                type="button"
                disabled={mutatingId === selectedReview.id}
                onClick={() => setDeleteTarget(selectedReview)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#B9382C]/30 text-[#B9382C] dark:text-[#F87171] hover:bg-[#B9382C]/10 text-xs font-semibold disabled:opacity-50 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Review</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-Size Photo / Media Lightbox */}
      {zoomMedia && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/90"
          onClick={() => setZoomMedia(null)}
        >
          <button
            type="button"
            onClick={() => setZoomMedia(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white"
            aria-label="Close full-size view"
          >
            <X className="w-5 h-5" />
          </button>
          <div
            className="relative max-w-4xl w-full max-h-[85vh] flex items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            {zoomMedia.type === 'video' ? (
              <video
                src={optimizeCloudinaryVideoUrl(zoomMedia.url)}
                controls
                autoPlay
                className="max-h-[82vh] max-w-full rounded-lg"
              />
            ) : (
              <img
                src={optimizeCloudinaryImageUrl(zoomMedia.url, 1280)}
                alt={zoomMedia.caption || 'Customer review photo'}
                className="max-h-[82vh] max-w-full object-contain rounded-lg"
              />
            )}
          </div>
        </div>
      )}

      {/* Destructive Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className={`w-full max-w-md rounded-xl border p-6 space-y-4 shadow-2xl ${cardBg}`}>
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-[#B9382C]/15 text-[#B9382C] dark:text-[#F87171] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold">Delete Customer Review?</h3>
                <p className={`text-xs mt-1 leading-relaxed ${mutedText}`}>
                  This will permanently remove the review by <strong>{deleteTarget.userName}</strong> for{' '}
                  <strong>{deleteTarget.productName}</strong>, delete any uploaded customer review photos, and
                  recalculate the product&apos;s storefront rating.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={mutatingId === deleteTarget.id}
                onClick={() => setDeleteTarget(null)}
                className={`px-3.5 py-2 rounded-md border text-xs font-medium ${inputBg}`}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={mutatingId === deleteTarget.id}
                onClick={confirmDeleteReview}
                className="px-3.5 py-2 rounded-md bg-[#B9382C] hover:bg-[#9E2E24] text-white text-xs font-semibold disabled:opacity-50"
              >
                {mutatingId === deleteTarget.id ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
