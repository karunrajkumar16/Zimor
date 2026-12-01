'use client';

import React, { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  Upload,
  CheckCircle2,
  AlertTriangle,
  X,
  RefreshCw,
  ExternalLink,
  RotateCcw,
  FileCheck,
  Monitor,
  Smartphone,
  ChevronRight,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { uploadDirectToCloudinary } from '@/lib/cloudinaryDirectUpload';
import { useAdminTheme } from '@/context/AdminThemeContext';
import type { AboutMediaMapping } from '@/types';

const FALLBACK_ABOUT_MEDIA: AboutMediaMapping = {
  brandOverview: {
    id: 'brandOverview',
    title: 'Brand Overview Canvas',
    subtitle: 'Panoramic Editorial Banner',
    description: 'Wide-canvas visual displayed at the top of the About Us page.',
    recommendedAspect: '21:9 or 24:9 Panoramic (16:9 Mobile)',
    recommendedResolution: '2400 x 900 px (min 1920 x 720)',
    url: 'https://res.cloudinary.com/kbeyfu3d/image/upload/v1794917844/zimor/lifestyle/corporate-workspace-horizontal.webp',
    publicId: 'zimor/lifestyle/corporate-workspace-horizontal',
    alt: 'ZIMOR Premium fashion and accessories collection overview',
    updatedAt: '2026-11-24T00:00:00.000Z',
  },
  brandStory: {
    id: 'brandStory',
    title: 'Brand Story Portrait',
    subtitle: 'Atelier & Craftsmanship',
    description: 'Editorial portrait displayed alongside the Brand Story narrative.',
    recommendedAspect: '3:4 Portrait (4:5 Mobile)',
    recommendedResolution: '1200 x 1500 px (min 800 x 1000)',
    url: 'https://res.cloudinary.com/kbeyfu3d/image/upload/v1794917849/zimor/about/craftsmanship-atelier.webp',
    publicId: 'zimor/about/craftsmanship-atelier',
    alt: 'Precision, care and attention to detail in craftsmanship',
    updatedAt: '2026-11-24T00:00:00.000Z',
  },
  brandVision: {
    id: 'brandVision',
    title: 'Brand Vision Spread',
    subtitle: 'Editorial Spread Card',
    description: 'Background visual for the Brand Vision editorial card.',
    recommendedAspect: '4:3 Card (4:5 Mobile / 1:1 Tablet)',
    recommendedResolution: '1200 x 1200 px (min 800 x 800)',
    url: 'https://res.cloudinary.com/kbeyfu3d/image/upload/v1794917848/zimor/about/brand-vision-duo-colleagues.webp',
    publicId: 'zimor/about/brand-vision-duo-colleagues',
    alt: 'ZIMOR Brand Vision – Inspiring women through distinctive design and accessible premium fashion',
    updatedAt: '2026-11-24T00:00:00.000Z',
  },
  brandMission: {
    id: 'brandMission',
    title: 'Brand Mission Spread',
    subtitle: 'Editorial Spread Card',
    description: 'Background visual for the Brand Mission editorial card.',
    recommendedAspect: '4:3 Card (4:5 Mobile / 1:1 Tablet)',
    recommendedResolution: '1200 x 1200 px (min 800 x 800)',
    url: 'https://res.cloudinary.com/kbeyfu3d/image/upload/v1794917847/zimor/about/brand-mission-leather.webp',
    publicId: 'zimor/about/brand-mission-leather',
    alt: 'ZIMOR Brand Mission – Fashion-forward handbags and meticulous craftsmanship',
    updatedAt: '2026-11-24T00:00:00.000Z',
  },
  brandValues: {
    id: 'brandValues',
    title: 'Brand Values Visual',
    subtitle: 'Quiet Luxury Atelier',
    description: 'Craftsmanship visual displayed alongside the Brand Values list.',
    recommendedAspect: '4:5 Portrait',
    recommendedResolution: '1200 x 1500 px (min 800 x 1000)',
    url: 'https://res.cloudinary.com/kbeyfu3d/image/upload/v1794917850/zimor/about/brand-values-craft.webp',
    publicId: 'zimor/about/brand-values-craft',
    alt: 'Artisanal leathercraft and precision stitching at the Zimor atelier',
    updatedAt: '2026-11-24T00:00:00.000Z',
  },
};

const SECTION_KEYS: Array<keyof AboutMediaMapping> = [
  'brandOverview',
  'brandStory',
  'brandVision',
  'brandMission',
  'brandValues',
];

const SECTION_SHORT_LABELS: Record<string, string> = {
  brandOverview: 'Brand Overview',
  brandStory: 'Brand Story',
  brandVision: 'Brand Vision',
  brandMission: 'Brand Mission',
  brandValues: 'Brand Values',
};

const SECTION_RATIOS: Record<string, { desktop: string; mobile: string }> = {
  brandOverview: { desktop: '21:9', mobile: '16:9' },
  brandStory: { desktop: '3:4', mobile: '4:5' },
  brandVision: { desktop: '4:3', mobile: '4:5' },
  brandMission: { desktop: '4:3', mobile: '4:5' },
  brandValues: { desktop: '4:5', mobile: '4:5' },
};

interface StagedUpload {
  file: File;
  previewUrl: string;
  dimensions?: { width: number; height: number };
}

export default function AdminAboutMediaPage() {
  const { isDark } = useAdminTheme();

  const [mediaMapping, setMediaMapping] = useState<AboutMediaMapping>(FALLBACK_ABOUT_MEDIA);
  const [loading, setLoading] = useState<boolean>(true);
  const [uploadingSection, setUploadingSection] = useState<string | null>(null);
  const [resettingSection, setResettingSection] = useState<string | null>(null);

  const [stagedUploads, setStagedUploads] = useState<Record<string, StagedUpload>>({});
  const [altTexts, setAltTexts] = useState<Record<string, string>>({});
  const [viewportModes, setViewportModes] = useState<Record<string, 'desktop' | 'mobile'>>({
    brandOverview: 'desktop',
    brandStory: 'desktop',
    brandVision: 'desktop',
    brandMission: 'desktop',
    brandValues: 'desktop',
  });
  const [expandedAdvanced, setExpandedAdvanced] = useState<Record<string, boolean>>({});
  const [draggingSection, setDraggingSection] = useState<string | null>(null);

  const [notification, setNotification] = useState<{
    type: 'success' | 'error' | 'warning';
    text: string;
  } | null>(null);

  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const cardSurface = isDark
    ? 'bg-[#191715] border-[#2B2723]'
    : 'bg-white border-[#EAE5DC] shadow-xs';

  const fetchMedia = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/about-media');
      const data = await res.json();
      if (data.media) {
        setMediaMapping(data.media);
        const initialAlt: Record<string, string> = {};
        for (const key of SECTION_KEYS) {
          initialAlt[key] = data.media[key]?.alt || FALLBACK_ABOUT_MEDIA[key]?.alt || '';
        }
        setAltTexts(initialAlt);
      }
    } catch (err: any) {
      console.error('Failed to fetch about media:', err);
      setNotification({
        type: 'error',
        text: 'Failed to load About page media.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMedia();
  }, []);

  useEffect(() => {
    return () => {
      Object.values(stagedUploads).forEach((s) => {
        if (s.previewUrl.startsWith('blob:')) {
          URL.revokeObjectURL(s.previewUrl);
        }
      });
    };
  }, [stagedUploads]);

  const handleFileSelection = (sectionKey: string, file: File) => {
    setNotification(null);

    const isWebpMime = file.type === 'image/webp';
    const isWebpExt = file.name.toLowerCase().endsWith('.webp');

    if (!isWebpMime || !isWebpExt) {
      const ext = file.name.split('.').pop()?.toUpperCase() || 'UNKNOWN';
      setNotification({
        type: 'error',
        text: `"${file.name}" (${ext}) is not supported. Please select a WebP (.webp) image.`,
      });
      if (fileInputRefs.current[sectionKey]) {
        fileInputRefs.current[sectionKey]!.value = '';
      }
      return;
    }

    const prev = stagedUploads[sectionKey];
    if (prev && prev.previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(prev.previewUrl);
    }

    const previewUrl = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      setStagedUploads((curr) => ({
        ...curr,
        [sectionKey]: {
          file,
          previewUrl,
          dimensions: { width: img.naturalWidth, height: img.naturalHeight },
        },
      }));
    };
    img.src = previewUrl;

    setStagedUploads((curr) => ({
      ...curr,
      [sectionKey]: { file, previewUrl },
    }));
  };

  const handleDiscardStaged = (sectionKey: string) => {
    const staged = stagedUploads[sectionKey];
    if (staged && staged.previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(staged.previewUrl);
    }
    setStagedUploads((curr) => {
      const updated = { ...curr };
      delete updated[sectionKey];
      return updated;
    });
    if (fileInputRefs.current[sectionKey]) {
      fileInputRefs.current[sectionKey]!.value = '';
    }
  };

  const handleUploadAndPublish = async (sectionKey: string) => {
    const staged = stagedUploads[sectionKey];
    const sec = mediaMapping[sectionKey] || FALLBACK_ABOUT_MEDIA[sectionKey];
    const currentAlt = (altTexts[sectionKey] ?? sec.alt ?? '').trim();
    const isAltChanged = currentAlt !== (sec.alt || '').trim();

    if (!staged && !isAltChanged) {
      setNotification({
        type: 'warning',
        text: `Select a new WebP image or update the alt description for ${sec.title} before publishing.`,
      });
      return;
    }

    setUploadingSection(sectionKey);
    setNotification(null);

    try {
      let payload: Record<string, unknown> = { alt: currentAlt };

      if (staged) {
        const uploaded = await uploadDirectToCloudinary(staged.file, {
          folder: 'zimor/about',
          resourceType: 'image',
          allowedFormats: ['webp'],
          alt: currentAlt,
        });

        payload = {
          url: uploaded.secureUrl,
          publicId: uploaded.publicId,
          alt: currentAlt,
          width: uploaded.width,
          height: uploaded.height,
          size: uploaded.size,
        };
      }

      const res = await apiFetch(`/api/about-media/${sectionKey}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Failed to update section media');
      }

      if (data.media) {
        setMediaMapping(data.media);
      }

      setNotification({
        type: 'success',
        text: staged
          ? `Published new image for ${sec.title}.`
          : `Saved alt description for ${sec.title}.`,
      });

      if (staged) {
        handleDiscardStaged(sectionKey);
      }
    } catch (err: any) {
      console.error('Failed to publish media:', err);
      setNotification({
        type: 'error',
        text: err.message || 'An error occurred while publishing.',
      });
    } finally {
      setUploadingSection(null);
    }
  };

  const handleResetSection = async (sectionKey: string) => {
    const sec = mediaMapping[sectionKey] || FALLBACK_ABOUT_MEDIA[sectionKey];
    const confirmed = window.confirm(
      `Reset "${sec.title}" back to the default image?`
    );
    if (!confirmed) return;

    setResettingSection(sectionKey);
    setNotification(null);

    try {
      const res = await apiFetch('/api/about-media/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ section: sectionKey }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to reset section.');
      }
      if (data.media) {
        setMediaMapping(data.media);
        setAltTexts((curr) => ({
          ...curr,
          [sectionKey]: data.media[sectionKey]?.alt || FALLBACK_ABOUT_MEDIA[sectionKey].alt,
        }));
      }
      setNotification({
        type: 'success',
        text: `Reset ${sec.title} to default image.`,
      });
      handleDiscardStaged(sectionKey);
    } catch (err: any) {
      setNotification({
        type: 'error',
        text: err.message || 'Failed to reset section.',
      });
    } finally {
      setResettingSection(null);
    }
  };

  const scrollToSection = (sectionKey: string) => {
    const el = document.getElementById(`section-card-${sectionKey}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const toggleViewportMode = (sectionKey: string, mode: 'desktop' | 'mobile') => {
    setViewportModes((curr) => ({ ...curr, [sectionKey]: mode }));
  };

  const toggleAdvancedDetails = (sectionKey: string) => {
    setExpandedAdvanced((curr) => ({ ...curr, [sectionKey]: !curr[sectionKey] }));
  };

  return (
    <div className="space-y-8 max-w-5xl mx-auto pb-20">
      {/* Minimal Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#1C2434] dark:text-[#F5F5F4]">
            About Page Media
          </h1>
          <p className="text-sm mt-1 text-[#78716C] dark:text-[#A8A29E]">
            Preview and update editorial imagery shown on the About Us storefront.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <Link
            href="/about"
            target="_blank"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-[#E5DFD7] dark:border-[#322D28] bg-white dark:bg-[#191715] text-[#1C2434] dark:text-[#E8E1DA] hover:border-[#5146E5] hover:text-[#5146E5] transition-colors cursor-pointer"
          >
            <span>View Live Page</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
          <button
            type="button"
            onClick={fetchMedia}
            disabled={loading}
            aria-label="Refresh media"
            className="p-2 rounded-lg border border-[#E5DFD7] dark:border-[#322D28] bg-white dark:bg-[#191715] text-[#78716C] dark:text-[#A8A29E] hover:text-[#5146E5] transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Quick Section Nav */}
      <nav className="flex flex-wrap items-center gap-2">
        {SECTION_KEYS.map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => scrollToSection(key)}
            className="px-3.5 py-1.5 rounded-full text-xs font-medium border border-[#EAE5DC] dark:border-[#2B2723] bg-white dark:bg-[#191715] text-[#5A534E] dark:text-[#B4B4B4] hover:border-[#5146E5]/50 hover:text-[#1C2434] dark:hover:text-[#F5F5F4] transition-colors cursor-pointer"
          >
            {SECTION_SHORT_LABELS[key]}
          </button>
        ))}
      </nav>

      {/* Feedback Banner */}
      {notification && (
        <div
          className={`p-3.5 rounded-xl text-xs flex items-center justify-between gap-3 border ${
            notification.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-400'
              : notification.type === 'warning'
              ? 'bg-amber-500/10 border-amber-500/20 text-amber-700 dark:text-amber-400'
              : 'bg-rose-500/10 border-rose-500/20 text-rose-700 dark:text-rose-400'
          }`}
        >
          <div className="flex items-center gap-2">
            {notification.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span className="font-medium">{notification.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotification(null)}
            className="opacity-70 hover:opacity-100 p-0.5 rounded transition-opacity cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Media Section Cards */}
      <div className="space-y-8">
        {SECTION_KEYS.map((key) => {
          const sec = mediaMapping[key] || FALLBACK_ABOUT_MEDIA[key];
          const staged = stagedUploads[key];
          const isUploading = uploadingSection === key;
          const isResetting = resettingSection === key;
          const isDragging = draggingSection === key;
          const currentAlt = altTexts[key] ?? sec.alt ?? '';
          const isAltChanged = currentAlt.trim() !== (sec.alt || '').trim();
          const canPublish = Boolean(staged) || isAltChanged;
          const activeImageSrc = staged ? staged.previewUrl : sec.url;
          const mode = viewportModes[key] || 'desktop';
          const ratios = SECTION_RATIOS[key];
          const isAdvancedOpen = Boolean(expandedAdvanced[key]);

          const dimensionsText = staged?.dimensions
            ? `${staged.dimensions.width} × ${staged.dimensions.height} px (staged)`
            : sec.width && sec.height
            ? `${sec.width} × ${sec.height} px`
            : 'Available after upload';

          return (
            <section
              key={key}
              id={`section-card-${key}`}
              className={`rounded-2xl border p-6 sm:p-8 space-y-6 scroll-mt-20 transition-colors ${cardSurface}`}
            >
              {/* 1. Section Title, Short Description & Preview Mode Switch */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-lg font-semibold tracking-tight text-[#1C2434] dark:text-[#F5F5F4]">
                      {sec.title}
                    </h2>
                    {staged && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/10 text-amber-700 dark:text-amber-400">
                        Unpublished changes
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-[#78716C] dark:text-[#A8A29E]">
                    {sec.description}
                  </p>
                </div>

                {/* Desktop / Mobile Toggle */}
                <div className="inline-flex items-center p-1 rounded-lg bg-[#F4F1EB] dark:bg-[#12100E] self-start sm:self-center shrink-0">
                  <button
                    type="button"
                    onClick={() => toggleViewportMode(key, 'desktop')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
                      mode === 'desktop'
                        ? 'bg-white dark:bg-[#282420] text-[#1C2434] dark:text-[#F5F5F4] shadow-xs'
                        : 'text-[#78716C] dark:text-[#A8A29E] hover:text-[#1C2434] dark:hover:text-[#F5F5F4]'
                    }`}
                  >
                    <Monitor className="w-3.5 h-3.5" />
                    <span>Desktop</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleViewportMode(key, 'mobile')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
                      mode === 'mobile'
                        ? 'bg-white dark:bg-[#282420] text-[#1C2434] dark:text-[#F5F5F4] shadow-xs'
                        : 'text-[#78716C] dark:text-[#A8A29E] hover:text-[#1C2434] dark:hover:text-[#F5F5F4]'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>Mobile</span>
                  </button>
                </div>
              </div>

              {/* 2. Large Storefront Image Preview */}
              <div className="rounded-xl bg-[#F8F6F2] dark:bg-[#12100E] p-4 sm:p-6">
                {key === 'brandOverview' && (
                  <div className="flex justify-center">
                    <div
                      className={`relative overflow-hidden bg-[#141210] rounded-xl shadow-xs transition-all ${
                        mode === 'mobile'
                          ? 'w-full max-w-[420px] aspect-[16/9]'
                          : 'w-full aspect-[21/9] lg:aspect-[24/9] min-h-[220px] sm:min-h-[300px]'
                      }`}
                    >
                      {activeImageSrc && (
                        <Image
                          src={activeImageSrc}
                          alt={currentAlt || sec.alt || sec.title}
                          fill
                          unoptimized
                          className="object-cover object-center"
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent pointer-events-none" />
                      <div className="absolute bottom-3 left-3 sm:bottom-5 sm:left-5 z-10 text-white">
                        <span className="inline-flex items-center px-3.5 py-1.5 rounded-full bg-black/60 backdrop-blur-md text-white/95 text-[10px] uppercase tracking-[0.2em] font-semibold border border-white/15">
                          ZIMOR · Distinctive Silhouettes &amp; Thoughtful Construction
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {key === 'brandStory' && (
                  <div className="flex flex-col items-center justify-center">
                    <div
                      className={`relative overflow-hidden bg-[#141210] rounded-xl shadow-xs transition-all ${
                        mode === 'mobile'
                          ? 'w-full max-w-[340px] aspect-[4/5]'
                          : 'w-full max-w-[380px] aspect-[3/4]'
                      }`}
                    >
                      {activeImageSrc && (
                        <Image
                          src={activeImageSrc}
                          alt={currentAlt || sec.alt || sec.title}
                          fill
                          unoptimized
                          className="object-cover object-center"
                        />
                      )}
                    </div>
                    <p className="text-xs text-center mt-3 max-w-sm text-[#78716C] dark:text-[#A8A29E]">
                      Crafted with care and precision · Founded by Swati Singh
                    </p>
                  </div>
                )}

                {key === 'brandVision' && (
                  <div className="flex justify-center">
                    <div
                      className={`relative overflow-hidden bg-[#141210] rounded-xl shadow-xs flex flex-col justify-end transition-all ${
                        mode === 'mobile'
                          ? 'w-full max-w-[360px] aspect-[4/5] p-5'
                          : 'w-full max-w-2xl aspect-[4/3] min-h-[320px] p-6 sm:p-8'
                      }`}
                    >
                      {activeImageSrc && (
                        <Image
                          src={activeImageSrc}
                          alt={currentAlt || sec.alt || sec.title}
                          fill
                          unoptimized
                          className="object-cover object-center"
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/10 pointer-events-none" />
                      <div className="relative z-10 text-white max-w-lg space-y-1.5">
                        <h3 className="text-xl sm:text-2xl font-serif font-normal text-white tracking-tight">
                          Brand Vision
                        </h3>
                        <p className="text-xs sm:text-[13px] text-white/90 font-normal leading-relaxed line-clamp-3">
                          To become a globally recognised contemporary fashion accessories brand that inspires women through distinctive design, creativity and accessible premium fashion.
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {key === 'brandMission' && (
                  <div className="flex justify-center">
                    <div
                      className={`relative overflow-hidden bg-[#141210] rounded-xl shadow-xs flex flex-col justify-end transition-all ${
                        mode === 'mobile'
                          ? 'w-full max-w-[360px] aspect-[4/5] p-5'
                          : 'w-full max-w-2xl aspect-[4/3] min-h-[320px] p-6 sm:p-8'
                      }`}
                    >
                      {activeImageSrc && (
                        <Image
                          src={activeImageSrc}
                          alt={currentAlt || sec.alt || sec.title}
                          fill
                          unoptimized
                          className="object-cover object-center"
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/10 pointer-events-none" />
                      <div className="relative z-10 text-white max-w-lg space-y-1.5">
                        <h3 className="text-xl sm:text-2xl font-serif font-normal text-white tracking-tight">
                          Brand Mission
                        </h3>
                        <p className="text-xs sm:text-[13px] text-white/90 font-normal leading-relaxed line-clamp-3">
                          To create fashion-forward handbags and accessories that combine distinctive aesthetics, functional design and quality, empowering modern women to express their individuality confidently.
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {key === 'brandValues' && (
                  <div className="flex flex-col items-center justify-center">
                    <div
                      className={`relative overflow-hidden bg-[#141210] rounded-xl shadow-xs transition-all ${
                        mode === 'mobile'
                          ? 'w-full max-w-[340px] aspect-[4/5]'
                          : 'w-full max-w-[380px] aspect-[4/5]'
                      }`}
                    >
                      {activeImageSrc && (
                        <Image
                          src={activeImageSrc}
                          alt={currentAlt || sec.alt || sec.title}
                          fill
                          unoptimized
                          className="object-cover object-center"
                        />
                      )}
                    </div>
                    <blockquote className="text-xs italic text-center leading-relaxed text-[#78716C] dark:text-[#A8A29E] mt-3 max-w-md">
                      &ldquo;Fashion should not be limited to special occasions. Every day is an opportunity to express yourself.&rdquo;
                    </blockquote>
                  </div>
                )}
              </div>

              {/* 3. Upload & Alt Description */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                {/* WebP Dropzone */}
                <div className="md:col-span-7 space-y-2">
                  <label className="block text-xs font-medium text-[#5A534E] dark:text-[#D6D3D1]">
                    Replace Image
                  </label>
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setDraggingSection(key);
                    }}
                    onDragLeave={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setDraggingSection(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setDraggingSection(null);
                      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                        handleFileSelection(key, e.dataTransfer.files[0]);
                      }
                    }}
                    onClick={() => fileInputRefs.current[key]?.click()}
                    className={`border border-dashed rounded-xl px-5 py-6 text-center cursor-pointer transition-all ${
                      isDragging
                        ? 'border-[#5146E5] bg-[#5146E5]/10'
                        : staged
                        ? 'border-[#5146E5]/50 bg-[#5146E5]/[0.04]'
                        : isDark
                        ? 'border-[#332E29] hover:border-[#5146E5]/60 bg-[#141210]/60'
                        : 'border-[#DCD6CC] hover:border-[#5146E5]/60 bg-[#FAF9F6]'
                    }`}
                  >
                    <input
                      ref={(el) => {
                        fileInputRefs.current[key] = el;
                      }}
                      type="file"
                      accept="image/webp,.webp"
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          handleFileSelection(key, e.target.files[0]);
                        }
                      }}
                    />

                    <div className="flex flex-col items-center justify-center space-y-2">
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                          staged
                            ? 'bg-[#5146E5] text-white'
                            : 'bg-[#EEF0FF] dark:bg-[#5146E5]/20 text-[#5146E5] dark:text-[#818CF8]'
                        }`}
                      >
                        {staged ? <FileCheck className="w-4 h-4" /> : <Upload className="w-4 h-4" />}
                      </div>

                      {staged ? (
                        <div>
                          <span className="font-medium text-xs text-[#5146E5] dark:text-[#818CF8] block truncate max-w-xs mx-auto">
                            {staged.file.name}
                          </span>
                          <span className="text-[11px] mt-0.5 block text-[#78716C] dark:text-[#A8A29E]">
                            Ready to publish
                          </span>
                        </div>
                      ) : (
                        <div>
                          <span className="font-medium text-xs block text-[#1C2434] dark:text-[#E8E1DA]">
                            Drop a WebP image here, or click to browse
                          </span>
                          <span className="text-[11px] mt-0.5 block text-[#8C837A] dark:text-[#78716C]">
                            WebP format (.webp)
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Alt Description */}
                <div className="md:col-span-5 space-y-2">
                  <label
                    htmlFor={`alt-${key}`}
                    className="block text-xs font-medium text-[#5A534E] dark:text-[#D6D3D1]"
                  >
                    Alt Description
                  </label>
                  <textarea
                    id={`alt-${key}`}
                    rows={3}
                    value={currentAlt}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAltTexts((curr) => ({ ...curr, [key]: val }));
                    }}
                    placeholder="Describe this image for accessibility and search"
                    className="w-full px-3.5 py-2.5 rounded-xl border text-xs leading-relaxed resize-none focus:outline-none focus:border-[#5146E5] focus:ring-1 focus:ring-[#5146E5]/20 transition-all bg-[#FAF9F6] dark:bg-[#141210] border-[#E2DDD5] dark:border-[#322E2A] text-[#1C2434] dark:text-[#F5F5F4] placeholder-[#A8A29E]"
                  />
                </div>
              </div>

              {/* 4. Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleUploadAndPublish(key)}
                    disabled={isUploading || !canPublish}
                    className={`px-4 py-2.5 rounded-lg text-xs font-semibold flex items-center gap-2 transition-all ${
                      canPublish
                        ? 'bg-[#5146E5] hover:bg-[#4338CA] text-white cursor-pointer shadow-xs'
                        : 'bg-[#F0ECE4] dark:bg-[#25221F] text-[#A8A29E] dark:text-[#6E6760] cursor-not-allowed'
                    }`}
                  >
                    {isUploading ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Publishing...</span>
                      </>
                    ) : (
                      <>
                        <Upload className="w-3.5 h-3.5" />
                        <span>Save &amp; Publish</span>
                      </>
                    )}
                  </button>

                  {staged && (
                    <button
                      type="button"
                      onClick={() => handleDiscardStaged(key)}
                      className="px-3.5 py-2.5 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/20 transition-colors cursor-pointer"
                    >
                      Discard
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleResetSection(key)}
                  disabled={isResetting || isUploading}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-[#78716C] dark:text-[#A8A29E] hover:text-[#1C2434] dark:hover:text-[#F5F5F4] hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <RotateCcw className={`w-3.5 h-3.5 ${isResetting ? 'animate-spin' : ''}`} />
                  <span>Reset to Default</span>
                </button>
              </div>

              {/* 5. Collapsible Advanced Details (Hidden by Default) */}
              <div className="pt-2 border-t border-[#EFECE6] dark:border-[#262320]">
                <button
                  type="button"
                  onClick={() => toggleAdvancedDetails(key)}
                  aria-expanded={isAdvancedOpen}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8C837A] dark:text-[#78716C] hover:text-[#1C2434] dark:hover:text-[#E8E1DA] transition-colors cursor-pointer"
                >
                  <ChevronRight
                    className={`w-3.5 h-3.5 transition-transform duration-150 ${
                      isAdvancedOpen ? 'rotate-90' : ''
                    }`}
                  />
                  <span>Advanced Details</span>
                </button>

                {isAdvancedOpen && (
                  <dl className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3 rounded-xl bg-[#FAF8F4] dark:bg-[#141210] p-4 text-xs">
                    <div>
                      <dt className="text-[#8C837A] dark:text-[#78716C]">Cloudinary Public ID</dt>
                      <dd className="mt-0.5 font-mono text-[11px] text-[#1C2434] dark:text-[#E8E1DA] break-all">
                        {sec.publicId || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#8C837A] dark:text-[#78716C]">Storage Path</dt>
                      <dd className="mt-0.5 font-mono text-[11px] text-[#1C2434] dark:text-[#E8E1DA]">
                        zimor/about/
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#8C837A] dark:text-[#78716C]">Aspect Ratios</dt>
                      <dd className="mt-0.5 text-[#1C2434] dark:text-[#E8E1DA]">
                        Desktop {ratios.desktop} · Mobile {ratios.mobile}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#8C837A] dark:text-[#78716C]">Image Dimensions</dt>
                      <dd className="mt-0.5 font-mono text-[11px] text-[#1C2434] dark:text-[#E8E1DA]">
                        {dimensionsText}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#8C837A] dark:text-[#78716C]">Recommended Size</dt>
                      <dd className="mt-0.5 font-mono text-[11px] text-[#1C2434] dark:text-[#E8E1DA]">
                        {sec.recommendedResolution}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#8C837A] dark:text-[#78716C]">Last Synced</dt>
                      <dd className="mt-0.5 font-mono text-[11px] text-[#1C2434] dark:text-[#E8E1DA]">
                        {sec.updatedAt ? new Date(sec.updatedAt).toLocaleString('en-IN') : '—'}
                      </dd>
                    </div>
                  </dl>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
