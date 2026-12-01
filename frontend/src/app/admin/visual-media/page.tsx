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
import { VisualMediaItem } from '@/types';

// ============================================================================
// VERIFIED FACTORY DEFAULTS (MATCHING BACKEND MONGODB SITE CONTENT)
// ============================================================================

const INITIAL_VISUAL_MEDIA: Record<string, VisualMediaItem> = {
  // 1. Homepage → Shop by Lifestyle
  lifestyle_everyday: {
    id: 'lifestyle_everyday',
    scope: 'homepage',
    sectionGroup: 'Shop by Lifestyle',
    title: 'Everyday Lifestyle',
    label: 'The Classic Shoulder Bag — Editorial Visual',
    description: 'Editorial visual displayed on the Everyday lifestyle card on the Homepage.',
    recommendedAspect: '3:4 Portrait (4:5 Mobile)',
    recommendedResolution: '1200 x 1600 px (min 800 x 1060)',
    url: 'https://res.cloudinary.com/kbeyfu3d/image/upload/v1794917846/zimor/lifestyle/brandgirl3.webp',
    publicId: 'zimor/lifestyle/brandgirl3',
    alt: 'EVERYDAY — For the everyday. The Classic Shoulder Bag',
    cloudinaryFolder: 'zimor/homepage/lifestyle',
    mediaType: 'image',
  },
  lifestyle_work: {
    id: 'lifestyle_work',
    scope: 'homepage',
    sectionGroup: 'Shop by Lifestyle',
    title: 'Work Lifestyle',
    label: 'The Rabota & Delo Totes — Editorial Visual',
    description: 'Editorial visual displayed on the Work lifestyle card on the Homepage.',
    recommendedAspect: '3:4 Portrait (4:5 Mobile)',
    recommendedResolution: '1200 x 1600 px (min 800 x 1060)',
    url: 'https://res.cloudinary.com/kbeyfu3d/image/upload/v1794917850/zimor/about/image.webp',
    publicId: 'zimor/about/image',
    alt: 'WORK — For what lies ahead. The Rabota & Delo Totes',
    cloudinaryFolder: 'zimor/homepage/lifestyle',
    mediaType: 'image',
  },
  lifestyle_travel: {
    id: 'lifestyle_travel',
    scope: 'homepage',
    sectionGroup: 'Shop by Lifestyle',
    title: 'Travel Lifestyle',
    label: 'The Travel Silhouettes — Editorial Visual',
    description: 'Editorial visual displayed on the Travel lifestyle card on the Homepage.',
    recommendedAspect: '3:4 Portrait (4:5 Mobile)',
    recommendedResolution: '1200 x 1600 px (min 800 x 1060)',
    url: 'https://res.cloudinary.com/kbeyfu3d/image/upload/v1794917845/zimor/lifestyle/brandgirl2.webp',
    publicId: 'zimor/lifestyle/brandgirl2',
    alt: 'TRAVEL — For places beyond. The Rabota & Delo Totes',
    cloudinaryFolder: 'zimor/homepage/lifestyle',
    mediaType: 'image',
  },

  // 2. Homepage → Crafted in India
  craft_poster: {
    id: 'craft_poster',
    scope: 'homepage',
    sectionGroup: 'Crafted in India',
    title: 'Manufacturing Video Poster',
    label: 'Craftsmanship Video Cover / Fallback Poster',
    description: 'Cover poster image shown before the Crafted in India showcase video plays.',
    recommendedAspect: '4:5 Portrait (1:1 / 16:9 Mobile)',
    recommendedResolution: '1200 x 1500 px (min 800 x 1000)',
    url: 'https://res.cloudinary.com/kbeyfu3d/image/upload/v1794917849/zimor/about/craftsmanship-atelier.webp',
    publicId: 'zimor/about/craftsmanship-atelier',
    alt: 'Artisanal leather craftsmanship and luxury handbag creation in India',
    cloudinaryFolder: 'zimor/homepage',
    mediaType: 'image',
  },
  craft_supporting: {
    id: 'craft_supporting',
    scope: 'homepage',
    sectionGroup: 'Crafted in India',
    title: 'Supporting Heritage Image',
    label: 'Crafted in India Editorial Inset Photograph',
    description: 'Editorial inset image displayed inside the Crafted in India narrative panel.',
    recommendedAspect: '3:2 Landscape',
    recommendedResolution: '1200 x 800 px (min 920 x 613)',
    url: 'https://res.cloudinary.com/kbeyfu3d/image/upload/v1794917847/zimor/about/artisan-heritage-landscape.webp',
    publicId: 'zimor/about/artisan-heritage-landscape',
    alt: 'Crafted in India artisan heritage and leatherwork atelier',
    cloudinaryFolder: 'zimor/homepage',
    mediaType: 'image',
  },

  // 3. Homepage → In the Spotlight
  spotlight_craftsmanship: {
    id: 'spotlight_craftsmanship',
    scope: 'homepage',
    sectionGroup: 'In the Spotlight',
    title: 'Rooted in Craftsmanship',
    label: 'Atelier & Hand-Stitching Frame',
    description: 'Spotlight tile highlighting artisanal hand-stitching and atelier craft.',
    recommendedAspect: '4:5 or 1:1 Square',
    recommendedResolution: '1000 x 1000 px (min 800 x 800)',
    url: 'https://res.cloudinary.com/kbeyfu3d/image/upload/v1794917849/zimor/about/craftsmanship-atelier.webp',
    publicId: 'zimor/about/craftsmanship-atelier',
    alt: 'Artisan hand-stitching luxury leather with needle and waxed thread',
    cloudinaryFolder: 'zimor/homepage',
    mediaType: 'image',
  },
  spotlight_everyday: {
    id: 'spotlight_everyday',
    scope: 'homepage',
    sectionGroup: 'In the Spotlight',
    title: 'Designed for Everyday',
    label: 'Handbag Macro & Texture Frame',
    description: 'Spotlight tile showcasing Rabota tote texture, zipper, and fine grain.',
    recommendedAspect: '3:4 Portrait (4:5 Mobile)',
    recommendedResolution: '800 x 1000 px (min 600 x 800)',
    url: 'https://res.cloudinary.com/kbeyfu3d/image/upload/v1794917833/zimor/products/rabota-4.webp',
    publicId: 'zimor/products/rabota-4',
    alt: 'Macro texture of Zimor Rabota luxury bag showing zipper and grain',
    cloudinaryFolder: 'zimor/homepage',
    mediaType: 'image',
  },
  spotlight_details: {
    id: 'spotlight_details',
    scope: 'homepage',
    sectionGroup: 'In the Spotlight',
    title: 'Details That Matter',
    label: 'Hardware & Silhouette Frame',
    description: 'Spotlight tile displaying refined brass hardware and cruelty-free leather.',
    recommendedAspect: '16:9 or 3:2 Landscape',
    recommendedResolution: '1200 x 800 px (min 900 x 600)',
    url: 'https://res.cloudinary.com/kbeyfu3d/image/upload/v1794917845/zimor/lifestyle/luxury-bag-tan.webp',
    publicId: 'zimor/lifestyle/luxury-bag-tan',
    alt: 'Luxury cruelty-free leather handbag detailing with refined brass hardware',
    cloudinaryFolder: 'zimor/homepage',
    mediaType: 'image',
  },
  spotlight_proudly_made: {
    id: 'spotlight_proudly_made',
    scope: 'homepage',
    sectionGroup: 'In the Spotlight',
    title: 'Proudly Made in India',
    label: 'Indian Atelier & Provenance Frame',
    description: 'Wide spotlight tile showcasing master artisans and leathercraft in India.',
    recommendedAspect: '16:9 or 21:9 Panoramic',
    recommendedResolution: '1400 x 800 px (min 1000 x 600)',
    url: 'https://res.cloudinary.com/kbeyfu3d/image/upload/v1794917847/zimor/about/artisan-heritage-landscape.webp',
    publicId: 'zimor/about/artisan-heritage-landscape',
    alt: 'Master artisan in Indian leathercraft atelier surrounded by leather rolls and hand tools',
    cloudinaryFolder: 'zimor/homepage',
    mediaType: 'image',
  },

  // 4. About Us Page → Sections
  brandOverview: {
    id: 'brandOverview',
    scope: 'about',
    sectionGroup: 'Brand Overview',
    title: 'Brand Overview Canvas',
    label: 'Panoramic Editorial Banner',
    description: 'Wide-canvas visual displayed at the top of the About Us page.',
    recommendedAspect: '21:9 or 24:9 Panoramic (16:9 Mobile)',
    recommendedResolution: '2400 x 900 px (min 1920 x 720)',
    url: 'https://res.cloudinary.com/kbeyfu3d/image/upload/v1794917844/zimor/lifestyle/corporate-workspace-horizontal.webp',
    publicId: 'zimor/lifestyle/corporate-workspace-horizontal',
    alt: 'ZIMOR Premium fashion and accessories collection overview',
    cloudinaryFolder: 'zimor/about',
    mediaType: 'image',
  },
  brandStory: {
    id: 'brandStory',
    scope: 'about',
    sectionGroup: 'Brand Story',
    title: 'Brand Story Portrait',
    label: 'Atelier & Craftsmanship Portrait',
    description: 'Editorial portrait displayed alongside the Brand Story narrative.',
    recommendedAspect: '3:4 Portrait (4:5 Mobile)',
    recommendedResolution: '1200 x 1500 px (min 800 x 1000)',
    url: 'https://res.cloudinary.com/kbeyfu3d/image/upload/v1794917849/zimor/about/craftsmanship-atelier.webp',
    publicId: 'zimor/about/craftsmanship-atelier',
    alt: 'Precision, care and attention to detail in craftsmanship',
    cloudinaryFolder: 'zimor/about',
    mediaType: 'image',
  },
  brandVision: {
    id: 'brandVision',
    scope: 'about',
    sectionGroup: 'Brand Vision',
    title: 'Brand Vision Spread',
    label: 'Inspiring Women Editorial Card',
    description: 'Background visual for the Brand Vision editorial card.',
    recommendedAspect: '4:3 Card (4:5 Mobile / 1:1 Tablet)',
    recommendedResolution: '1200 x 1200 px (min 800 x 800)',
    url: 'https://res.cloudinary.com/kbeyfu3d/image/upload/v1794917848/zimor/about/brand-vision-duo-colleagues.webp',
    publicId: 'zimor/about/brand-vision-duo-colleagues',
    alt: 'ZIMOR Brand Vision – Inspiring women through distinctive design and accessible premium fashion',
    cloudinaryFolder: 'zimor/about',
    mediaType: 'image',
  },
  brandMission: {
    id: 'brandMission',
    scope: 'about',
    sectionGroup: 'Brand Mission',
    title: 'Brand Mission Spread',
    label: 'Leathercraft Atelier Editorial Card',
    description: 'Background visual for the Brand Mission editorial card.',
    recommendedAspect: '4:3 Card (4:5 Mobile / 1:1 Tablet)',
    recommendedResolution: '1200 x 1200 px (min 800 x 800)',
    url: 'https://res.cloudinary.com/kbeyfu3d/image/upload/v1794917847/zimor/about/brand-mission-leather.webp',
    publicId: 'zimor/about/brand-mission-leather',
    alt: 'ZIMOR Brand Mission – Fashion-forward handbags and meticulous craftsmanship',
    cloudinaryFolder: 'zimor/about',
    mediaType: 'image',
  },
  brandValues: {
    id: 'brandValues',
    scope: 'about',
    sectionGroup: 'Brand Values',
    title: 'Brand Values Visual',
    label: 'Quiet Luxury Atelier Photography',
    description: 'Craftsmanship visual displayed alongside the Brand Values list.',
    recommendedAspect: '4:5 Portrait',
    recommendedResolution: '1200 x 1500 px (min 800 x 1000)',
    url: 'https://res.cloudinary.com/kbeyfu3d/image/upload/v1794917850/zimor/about/brand-values-craft.webp',
    publicId: 'zimor/about/brand-values-craft',
    alt: 'Artisanal leathercraft and precision stitching at the Zimor atelier',
    cloudinaryFolder: 'zimor/about',
    mediaType: 'image',
  },
};

const ALL_KEYS = Object.keys(INITIAL_VISUAL_MEDIA);

const SECTION_NUMBERS: Record<string, string> = {
  lifestyle_everyday: '01',
  lifestyle_work: '02',
  lifestyle_travel: '03',
  craft_poster: '04',
  craft_supporting: '05',
  spotlight_craftsmanship: '06',
  spotlight_everyday: '07',
  spotlight_details: '08',
  spotlight_proudly_made: '09',
  brandOverview: '10',
  brandStory: '11',
  brandVision: '12',
  brandMission: '13',
  brandValues: '14',
};

const SECTION_SHORT_NAMES: Record<string, string> = {
  lifestyle_everyday: 'Everyday',
  lifestyle_work: 'Work',
  lifestyle_travel: 'Travel',
  craft_poster: 'Craft Poster',
  craft_supporting: 'Heritage',
  spotlight_craftsmanship: 'Craftsmanship',
  spotlight_everyday: 'Everyday Texture',
  spotlight_details: 'Details',
  spotlight_proudly_made: 'Made in India',
  brandOverview: 'Overview',
  brandStory: 'Brand Story',
  brandVision: 'Brand Vision',
  brandMission: 'Brand Mission',
  brandValues: 'Brand Values',
};

const SECTION_RATIOS: Record<string, { desktop: string; mobile: string }> = {
  lifestyle_everyday: { desktop: '3:4', mobile: '4:5' },
  lifestyle_work: { desktop: '3:4', mobile: '4:5' },
  lifestyle_travel: { desktop: '3:4', mobile: '4:5' },
  craft_poster: { desktop: '4:5', mobile: '16:9' },
  craft_supporting: { desktop: '3:2', mobile: '3:2' },
  spotlight_craftsmanship: { desktop: '1:1', mobile: '4:5' },
  spotlight_everyday: { desktop: '3:4', mobile: '4:5' },
  spotlight_details: { desktop: '16:9', mobile: '3:2' },
  spotlight_proudly_made: { desktop: '16:9', mobile: '21:9' },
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

export default function VisualMediaManagerPage() {
  const { isDark } = useAdminTheme();

  const [mediaMapping, setMediaMapping] = useState<Record<string, VisualMediaItem>>(INITIAL_VISUAL_MEDIA);
  const [loading, setLoading] = useState<boolean>(true);
  const [uploadingSection, setUploadingSection] = useState<string | null>(null);
  const [resettingSection, setResettingSection] = useState<string | null>(null);

  const [stagedUploads, setStagedUploads] = useState<Record<string, StagedUpload>>({});
  const [altTexts, setAltTexts] = useState<Record<string, string>>({});
  const [viewportModes, setViewportModes] = useState<Record<string, 'desktop' | 'mobile'>>({
    lifestyle_everyday: 'desktop',
    lifestyle_work: 'desktop',
    lifestyle_travel: 'desktop',
    craft_poster: 'desktop',
    craft_supporting: 'desktop',
    spotlight_craftsmanship: 'desktop',
    spotlight_everyday: 'desktop',
    spotlight_details: 'desktop',
    spotlight_proudly_made: 'desktop',
    brandOverview: 'desktop',
    brandStory: 'desktop',
    brandVision: 'desktop',
    brandMission: 'desktop',
    brandValues: 'desktop',
  });
  const [expandedAdvanced, setExpandedAdvanced] = useState<Record<string, boolean>>({});
  const [scopeFilter, setScopeFilter] = useState<'all' | 'homepage' | 'about'>('all');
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
      const res = await apiFetch('/api/visual-media');
      const data = await res.json();
      if (data.media) {
        setMediaMapping((prev) => ({ ...prev, ...data.media }));
        const initialAlt: Record<string, string> = {};
        for (const key of ALL_KEYS) {
          initialAlt[key] = data.media[key]?.alt || INITIAL_VISUAL_MEDIA[key]?.alt || '';
        }
        setAltTexts(initialAlt);
      }
    } catch {
      setNotification({
        type: 'warning',
        text: 'Unable to load visual media mappings right now.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const tab = (params.get('tab') || params.get('scope') || '').toLowerCase();
      if (tab === 'about' || tab === 'homepage' || tab === 'all') {
        setScopeFilter(tab);
      }
    }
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

  const handleFileSelection = (key: string, file: File) => {
    setNotification(null);

    const secDef = mediaMapping[key] || INITIAL_VISUAL_MEDIA[key];
    const isVideoExpected = secDef?.mediaType === 'video';

    const isWebpImage =
      file.type === 'image/webp' && file.name.toLowerCase().endsWith('.webp');

    const isAllowedVideo =
      file.type.startsWith('video/') ||
      file.name.toLowerCase().endsWith('.mp4') ||
      file.name.toLowerCase().endsWith('.webm');

    const isAllowed = isVideoExpected ? isAllowedVideo : isWebpImage;

    if (!isAllowed) {
      const ext = file.name.split('.').pop()?.toUpperCase() || 'UNKNOWN';
      setNotification({
        type: 'error',
        text: isVideoExpected
          ? `"${file.name}" (${ext}) is not supported. Please select an MP4 or WebM video.`
          : `"${file.name}" (${ext}) is not supported. Please select a WebP (.webp) image.`,
      });
      if (fileInputRefs.current[key]) {
        fileInputRefs.current[key]!.value = '';
      }
      return;
    }

    const prev = stagedUploads[key];
    if (prev && prev.previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(prev.previewUrl);
    }

    const previewUrl = URL.createObjectURL(file);
    if (!isVideoExpected) {
      const img = new window.Image();
      img.onload = () => {
        setStagedUploads((curr) => ({
          ...curr,
          [key]: {
            file,
            previewUrl,
            dimensions: { width: img.naturalWidth, height: img.naturalHeight },
          },
        }));
      };
      img.src = previewUrl;
    }

    setStagedUploads((curr) => ({
      ...curr,
      [key]: { file, previewUrl },
    }));
  };

  const handleDiscardStaged = (key: string) => {
    const staged = stagedUploads[key];
    if (staged && staged.previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(staged.previewUrl);
    }
    setStagedUploads((curr) => {
      const updated = { ...curr };
      delete updated[key];
      return updated;
    });
    if (fileInputRefs.current[key]) {
      fileInputRefs.current[key]!.value = '';
    }
  };

  const handleUploadAndPublish = async (key: string) => {
    const staged = stagedUploads[key];
    const secDef = mediaMapping[key] || INITIAL_VISUAL_MEDIA[key];
    const altToSubmit = (altTexts[key] ?? secDef.alt ?? '').trim();
    const isAltChanged = altToSubmit !== (secDef.alt || '').trim();

    if (!staged && !isAltChanged) {
      setNotification({
        type: 'warning',
        text: `Select a WebP image or update the alt description for ${secDef.title} before publishing.`,
      });
      return;
    }

    setUploadingSection(key);
    setNotification(null);

    try {
      const folder =
        secDef.cloudinaryFolder || (secDef.scope === 'about' ? 'zimor/about' : 'zimor/homepage');
      const resourceType = secDef.mediaType === 'video' ? 'video' : 'image';

      let payload: Record<string, unknown> = { alt: altToSubmit };

      if (staged) {
        const uploaded = await uploadDirectToCloudinary(staged.file, {
          folder,
          resourceType,
          allowedFormats: resourceType === 'image' ? ['webp'] : undefined,
          alt: altToSubmit,
        });

        payload = {
          url: uploaded.secureUrl,
          publicId: uploaded.publicId,
          alt: altToSubmit,
          width: uploaded.width,
          height: uploaded.height,
          format: uploaded.format,
          size: uploaded.size,
        };
      }

      const res = await apiFetch(`/api/visual-media/${key}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update media record');
      }

      const updatedItem = data.item;
      setMediaMapping((curr) => ({
        ...curr,
        [key]: updatedItem,
      }));

      if (staged) {
        handleDiscardStaged(key);
      }

      setNotification({
        type: 'success',
        text: staged
          ? `Published new image for ${updatedItem.title}.`
          : `Saved alt description for ${updatedItem.title}.`,
      });
    } catch (err: any) {
      setNotification({
        type: 'error',
        text: err.message || 'Failed to upload and publish media.',
      });
    } finally {
      setUploadingSection(null);
    }
  };

  const handleResetSection = async (key: string) => {
    const sec = mediaMapping[key] || INITIAL_VISUAL_MEDIA[key];
    if (!confirm(`Reset "${sec.title}" back to the default image?`)) {
      return;
    }

    setResettingSection(key);
    setNotification(null);

    try {
      const res = await apiFetch('/api/visual-media/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: key }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to reset section');
      }

      const resetItem = data.item;
      setMediaMapping((curr) => ({
        ...curr,
        [key]: resetItem,
      }));
      setAltTexts((curr) => ({
        ...curr,
        [key]: resetItem.alt || '',
      }));

      handleDiscardStaged(key);

      setNotification({
        type: 'success',
        text: `Reset ${sec.title} to default image.`,
      });
    } catch (err: any) {
      setNotification({
        type: 'error',
        text: err.message || 'Failed to reset section to default.',
      });
    } finally {
      setResettingSection(null);
    }
  };

  const scrollToSection = (key: string) => {
    const el = document.getElementById(`section-card-${key}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const toggleViewportMode = (key: string, mode: 'desktop' | 'mobile') => {
    setViewportModes((curr) => ({ ...curr, [key]: mode }));
  };

  const toggleAdvancedDetails = (key: string) => {
    setExpandedAdvanced((curr) => ({ ...curr, [key]: !curr[key] }));
  };

  const activeKeys = ALL_KEYS.filter((key) => {
    const item = mediaMapping[key] || INITIAL_VISUAL_MEDIA[key];
    if (scopeFilter === 'homepage') return item.scope === 'homepage';
    if (scopeFilter === 'about') return item.scope === 'about';
    return true;
  });

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-20">
      {/* 1. Minimal Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight text-[#1C2434] dark:text-[#F5F5F4]">
          Visual Media Manager
        </h1>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href="/"
            target="_blank"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-[#E5DFD7] dark:border-[#322D28] bg-white dark:bg-[#191715] text-[#1C2434] dark:text-[#E8E1DA] hover:border-[#5146E5] hover:text-[#5146E5] transition-colors cursor-pointer"
          >
            <span>Live Homepage</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
          <Link
            href="/about"
            target="_blank"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-[#E5DFD7] dark:border-[#322D28] bg-white dark:bg-[#191715] text-[#1C2434] dark:text-[#E8E1DA] hover:border-[#5146E5] hover:text-[#5146E5] transition-colors cursor-pointer"
          >
            <span>Live About Us</span>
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

      {/* 2. Storefront Navigation (Scope Filters + Compact Quick Jump) */}
      <div className="space-y-3">
        <div className="inline-flex p-1 rounded-xl bg-[#F4F1EB] dark:bg-[#141210] border border-[#EAE5DC] dark:border-[#2B2723]">
          <button
            type="button"
            onClick={() => setScopeFilter('all')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
              scopeFilter === 'all'
                ? 'bg-white dark:bg-[#282420] text-[#1C2434] dark:text-[#F5F5F4] shadow-xs'
                : 'text-[#78716C] dark:text-[#A8A29E] hover:text-[#1C2434] dark:hover:text-[#F5F5F4]'
            }`}
          >
            All Sections (14)
          </button>
          <button
            type="button"
            onClick={() => setScopeFilter('homepage')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
              scopeFilter === 'homepage'
                ? 'bg-white dark:bg-[#282420] text-[#1C2434] dark:text-[#F5F5F4] shadow-xs'
                : 'text-[#78716C] dark:text-[#A8A29E] hover:text-[#1C2434] dark:hover:text-[#F5F5F4]'
            }`}
          >
            Homepage (09)
          </button>
          <button
            type="button"
            onClick={() => setScopeFilter('about')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
              scopeFilter === 'about'
                ? 'bg-white dark:bg-[#282420] text-[#1C2434] dark:text-[#F5F5F4] shadow-xs'
                : 'text-[#78716C] dark:text-[#A8A29E] hover:text-[#1C2434] dark:hover:text-[#F5F5F4]'
            }`}
          >
            About Us (05)
          </button>
        </div>

        <nav className="flex flex-wrap items-center gap-1.5">
          {activeKeys.map((key) => {
            const secNumber = SECTION_NUMBERS[key];
            const shortName = SECTION_SHORT_NAMES[key] || mediaMapping[key]?.title || key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => scrollToSection(key)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-[#EAE5DC] dark:border-[#2B2723] bg-white dark:bg-[#191715] text-[#5A534E] dark:text-[#B4B4B4] hover:border-[#5146E5]/50 hover:text-[#1C2434] dark:hover:text-[#F5F5F4] transition-colors cursor-pointer"
              >
                <span className="font-mono text-[11px] text-[#5146E5] dark:text-[#818CF8]">
                  {secNumber}
                </span>
                <span>{shortName}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Feedback Notification */}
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

      {/* 3. Individual Media Section Cards */}
      <div className="space-y-6">
        {activeKeys.map((key) => {
          const sec = mediaMapping[key] || INITIAL_VISUAL_MEDIA[key];
          const secNumber = SECTION_NUMBERS[key];
          const staged = stagedUploads[key];
          const isUploading = uploadingSection === key;
          const isResetting = resettingSection === key;
          const isDragging = draggingSection === key;
          const currentAlt = altTexts[key] ?? sec.alt ?? '';
          const isAltChanged = currentAlt.trim() !== (sec.alt || '').trim();
          const canPublish = Boolean(staged) || isAltChanged;
          const activeImageSrc = staged ? staged.previewUrl : sec.url;
          const mode = viewportModes[key] || 'desktop';
          const ratios = SECTION_RATIOS[key] || { desktop: '4:5', mobile: '4:5' };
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
              className={`rounded-2xl border p-5 sm:p-7 space-y-5 scroll-mt-20 transition-colors ${cardSurface}`}
            >
              {/* Section Name, Short Description & Desktop/Mobile Toggle */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-semibold text-[#5146E5] dark:text-[#818CF8]">
                      {secNumber}
                    </span>
                    <h2 className="text-base sm:text-lg font-semibold tracking-tight text-[#1C2434] dark:text-[#F5F5F4]">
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

                {/* Desktop / Mobile Preview Toggle */}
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

              {/* Prominent Image Preview */}
              <div className="rounded-xl bg-[#F8F6F2] dark:bg-[#12100E] p-4 sm:p-5 flex justify-center">
                <div
                  className={`relative overflow-hidden bg-[#141210] rounded-xl shadow-xs transition-all ${
                    key === 'brandOverview'
                      ? mode === 'mobile'
                        ? 'w-full max-w-[420px] aspect-[16/9]'
                        : 'w-full aspect-[21/9] lg:aspect-[24/9] min-h-[220px] sm:min-h-[280px]'
                      : key === 'craft_supporting' || key === 'spotlight_details'
                      ? mode === 'mobile'
                        ? 'w-full max-w-[360px] aspect-[3/2]'
                        : 'w-full max-w-xl aspect-[3/2]'
                      : key === 'spotlight_proudly_made'
                      ? mode === 'mobile'
                        ? 'w-full max-w-[420px] aspect-[21/9]'
                        : 'w-full max-w-2xl aspect-[16/9]'
                      : key === 'spotlight_craftsmanship'
                      ? mode === 'mobile'
                        ? 'w-full max-w-[320px] aspect-[4/5]'
                        : 'w-full max-w-[340px] aspect-square'
                      : key === 'brandVision' || key === 'brandMission'
                      ? mode === 'mobile'
                        ? 'w-full max-w-[360px] aspect-[4/5]'
                        : 'w-full max-w-xl aspect-[4/3] min-h-[280px]'
                      : mode === 'mobile'
                      ? 'w-full max-w-[320px] aspect-[4/5]'
                      : 'w-full max-w-[360px] aspect-[3/4]'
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
              </div>

              {/* Replace Image (WebP Only) & Alt Description */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
                <div className="md:col-span-7 space-y-1.5">
                  <label className="block text-xs font-medium text-[#5A534E] dark:text-[#D6D3D1]">
                    Replace Image
                  </label>

                  <input
                    ref={(el) => {
                      fileInputRefs.current[key] = el;
                    }}
                    type="file"
                    accept={sec.mediaType === 'video' ? 'video/mp4,video/webm' : 'image/webp,.webp'}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleFileSelection(key, file);
                    }}
                    className="hidden"
                  />

                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDraggingSection(key);
                    }}
                    onDragLeave={() => setDraggingSection(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDraggingSection(null);
                      const file = e.dataTransfer.files?.[0];
                      if (file) handleFileSelection(key, file);
                    }}
                    onClick={() => fileInputRefs.current[key]?.click()}
                    className={`border border-dashed rounded-xl px-4 py-5 text-center transition-all cursor-pointer ${
                      isDragging
                        ? 'border-[#5146E5] bg-[#5146E5]/10'
                        : staged
                        ? 'border-[#5146E5]/50 bg-[#5146E5]/[0.04]'
                        : isDark
                        ? 'border-[#332E29] hover:border-[#5146E5]/60 bg-[#141210]/60'
                        : 'border-[#DCD6CC] hover:border-[#5146E5]/60 bg-[#FAF9F6]'
                    }`}
                  >
                    <div className="flex flex-col items-center justify-center gap-1.5">
                      <div
                        className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                          staged
                            ? 'bg-[#5146E5] text-white'
                            : 'bg-[#EEF0FF] dark:bg-[#5146E5]/20 text-[#5146E5] dark:text-[#818CF8]'
                        }`}
                      >
                        {staged ? <FileCheck className="w-4 h-4" /> : <Upload className="w-4 h-4" />}
                      </div>

                      {staged ? (
                        <div>
                          <span className="font-medium text-xs text-[#5146E5] dark:text-[#818CF8] block truncate max-w-[260px]">
                            {staged.file.name}
                          </span>
                          <span className="text-[11px] block text-[#78716C] dark:text-[#A8A29E]">
                            Ready to publish
                          </span>
                        </div>
                      ) : (
                        <div>
                          <span className="font-medium text-xs block text-[#1C2434] dark:text-[#E8E1DA]">
                            Drop a WebP image here, or click to browse
                          </span>
                          <span className="text-[11px] block text-[#8C837A] dark:text-[#78716C]">
                            WebP only (.webp)
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="md:col-span-5 space-y-1.5">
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

              {/* Actions: Save & Publish + Reset to Default */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleUploadAndPublish(key)}
                    disabled={isUploading || !canPublish}
                    className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-all ${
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
                      className="px-3 py-2 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/20 transition-colors cursor-pointer"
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

              {/* 4. Collapsible Advanced Details (Hidden by Default) */}
              <div className="pt-1">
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
                  <dl className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3 rounded-xl bg-[#FAF8F4] dark:bg-[#141210] p-4 text-xs">
                    <div>
                      <dt className="text-[#8C837A] dark:text-[#78716C]">Location</dt>
                      <dd className="mt-0.5 text-[#1C2434] dark:text-[#E8E1DA]">
                        {sec.scope === 'homepage' ? 'Homepage' : 'About Us'} · {sec.sectionGroup}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#8C837A] dark:text-[#78716C]">Cloudinary Public ID</dt>
                      <dd className="mt-0.5 font-mono text-[11px] text-[#1C2434] dark:text-[#E8E1DA] break-all">
                        {sec.publicId || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#8C837A] dark:text-[#78716C]">Storage Path</dt>
                      <dd className="mt-0.5 font-mono text-[11px] text-[#1C2434] dark:text-[#E8E1DA]">
                        {sec.cloudinaryFolder}/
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
