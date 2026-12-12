'use client';

import React, { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import {
  Save,
  Image as ImageIcon,
  X,
  Upload,
  Sparkles,
  Plus,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Search,
  Monitor,
  Smartphone,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { uploadAndRegisterMedia } from '@/lib/cloudinaryDirectUpload';
import { BANNER_UPLOAD_SPECS } from '@/lib/adminMediaSpecs';
import { prepareImageForUpload } from '@/lib/imageUploadOptimizer';
import { AdminUploadGuidelines } from '@/components/admin/AdminUploadGuidelines';
import { useAdminTheme } from '@/context/AdminThemeContext';

interface HeroSlide {
  id: string;
  badge?: string;
  title: string;
  subtitle: string;
  image: string;
  mobileImage?: string;
  ctaText: string;
  ctaLink: string;
  isActive?: boolean;
}

const CURATED_BANNER_PRESETS = [
  {
    title: 'The First Edit — Structured Luxury Handbag',
    category: 'Permanent Collection',
    url: '/media/image/v1794917825/zimor/banners/hero-first-edit.webp',
  },
  {
    title: 'Our Most-Loved Tote — Delo Laptop Tote (Up to 16")',
    category: 'Executive Edit',
    url: '/media/image/v1794917826/zimor/banners/hero-most-loved-tote.webp',
  },
  {
    title: 'Sculptural Crescent — Model Editorial Campaign',
    category: 'Editorial Campaign',
    url: '/media/image/v1794917826/zimor/banners/hero-model-crescent.webp',
  },
  {
    title: 'Artisan Heritage & Leathercraft Atelier Workshop',
    category: 'Brand Heritage',
    url: '/media/image/v1794917847/zimor/about/artisan-heritage-landscape.webp',
  },
  {
    title: 'Corporate Executive Boardroom Landscape',
    category: 'Work & Boardroom',
    url: '/media/image/v1794917850/zimor/about/image.webp',
  },
  {
    title: 'Modern Travel & Weekend Escape Edit',
    category: 'Travel & Escapes',
    url: '/media/image/v1794917845/zimor/lifestyle/brandgirl2.webp',
  },
  {
    title: 'Everyday Atelier Stance Campaign',
    category: 'Everyday Luxury',
    url: '/media/image/v1794917846/zimor/lifestyle/brandgirl3.webp',
  },
  {
    title: 'Tech & Modern Professional Commute',
    category: 'Commute Edit',
    url: '/tech-commute-editorial.webp',
  },
];

function getShortSlideTitle(slide: HeroSlide, index: number): string {
  const raw = slide.title?.split('\n')[0]?.trim() || slide.badge?.trim() || '';
  if (!raw) return `Slide ${index + 1}`;
  const cleaned = raw.replace(/\.+$/, '');
  return cleaned.length > 22 ? `${cleaned.slice(0, 22).trim()}…` : cleaned;
}

export default function AdminHeroBannersPage() {
  const { isDark } = useAdminTheme();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [slides, setSlides] = useState<HeroSlide[]>([
    {
      id: 'hero-slide-1',
      badge: 'PERMANENT ATELIER COLLECTION',
      title: 'ARCHITECTURAL FORM.\nEVERYDAY PURPOSE.',
      subtitle:
        'Discover our permanent collection of structured silhouettes engineered with laptop compartments fitting up to 16 inches.',
      image:
        '/media/image/v1794917825/zimor/banners/hero-first-edit.webp',
      ctaText: 'Shop Collection',
      ctaLink: '/shop',
      isActive: true,
    },
    {
      id: 'hero-slide-2',
      badge: 'NEW ATELIER EDITION',
      title: 'TIMELESS LUXURY.\nMINIMALIST PURSUIT.',
      subtitle:
        'Engineered with padded protection for laptops up to 16 inches and solid brass accents for seamless boardroom transitions.',
      image:
        '/media/image/v1794917826/zimor/banners/hero-most-loved-tote.webp',
      ctaText: 'Shop Totes',
      ctaLink: '/shop?category=tote-bags',
      isActive: true,
    },
    {
      id: 'hero-slide-3',
      badge: 'WEEKEND & TRAVEL',
      title: 'EFFORTLESS TRAVEL.\nCURATED DESIGN.',
      subtitle: 'French canvas with sculpted crescent contours and luminous gold hardware.',
      image:
        '/media/image/v1794917826/zimor/banners/hero-model-crescent.webp',
      ctaText: 'Explore Shoulder Bags',
      ctaLink: '/shop?category=shoulder-bags',
      isActive: true,
    },
  ]);

  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile'>('desktop');
  const [imageVariant, setImageVariant] = useState<'desktop' | 'mobile'>('desktop');
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [isMediaModalOpen, setIsMediaModalOpen] = useState(false);
  const [mediaLibrary, setMediaLibrary] = useState<{ id: string; url: string; filename: string }[]>([]);
  const [loadingMedia, setLoadingMedia] = useState(false);
  const [mediaSearch, setMediaSearch] = useState('');

  useEffect(() => {
    fetchBanners();
  }, []);

  const fetchBanners = async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const res = await apiFetch('/api/content/homepage?fresh=1', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load hero banners');
      }
      const rawSlides = data.content?.data?.heroSlides || data.content?.data?.slides;
      if (Array.isArray(rawSlides) && rawSlides.length > 0) {
        setSlides(
          rawSlides.map((s: any, idx: number) => ({
            id: s.id || `hero-slide-${idx + 1}`,
            badge: s.badge ?? s.eyebrow ?? '',
            title: s.title ?? s.headline ?? '',
            subtitle: s.subtitle ?? s.description ?? '',
            image: s.image || s.editorialImage || '',
            mobileImage: s.mobileImage || '',
            ctaText: s.ctaText || 'Shop Collection',
            ctaLink: s.ctaLink || s.slug || '/shop',
            isActive: s.isActive !== false,
          }))
        );
      }
    } catch (err: any) {
      console.error('Failed to load hero banners:', err);
      setLoadFailed(true);
      setMessage({ type: 'error', text: err?.message || 'Unable to load current banners. Publishing is disabled to prevent overwriting live data.' });
    } finally {
      setLoading(false);
    }
  };

  const fetchMediaLibrary = async () => {
    setLoadingMedia(true);
    try {
      const res = await apiFetch('/api/media?folder=banners');
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        if (Array.isArray(data.media)) {
          setMediaLibrary(data.media);
        }
      }
    } catch (err) {
      console.warn('Could not load dynamic media repository:', err);
    } finally {
      setLoadingMedia(false);
    }
  };

  const openMediaModal = () => {
    setIsMediaModalOpen(true);
    fetchMediaLibrary();
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (loading || loadFailed || saving) return;

    const invalidIdx = slides.findIndex((s) => !s.title?.trim() || !s.subtitle?.trim());
    if (invalidIdx !== -1) {
      setActiveSlideIdx(invalidIdx);
      setMessage({
        type: 'error',
        text: `Slide ${invalidIdx + 1} requires both a Headline and a Subtitle Description before publishing.`,
      });
      return;
    }

    setSaving(true);
    setMessage(null);

    try {
      const processedSlides = slides.map((s) => ({
        ...s,
        title: s.title.trim(),
        subtitle: s.subtitle.trim(),
        ctaLink: s.ctaLink && s.ctaLink.trim() ? s.ctaLink.trim() : '/shop',
      }));

      const res = await apiFetch('/api/content/homepage', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          data: {
            heroSlides: processedSlides,
          },
        }),
      });

      if (res.ok) {
        setMessage({
          type: 'success',
          text: 'Banner slides published to the live storefront.',
        });
      } else {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to save banners');
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Error updating hero banners' });
    } finally {
      setSaving(false);
    }
  };

  const updateActiveSlide = (field: keyof HeroSlide, value: any) => {
    const updated = [...slides];
    updated[activeSlideIdx] = {
      ...updated[activeSlideIdx],
      [field]: value,
    };
    setSlides(updated);
  };

  const addNewBlankSlide = () => {
    const newSlide: HeroSlide = {
      id: `hero-slide-${Date.now()}`,
      badge: '',
      title: '',
      subtitle: '',
      image: '',
      ctaText: 'Shop Collection',
      ctaLink: '/shop',
      isActive: true,
    };
    setSlides([...slides, newSlide]);
    setActiveSlideIdx(slides.length);
  };

  const deleteActiveSlide = () => {
    if (slides.length <= 1) {
      alert('You must retain at least one active hero billboard.');
      return;
    }
    const filtered = slides.filter((_, idx) => idx !== activeSlideIdx);
    setSlides(filtered);
    setActiveSlideIdx(Math.max(0, activeSlideIdx - 1));
  };

  const moveSlide = (direction: 'left' | 'right') => {
    const targetIdx = direction === 'left' ? activeSlideIdx - 1 : activeSlideIdx + 1;
    if (targetIdx < 0 || targetIdx >= slides.length) return;
    const updated = [...slides];
    const [moved] = updated.splice(activeSlideIdx, 1);
    updated.splice(targetIdx, 0, moved);
    setSlides(updated);
    setActiveSlideIdx(targetIdx);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingImage(true);
    setMessage(null);
    const targetVariant = imageVariant;
    const fieldName = targetVariant === 'mobile' ? 'mobileImage' : 'image';

    try {
      const prepared = await prepareImageForUpload(file, BANNER_UPLOAD_SPECS[targetVariant]);
      const uploaded = await uploadAndRegisterMedia(prepared.file, {
        folder: 'zimor/banners',
        alt: slides[activeSlideIdx]?.title || file.name.replace(/\.[^/.]+$/, ''),
      });

      if (uploaded.secureUrl) {
        updateActiveSlide(fieldName, uploaded.secureUrl);
        setMessage({
          type: 'success',
          text: `Uploaded ${targetVariant} banner image "${file.name}" for Slide ${activeSlideIdx + 1}.`,
        });
      }
    } catch (err: any) {
      console.error('Direct Cloudinary banner upload failed:', err);
      setMessage({
        type: 'error',
        text: err?.message || `Failed to upload "${file.name}". Please ensure it is a valid WebP, PNG, or JPG image.`,
      });
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const selectImageFromPreset = (url: string) => {
    const fieldName = imageVariant === 'mobile' ? 'mobileImage' : 'image';
    updateActiveSlide(fieldName, url);
    setIsMediaModalOpen(false);
    setMessage({
      type: 'success',
      text: `${imageVariant === 'mobile' ? 'Mobile' : 'Desktop'} artwork selected for Slide ${activeSlideIdx + 1}.`,
    });
  };

  const activeSlide = slides[activeSlideIdx] || slides[0];

  const surfaceClass = isDark
    ? 'bg-[#191715] border-[#2B2723]'
    : 'bg-white border-[#EAE5DC] shadow-xs';

  const inputClass = isDark
    ? 'w-full px-3 py-2 bg-[#13110F] border border-[#2F2A25] rounded-lg text-xs text-[#F5F5F4] placeholder-[#78716C] focus:outline-none focus:border-[#5146E5]'
    : 'w-full px-3 py-2 bg-[#FAF9F6] border border-[#E2DDD5] rounded-lg text-xs text-[#1C2434] placeholder-[#A8A29E] focus:outline-none focus:border-[#5146E5] focus:bg-white';

  const filteredPresets = CURATED_BANNER_PRESETS.filter(
    (p) =>
      p.title.toLowerCase().includes(mediaSearch.toLowerCase()) ||
      p.category.toLowerCase().includes(mediaSearch.toLowerCase())
  );

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-16">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/webp,image/png,image/jpeg,.webp,.png,.jpg,.jpeg"
        className="hidden"
        onChange={handleImageUpload}
      />

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight text-[#1C2434] dark:text-[#F5F5F4]">
          Banner Management
        </h1>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={loading || loadFailed || saving}
            onClick={addNewBlankSlide}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-[#E5DFD7] dark:border-[#322D28] bg-white dark:bg-[#191715] text-[#1C2434] dark:text-[#E8E1DA] hover:border-[#5146E5] hover:text-[#5146E5] transition-colors cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Slide</span>
          </button>

          <button
            type="button"
            onClick={() => handleSave()}
            disabled={saving || loading || loadFailed}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#5146E5] hover:bg-[#4338CA] text-white shadow-xs disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Publishing...' : 'Publish All'}</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {message && (
        <div
          className={`p-3.5 rounded-xl text-xs flex items-center justify-between gap-3 border ${
            message.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-400'
              : 'bg-rose-500/10 border-rose-500/20 text-rose-700 dark:text-rose-400'
          }`}
        >
          <span className="font-medium">{message.text}</span>
          <button
            type="button"
            onClick={() => setMessage(null)}
            className="opacity-70 hover:opacity-100 p-0.5 rounded transition-opacity cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 1. Compact Slide Navigation & Reorder Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto max-w-full p-1 rounded-xl bg-[#F4F1EB] dark:bg-[#141210] border border-[#EAE5DC] dark:border-[#2B2723]">
          {slides.map((s, idx) => {
            const isSelected = activeSlideIdx === idx;
            const isSlideVisible = s.isActive !== false;
            const slideNum = String(idx + 1).padStart(2, '0');
            return (
              <button
                key={s.id || idx}
                type="button"
                onClick={() => setActiveSlideIdx(idx)}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium shrink-0 transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-white dark:bg-[#282420] text-[#1C2434] dark:text-[#F5F5F4] shadow-xs ring-1 ring-black/5 dark:ring-white/10'
                    : 'text-[#78716C] dark:text-[#A8A29E] hover:text-[#1C2434] dark:hover:text-[#F5F5F4]'
                }`}
              >
                <span
                  className={`font-mono text-[11px] font-semibold ${
                    isSelected ? 'text-[#5146E5] dark:text-[#818CF8]' : 'opacity-70'
                  }`}
                >
                  {slideNum}
                </span>
                <span>{getShortSlideTitle(s, idx)}</span>
                {!isSlideVisible && (
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" title="Hidden" />
                )}
              </button>
            );
          })}
        </div>

        {/* Reorder Controls */}
        <div className="inline-flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => moveSlide('left')}
            disabled={activeSlideIdx === 0}
            title="Move slide earlier"
            className="p-2 rounded-lg border border-[#EAE5DC] dark:border-[#2B2723] bg-white dark:bg-[#191715] text-[#5A534E] dark:text-[#B4B4B4] hover:border-[#5146E5]/50 hover:text-[#1C2434] dark:hover:text-[#F5F5F4] disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => moveSlide('right')}
            disabled={activeSlideIdx === slides.length - 1}
            title="Move slide later"
            className="p-2 rounded-lg border border-[#EAE5DC] dark:border-[#2B2723] bg-white dark:bg-[#191715] text-[#5A534E] dark:text-[#B4B4B4] hover:border-[#5146E5]/50 hover:text-[#1C2434] dark:hover:text-[#F5F5F4] disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main 2-Column Layout: Live Storefront Preview + Slide Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* 2. Live Storefront Preview (Left Column) */}
        <section className={`lg:col-span-7 rounded-2xl border p-5 sm:p-6 space-y-4 ${surfaceClass}`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <h2 className="text-sm font-semibold text-[#1C2434] dark:text-[#F5F5F4]">
                Storefront Preview
              </h2>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                  activeSlide.isActive !== false
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                    : 'bg-amber-500/10 text-amber-700 dark:text-amber-400'
                }`}
              >
                {activeSlide.isActive !== false ? 'Visible' : 'Hidden'}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <span className="text-[11px] text-[#8C837A] dark:text-[#78716C] font-mono">
                {previewMode === 'mobile' ? '9:14' : '16:9'}
              </span>

              {/* Desktop / Mobile Preview Toggle */}
              <div className="inline-flex items-center p-1 rounded-lg bg-[#F4F1EB] dark:bg-[#12100E]">
                <button
                  type="button"
                  onClick={() => setPreviewMode('desktop')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                    previewMode === 'desktop'
                      ? 'bg-white dark:bg-[#282420] text-[#1C2434] dark:text-[#F5F5F4] shadow-xs'
                      : 'text-[#78716C] dark:text-[#A8A29E] hover:text-[#1C2434] dark:hover:text-[#F5F5F4]'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>Desktop</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('mobile')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                    previewMode === 'mobile'
                      ? 'bg-white dark:bg-[#282420] text-[#1C2434] dark:text-[#F5F5F4] shadow-xs'
                      : 'text-[#78716C] dark:text-[#A8A29E] hover:text-[#1C2434] dark:hover:text-[#F5F5F4]'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Mobile</span>
                </button>
              </div>
            </div>
          </div>

          <div
            className={
              previewMode === 'mobile'
                ? 'rounded-xl bg-[#F8F6F2] dark:bg-[#12100E] p-4 sm:p-5 flex justify-center'
                : ''
            }
          >
            <div
              className={`relative rounded-xl overflow-hidden bg-[#141210] text-white shadow-lg transition-all ${
                previewMode === 'mobile'
                  ? 'w-full max-w-[300px] aspect-[9/14]'
                  : 'aspect-[16/9] w-full'
              }`}
            >
              {(previewMode === 'mobile' ? activeSlide.mobileImage || activeSlide.image : activeSlide.image) ? (
                <Image
                  src={(previewMode === 'mobile' ? activeSlide.mobileImage || activeSlide.image : activeSlide.image)!}
                  alt={activeSlide.title || 'Billboard Preview'}
                  fill
                  sizes={previewMode === 'mobile' ? '300px' : '(max-width: 1024px) 100vw, 60vw'}
                  className="object-cover object-center opacity-85"
                />
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#181614] p-6 text-center text-white/80">
                  <div className="w-11 h-11 rounded-full bg-white/10 flex items-center justify-center text-white mb-2.5">
                    <ImageIcon className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-medium text-white">No background image selected</p>
                  <div className="flex items-center gap-2 mt-4">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3.5 py-1.5 rounded-lg bg-[#5146E5] hover:bg-[#4338CA] text-white text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload</span>
                    </button>
                    <button
                      type="button"
                      onClick={openMediaModal}
                      className="px-3.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Library</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent pointer-events-none" />

              {/* Overlaid Storefront Typography */}
              <div
                className={`absolute inset-0 flex flex-col justify-end pointer-events-none ${
                  previewMode === 'mobile' ? 'p-5' : 'p-5 sm:p-8'
                }`}
              >
                <div className="max-w-md space-y-2">
                  {activeSlide.badge ? (
                    <span className="inline-block px-2 py-0.5 rounded bg-white/20 backdrop-blur-xs text-white text-[10px] font-bold tracking-widest uppercase">
                      {activeSlide.badge}
                    </span>
                  ) : (
                    <span className="inline-block px-2 py-0.5 rounded bg-white/10 text-white/40 text-[10px] font-bold tracking-widest uppercase">
                      EYEBROW BADGE
                    </span>
                  )}

                  <h3
                    className={`font-bold tracking-tight uppercase whitespace-pre-line leading-tight ${
                      previewMode === 'mobile' ? 'text-lg' : 'text-lg sm:text-2xl'
                    } ${activeSlide.title ? 'text-white' : 'text-white/40'}`}
                  >
                    {activeSlide.title || 'HEADLINE'}
                  </h3>

                  {previewMode === 'desktop' && (
                    <p
                      className={`text-xs line-clamp-2 ${
                        activeSlide.subtitle ? 'text-white/80' : 'text-white/40'
                      }`}
                    >
                      {activeSlide.subtitle || 'Subtitle description'}
                    </p>
                  )}

                  <div className="pt-1.5">
                    <span
                      className={`inline-block bg-white text-black font-bold uppercase tracking-wider rounded-sm shadow-md ${
                        previewMode === 'mobile' ? 'px-3.5 py-1.5 text-[11px]' : 'px-4 py-2 text-xs'
                      }`}
                    >
                      {activeSlide.ctaText || 'Shop Collection'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Edit Slide Properties (Right Column) */}
        <section className={`lg:col-span-5 rounded-2xl border p-5 sm:p-6 space-y-5 ${surfaceClass}`}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#1C2434] dark:text-[#F5F5F4]">
              Slide {activeSlideIdx + 1}
            </h2>
            {slides.length > 1 && (
              <button
                type="button"
                onClick={deleteActiveSlide}
                className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Slide</span>
              </button>
            )}
          </div>

          {/* Group 1: Basic Settings */}
          <div className="space-y-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-[#8C837A] dark:text-[#78716C]">
              Basic Settings
            </p>

            {/* Visibility Toggle */}
            <div className="flex items-center justify-between py-1">
              <span className="text-xs font-medium text-[#1C2434] dark:text-[#E8E1DA]">
                Show on storefront
              </span>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={activeSlide.isActive !== false}
                  onChange={(e) => updateActiveSlide('isActive', e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-[#D6D3D1] dark:bg-[#322D28] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#5146E5]" />
              </label>
            </div>

            {/* Background Image Upload / Replacement (Desktop & Mobile Variants) */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-medium text-[#5A534E] dark:text-[#D6D3D1]">
                    Background Image
                  </label>
                  <div className="inline-flex rounded-md bg-[#F4F1EB] dark:bg-[#141210] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setImageVariant('desktop')}
                      className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                        imageVariant === 'desktop'
                          ? 'bg-white dark:bg-[#282420] text-[#1C2434] dark:text-[#F5F5F4] font-medium shadow-2xs'
                          : 'text-[#78716C] dark:text-[#A8A29E]'
                      }`}
                    >
                      Desktop
                    </button>
                    <button
                      type="button"
                      onClick={() => setImageVariant('mobile')}
                      className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                        imageVariant === 'mobile'
                          ? 'bg-white dark:bg-[#282420] text-[#1C2434] dark:text-[#F5F5F4] font-medium shadow-2xs'
                          : 'text-[#78716C] dark:text-[#A8A29E]'
                      }`}
                    >
                      Mobile
                    </button>
                  </div>
                </div>
                {(imageVariant === 'mobile' ? activeSlide.mobileImage : activeSlide.image) && (
                  <button
                    type="button"
                    onClick={() =>
                      updateActiveSlide(imageVariant === 'mobile' ? 'mobileImage' : 'image', '')
                    }
                    className="text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                  >
                    {imageVariant === 'mobile' ? 'Reset to Desktop Inherit' : 'Clear'}
                  </button>
                )}
              </div>

              {(imageVariant === 'mobile' ? activeSlide.mobileImage : activeSlide.image) ? (
                <div className="flex items-center gap-3 p-2 rounded-xl bg-[#FAF9F6] dark:bg-[#13110F] border border-[#E2DDD5] dark:border-[#2F2A25]">
                  <div className="relative w-16 h-10 rounded-lg overflow-hidden bg-black shrink-0">
                    <Image
                      src={(imageVariant === 'mobile' ? activeSlide.mobileImage : activeSlide.image)!}
                      alt="Selected Banner"
                      fill
                      sizes="64px"
                      className="object-cover"
                    />
                  </div>
                  <span className="flex-1 min-w-0 text-xs font-medium truncate text-[#1C2434] dark:text-[#E8E1DA]">
                    {(imageVariant === 'mobile' ? activeSlide.mobileImage : activeSlide.image)!
                      .split('/')
                      .pop()
                      ?.split('?')[0] || 'Selected image'}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingImage}
                      className="px-2.5 py-1.5 rounded-lg border border-[#E2DDD5] dark:border-[#322D28] bg-white dark:bg-[#191715] hover:border-[#5146E5] text-[11px] font-medium transition-colors cursor-pointer text-[#1C2434] dark:text-[#E8E1DA]"
                    >
                      {uploadingImage ? 'Uploading...' : 'Replace'}
                    </button>
                    <button
                      type="button"
                      onClick={openMediaModal}
                      className="px-2.5 py-1.5 rounded-lg bg-[#EEF0FF] dark:bg-[#5146E5]/20 text-[#5146E5] dark:text-[#818CF8] hover:bg-[#E0E4FF] text-[11px] font-medium transition-colors cursor-pointer"
                    >
                      Library
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 p-3 rounded-xl border border-dashed border-[#DCD6CC] dark:border-[#332E29] bg-[#FAF9F6] dark:bg-[#13110F]">
                  <span className="text-xs text-[#78716C] dark:text-[#A8A29E]">
                    {imageVariant === 'mobile'
                      ? 'Inheriting Desktop image on mobile (optional override)'
                      : 'No image selected'}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingImage}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#5146E5] hover:bg-[#4338CA] text-white text-[11px] font-medium transition-colors cursor-pointer"
                    >
                      <Upload className="w-3 h-3" />
                      <span>{uploadingImage ? 'Uploading...' : 'Upload'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={openMediaModal}
                      className="px-2.5 py-1.5 rounded-lg border border-[#E2DDD5] dark:border-[#322D28] bg-white dark:bg-[#191715] text-[11px] font-medium transition-colors cursor-pointer text-[#1C2434] dark:text-[#E8E1DA]"
                    >
                      Library
                    </button>
                  </div>
                </div>
              )}

              <AdminUploadGuidelines spec={BANNER_UPLOAD_SPECS[imageVariant]} compact />

              <details className="text-[11px] text-[#8C837A] dark:text-[#78716C]">
                <summary className="cursor-pointer hover:text-[#1C2434] dark:hover:text-[#E8E1DA] select-none">
                  Paste {imageVariant} image URL manually
                </summary>
                <div className="pt-1.5">
                  <input
                    type="text"
                    value={(imageVariant === 'mobile' ? activeSlide.mobileImage : activeSlide.image) || ''}
                    onChange={(e) =>
                      updateActiveSlide(imageVariant === 'mobile' ? 'mobileImage' : 'image', e.target.value)
                    }
                    placeholder="/media/image/... or https://res.cloudinary.com/..."
                    className={inputClass}
                  />
                </div>
              </details>
            </div>

            {/* Top Eyebrow Badge */}
            <div className="space-y-1">
              <label className="block text-xs font-medium text-[#5A534E] dark:text-[#D6D3D1]">
                Top Eyebrow Badge
              </label>
              <input
                type="text"
                value={activeSlide.badge || ''}
                onChange={(e) => updateActiveSlide('badge', e.target.value)}
                placeholder="PERMANENT ATELIER COLLECTION"
                className={inputClass}
              />
            </div>

            {/* Main Headline */}
            <div className="space-y-1">
              <label className="block text-xs font-medium text-[#5A534E] dark:text-[#D6D3D1]">
                Main Headline
              </label>
              <textarea
                rows={2}
                value={activeSlide.title || ''}
                onChange={(e) => updateActiveSlide('title', e.target.value)}
                placeholder={'ARCHITECTURAL FORM.\nEVERYDAY PURPOSE.'}
                required
                className={`${inputClass} resize-none`}
              />
            </div>

            {/* Subtitle Description */}
            <div className="space-y-1">
              <label className="block text-xs font-medium text-[#5A534E] dark:text-[#D6D3D1]">
                Subtitle Description
              </label>
              <textarea
                rows={2}
                value={activeSlide.subtitle || ''}
                onChange={(e) => updateActiveSlide('subtitle', e.target.value)}
                placeholder="Discover our permanent collection of sculptural silhouettes."
                required
                className={`${inputClass} resize-none`}
              />
            </div>
          </div>

          {/* Group 2: Call to Action */}
          <div className="space-y-3 pt-2 border-t border-[#EFECE6] dark:border-[#262320]">
            <p className="text-[11px] font-medium uppercase tracking-wider text-[#8C837A] dark:text-[#78716C]">
              Call to Action
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-[#5A534E] dark:text-[#D6D3D1]">
                  Button Text
                </label>
                <input
                  type="text"
                  value={activeSlide.ctaText || ''}
                  onChange={(e) => updateActiveSlide('ctaText', e.target.value)}
                  placeholder="Shop Collection"
                  className={inputClass}
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-[#5A534E] dark:text-[#D6D3D1]">
                  Button Destination URL
                </label>
                <input
                  type="text"
                  value={activeSlide.ctaLink || ''}
                  onChange={(e) => updateActiveSlide('ctaLink', e.target.value)}
                  placeholder="/shop"
                  className={inputClass}
                />
              </div>
            </div>
          </div>

          {/* 4. Primary Action */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => handleSave()}
              disabled={saving || loading || loadFailed}
              className="w-full py-2.5 rounded-lg text-xs font-semibold bg-[#5146E5] hover:bg-[#4338CA] text-white shadow-xs disabled:opacity-50 transition-colors cursor-pointer"
            >
              {saving ? 'Publishing...' : 'Apply & Publish Slide'}
            </button>
          </div>
        </section>
      </div>

      {/* Artwork Library Modal */}
      {isMediaModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            className={`relative w-full max-w-4xl max-h-[85vh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden ${surfaceClass}`}
          >
            <div className="px-5 py-4 border-b border-[#EFECE6] dark:border-[#262320] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#1C2434] dark:text-[#F5F5F4]">
                Choose Artwork for Slide {activeSlideIdx + 1}
              </h3>
              <button
                type="button"
                onClick={() => setIsMediaModalOpen(false)}
                className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 text-[#78716C] hover:text-[#1C2434] dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-3 border-b border-[#EFECE6] dark:border-[#262320] flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#8C837A]" />
                <input
                  type="text"
                  value={mediaSearch}
                  onChange={(e) => setMediaSearch(e.target.value)}
                  placeholder="Search presets..."
                  className={`${inputClass} pl-9`}
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  fileInputRef.current?.click();
                  setIsMediaModalOpen(false);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#5146E5] hover:bg-[#4338CA] text-white text-xs font-medium cursor-pointer shadow-xs"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload from Device</span>
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredPresets.map((preset, idx) => {
                const isSelected = activeSlide.image === preset.url;
                return (
                  <div
                    key={idx}
                    onClick={() => selectImageFromPreset(preset.url)}
                    className={`group relative rounded-xl overflow-hidden border cursor-pointer transition-all hover:shadow-md ${
                      isSelected
                        ? 'border-[#5146E5] ring-2 ring-[#5146E5]/30'
                        : 'border-[#EAE5DC] dark:border-[#2B2723] hover:border-[#5146E5]/50'
                    }`}
                  >
                    <div className="relative aspect-[16/9] w-full bg-black">
                      <Image
                        src={preset.url}
                        alt={preset.title}
                        fill
                        sizes="280px"
                        className="object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      {isSelected && (
                        <div className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-[#5146E5] text-white text-[10px] font-medium shadow">
                          Selected
                        </div>
                      )}
                    </div>
                    <div className="p-2.5">
                      <p className="text-xs font-medium text-[#1C2434] dark:text-[#E8E1DA] truncate">
                        {preset.title}
                      </p>
                      <span className="text-[11px] text-[#8C837A] dark:text-[#78716C]">
                        {preset.category}
                      </span>
                    </div>
                  </div>
                );
              })}

              {!loadingMedia &&
                mediaLibrary.map((item) => {
                  const isSelected = activeSlide.image === item.url;
                  return (
                    <div
                      key={item.id}
                      onClick={() => selectImageFromPreset(item.url)}
                      className={`group relative rounded-xl overflow-hidden border cursor-pointer transition-all hover:shadow-md ${
                        isSelected
                          ? 'border-[#5146E5] ring-2 ring-[#5146E5]/30'
                          : 'border-[#EAE5DC] dark:border-[#2B2723] hover:border-[#5146E5]/50'
                      }`}
                    >
                      <div className="relative aspect-[16/9] w-full bg-black">
                        <Image
                          src={item.url}
                          alt={item.filename}
                          fill
                          sizes="280px"
                          className="object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </div>
                      <div className="p-2.5">
                        <p className="text-xs font-medium text-[#1C2434] dark:text-[#E8E1DA] truncate">
                          {item.filename}
                        </p>
                        <span className="text-[11px] text-[#8C837A] dark:text-[#78716C]">
                          Uploaded Asset
                        </span>
                      </div>
                    </div>
                  );
                })}
            </div>

            <div className="px-5 py-3 border-t border-[#EFECE6] dark:border-[#262320] flex items-center justify-end">
              <button
                type="button"
                onClick={() => setIsMediaModalOpen(false)}
                className="px-3.5 py-1.5 rounded-lg border border-[#E2DDD5] dark:border-[#322D28] text-xs font-medium text-[#1C2434] dark:text-[#E8E1DA] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
