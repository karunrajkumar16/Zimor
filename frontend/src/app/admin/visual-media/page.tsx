'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { RefreshCw, ExternalLink } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { uploadDirectToCloudinary } from '@/lib/cloudinaryDirectUpload';
import { validateMp4File } from '@/lib/mp4Validation';
import { VISUAL_MEDIA_UPLOAD_SPECS } from '@/lib/adminMediaSpecs';
import { prepareImageForUpload } from '@/lib/imageUploadOptimizer';
import { AdminUploadGuidelines } from '@/components/admin/AdminUploadGuidelines';
import { useAdminTheme } from '@/context/AdminThemeContext';
import { ShopByProfessionManager } from '@/components/admin/ShopByProfessionManager';
import { StorefrontItemDevicePreview } from '@/components/admin/StorefrontMediaPreview';
import {
  DesktopMobileToggle,
  VisualMediaActionBar,
  VisualMediaDropzone,
  VisualMediaNotification,
  type PreviewViewportMode,
} from '@/components/admin/VisualMediaShared';
import { VisualMediaItem } from '@/types';

// ============================================================================
// VERIFIED FACTORY DEFAULTS (MATCHING BACKEND MONGODB SITE CONTENT)
// ============================================================================

const INITIAL_VISUAL_MEDIA: Record<string, VisualMediaItem> = {
  // 1. Homepage → Crafted in India
  craft_poster: {
    id: 'craft_poster',
    scope: 'homepage',
    sectionGroup: 'Crafted in India',
    title: 'Manufacturing Video Poster',
    label: 'Craftsmanship Video Cover / Fallback Poster',
    description: 'Cover poster image shown before the Crafted in India showcase video plays.',
    recommendedAspect: '4:5 Portrait (1:1 / 16:9 Mobile)',
    recommendedResolution: '1200 x 1500 px (min 800 x 1000)',
    url: '/media/image/v1794917849/zimor/about/craftsmanship-atelier.webp',
    publicId: 'zimor/about/craftsmanship-atelier',
    alt: 'Artisanal leather craftsmanship and luxury handbag creation in India',
    cloudinaryFolder: 'zimor/homepage',
    mediaType: 'image',
  },
  craft_video: {
    id: 'craft_video',
    scope: 'homepage',
    sectionGroup: 'Crafted in India',
    title: 'Manufacturing Video Stream',
    label: 'Artisanal Craftsmanship Showcase Video (MP4)',
    description: 'Looping MP4 showcase video displayed in the Crafted in India section on the Homepage.',
    recommendedAspect: '4:5 or 16:9 Vertical/Square Video',
    recommendedResolution: '1080p MP4 (.mp4)',
    url: '/media/video/v1794917863/zimor/videos/cafune-craftsmanship.mp4',
    publicId: 'zimor/videos/cafune-craftsmanship',
    alt: 'Artisanal leather craftsmanship video in atelier',
    cloudinaryFolder: 'zimor/videos',
    mediaType: 'video',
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
    url: '/media/image/v1794917847/zimor/about/artisan-heritage-landscape.webp',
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
    url: '/media/image/v1794917849/zimor/about/craftsmanship-atelier.webp',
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
    url: '/media/image/v1794917833/zimor/products/rabota-4.webp',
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
    url: '/media/image/v1794917845/zimor/lifestyle/luxury-bag-tan.webp',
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
    url: '/media/image/v1794917847/zimor/about/artisan-heritage-landscape.webp',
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
    url: '/media/image/v1794917844/zimor/lifestyle/corporate-workspace-horizontal.webp',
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
    url: '/media/image/v1794917849/zimor/about/craftsmanship-atelier.webp',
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
    url: '/media/image/v1794917848/zimor/about/brand-vision-duo-colleagues.webp',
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
    url: '/media/image/v1794917847/zimor/about/brand-mission-leather.webp',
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
    url: '/media/image/v1794917850/zimor/about/brand-values-craft.webp',
    publicId: 'zimor/about/brand-values-craft',
    alt: 'Artisanal leathercraft and precision stitching at the Zimor atelier',
    cloudinaryFolder: 'zimor/about',
    mediaType: 'image',
  },
};

const ALL_KEYS = Object.keys(INITIAL_VISUAL_MEDIA);

const SECTION_NUMBERS: Record<string, string> = {
  craft_poster: '01',
  craft_video: '02',
  craft_supporting: '03',
  spotlight_craftsmanship: '04',
  spotlight_everyday: '05',
  spotlight_details: '06',
  spotlight_proudly_made: '07',
  brandOverview: '08',
  brandStory: '09',
  brandVision: '10',
  brandMission: '11',
  brandValues: '12',
};

const SECTION_SHORT_NAMES: Record<string, string> = {
  craft_poster: 'Craft Poster',
  craft_video: 'Craft Video',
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
  const [viewportModes, setViewportModes] = useState<Record<string, PreviewViewportMode>>({
    craft_poster: 'desktop',
    craft_video: 'desktop',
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
  const [homepageContent, setHomepageContent] = useState<Record<string, any> | null>(null);
  const [aboutContent, setAboutContent] = useState<Record<string, any> | null>(null);
  const [scopeFilter, setScopeFilter] = useState<'all' | 'homepage' | 'about' | 'profession'>('all');
  const [professionRefreshKey, setProfessionRefreshKey] = useState<number>(0);
  const [draggingSection, setDraggingSection] = useState<string | null>(null);

  const [notification, setNotification] = useState<{
    type: 'success' | 'error' | 'warning';
    text: string;
  } | null>(null);

  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const selectionSeqRef = useRef<Record<string, number>>({});

  const cardSurface = isDark
    ? 'bg-[#191715] border-[#2B2723]'
    : 'bg-white border-[#EAE5DC] shadow-xs';

  const fetchMedia = async () => {
    setLoading(true);
    try {
      const [mediaRes, homeRes, aboutRes] = await Promise.all([
        apiFetch('/api/visual-media?fresh=1', { cache: 'no-store' }),
        apiFetch('/api/content/homepage?fresh=1', { cache: 'no-store' }).catch(() => null),
        apiFetch('/api/content/about?fresh=1', { cache: 'no-store' }).catch(() => null),
      ]);
      const data = await mediaRes.json();
      if (data.media) {
        setMediaMapping((prev) => {
          const next = { ...prev };
          for (const key of ALL_KEYS) {
            if (data.media[key]) {
              next[key] = {
                ...prev[key],
                ...data.media[key],
                mediaType: INITIAL_VISUAL_MEDIA[key]?.mediaType || data.media[key]?.mediaType,
              };
            }
          }
          return next;
        });
        const initialAlt: Record<string, string> = {};
        for (const key of ALL_KEYS) {
          initialAlt[key] = data.media[key]?.alt || INITIAL_VISUAL_MEDIA[key]?.alt || '';
        }
        setAltTexts(initialAlt);
      }
      if (homeRes && homeRes.ok) {
        const homeJson = await homeRes.json().catch(() => null);
        if (homeJson?.content?.data) setHomepageContent(homeJson.content.data);
      }
      if (aboutRes && aboutRes.ok) {
        const aboutJson = await aboutRes.json().catch(() => null);
        if (aboutJson?.content?.data) setAboutContent(aboutJson.content.data);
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

  const stagedUploadsRef = useRef(stagedUploads);
  stagedUploadsRef.current = stagedUploads;

  useEffect(() => {
    return () => {
      Object.values(stagedUploadsRef.current).forEach((s) => {
        if (s.previewUrl.startsWith('blob:')) {
          URL.revokeObjectURL(s.previewUrl);
        }
      });
    };
  }, []);

  const handleFileSelection = async (key: string, file: File) => {
    setNotification(null);
    const seq = (selectionSeqRef.current[key] || 0) + 1;
    selectionSeqRef.current[key] = seq;

    const secDef = mediaMapping[key] || INITIAL_VISUAL_MEDIA[key];
    const isVideoExpected = secDef?.mediaType === 'video';
    const lowerName = file.name.toLowerCase();

    let finalFile = file;
    let detectedDims: { width: number; height: number } | undefined;

    if (isVideoExpected) {
      const mp4Result = await validateMp4File(file);
      if (selectionSeqRef.current[key] !== seq) return;

      if (!mp4Result.valid) {
        setNotification({
          type: 'error',
          text:
            mp4Result.error ||
            `"${file.name}" is not supported. Please select an MP4 (.mp4) video only.`,
        });
        if (fileInputRefs.current[key]) {
          fileInputRefs.current[key]!.value = '';
        }
        return;
      }
    } else {
      const isWebpImage =
        file.type === 'image/webp' && lowerName.endsWith('.webp');

      if (!isWebpImage) {
        const ext = file.name.split('.').pop()?.toUpperCase() || 'UNKNOWN';
        setNotification({
          type: 'error',
          text: `"${file.name}" (${ext}) is not supported. Please select a WebP (.webp) image.`,
        });
        if (fileInputRefs.current[key]) {
          fileInputRefs.current[key]!.value = '';
        }
        return;
      }

      const spec = VISUAL_MEDIA_UPLOAD_SPECS[key];
      if (spec) {
        try {
          const prepared = await prepareImageForUpload(file, spec, { strictWebpOnly: true });
          if (selectionSeqRef.current[key] !== seq) return;
          finalFile = prepared.file;
          if (prepared.width && prepared.height) {
            detectedDims = { width: prepared.width, height: prepared.height };
          }
        } catch (optErr: any) {
          if (selectionSeqRef.current[key] !== seq) return;
          setNotification({
            type: 'error',
            text: optErr?.message || 'Unable to process selected WebP image.',
          });
          if (fileInputRefs.current[key]) {
            fileInputRefs.current[key]!.value = '';
          }
          return;
        }
      }
    }

    const prev = stagedUploads[key];
    if (prev && prev.previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(prev.previewUrl);
    }

    const previewUrl = URL.createObjectURL(finalFile);
    if (!isVideoExpected && !detectedDims) {
      const img = new window.Image();
      img.onload = () => {
        if (selectionSeqRef.current[key] !== seq) return;
        setStagedUploads((curr) => {
          if (curr[key]?.previewUrl !== previewUrl) return curr;
          return {
            ...curr,
            [key]: {
              file: finalFile,
              previewUrl,
              dimensions: { width: img.naturalWidth, height: img.naturalHeight },
            },
          };
        });
      };
      img.src = previewUrl;
    }

    setStagedUploads((curr) => ({
      ...curr,
      [key]: { file: finalFile, previewUrl, dimensions: detectedDims },
    }));
  };

  const handleDiscardStaged = (key: string) => {
    selectionSeqRef.current[key] = (selectionSeqRef.current[key] || 0) + 1;
    setStagedUploads((curr) => {
      const staged = curr[key];
      if (staged && staged.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(staged.previewUrl);
      }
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
    const isVideoExpected = secDef?.mediaType === 'video';
    const altToSubmit = (altTexts[key] ?? secDef.alt ?? '').trim();
    const isAltChanged = altToSubmit !== (secDef.alt || '').trim();

    if (!staged && !isAltChanged) {
      setNotification({
        type: 'warning',
        text: isVideoExpected
          ? `Select an MP4 (.mp4) video or update the alt description for ${secDef.title} before publishing.`
          : `Select a WebP image or update the alt description for ${secDef.title} before publishing.`,
      });
      return;
    }

    setUploadingSection(key);
    setNotification(null);

    try {
      const folder =
        secDef.cloudinaryFolder || (secDef.scope === 'about' ? 'zimor/about' : 'zimor/homepage');
      const resourceType = isVideoExpected ? 'video' : 'image';

      let payload: Record<string, unknown> = { alt: altToSubmit };

      if (staged) {
        if (isVideoExpected) {
          const mp4Check = await validateMp4File(staged.file);
          if (!mp4Check.valid) {
            throw new Error(
              mp4Check.error || 'Only genuine MP4 (.mp4) videos are supported for this upload.'
            );
          }
        }

        const uploaded = await uploadDirectToCloudinary(staged.file, {
          folder,
          resourceType,
          allowedFormats: resourceType === 'video' ? ['mp4'] : ['webp'],
          alt: altToSubmit,
        });

        if (
          isVideoExpected &&
          (uploaded.resourceType !== 'video' || (uploaded.format || '').toLowerCase() !== 'mp4')
        ) {
          throw new Error('Cloudinary rejected the upload: only MP4 (.mp4) videos are allowed.');
        }

        payload = {
          url: uploaded.secureUrl,
          publicId: uploaded.publicId,
          originalFilename: staged.file.name,
          alt: altToSubmit,
          width: uploaded.width,
          height: uploaded.height,
          format: uploaded.format,
          mimeType: uploaded.mimeType,
          resourceType: uploaded.resourceType,
          size: uploaded.size,
        };
      }

      const res = await apiFetch(`/api/visual-media/${key}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data?.item?.url) {
        throw new Error(data.error || 'Failed to update media record');
      }

      const revalidatedHeader = res.headers.get('X-Storefront-Revalidated');
      const updatedItem = data.item;
      setMediaMapping((curr) => ({
        ...curr,
        [key]: updatedItem,
      }));
      if (key === 'craft_video') {
        setHomepageContent((curr) => ({
          ...(curr || {}),
          craftedInIndia: {
            ...(curr?.craftedInIndia || {}),
            videoUrl: updatedItem.url,
          },
        }));
      }

      if (staged) {
        handleDiscardStaged(key);
      }

      if (revalidatedHeader === 'false') {
        setNotification({
          type: 'warning',
          text: `${updatedItem.title} saved to storage and database, but homepage cache invalidation failed. Refresh in a moment to confirm.`,
        });
      } else {
        setNotification({
          type: 'success',
          text: staged
            ? `Published new ${isVideoExpected ? 'video' : 'image'} for ${updatedItem.title}.`
            : `Saved alt description for ${updatedItem.title}.`,
        });
      }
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
    const assetNoun = sec?.mediaType === 'video' ? 'video' : 'image';
    if (!confirm(`Reset "${sec.title}" back to the default ${assetNoun}?`)) {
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
      if (!res.ok || !data?.item?.url) {
        throw new Error(data.error || 'Failed to reset section');
      }

      const revalidatedHeader = res.headers.get('X-Storefront-Revalidated');
      const resetItem = data.item;
      setMediaMapping((curr) => ({
        ...curr,
        [key]: resetItem,
      }));
      if (key === 'craft_video') {
        setHomepageContent((curr) => ({
          ...(curr || {}),
          craftedInIndia: {
            ...(curr?.craftedInIndia || {}),
            videoUrl: resetItem.url,
          },
        }));
      }
      setAltTexts((curr) => ({
        ...curr,
        [key]: resetItem.alt || '',
      }));

      handleDiscardStaged(key);

      setNotification(
        revalidatedHeader === 'false'
          ? {
              type: 'warning',
              text: `Reset ${sec.title} in database, but homepage cache invalidation failed.`,
            }
          : {
              type: 'success',
              text: `Reset ${sec.title} to default ${assetNoun}.`,
            }
      );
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

  const toggleViewportMode = (key: string, mode: PreviewViewportMode) => {
    setViewportModes((curr) => ({ ...curr, [key]: mode }));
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
            onClick={() => {
              if (scopeFilter === 'profession') {
                setProfessionRefreshKey((k) => k + 1);
              } else {
                fetchMedia();
              }
            }}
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
        <div className="inline-flex flex-wrap p-1 rounded-xl bg-[#F4F1EB] dark:bg-[#141210] border border-[#EAE5DC] dark:border-[#2B2723]">
          <button
            type="button"
            onClick={() => setScopeFilter('all')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${scopeFilter === 'all'
              ? 'bg-white dark:bg-[#282420] text-[#1C2434] dark:text-[#F5F5F4] shadow-xs'
              : 'text-[#78716C] dark:text-[#A8A29E] hover:text-[#1C2434] dark:hover:text-[#F5F5F4]'
              }`}
          >
            All Sections (12)
          </button>
          <button
            type="button"
            onClick={() => setScopeFilter('homepage')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${scopeFilter === 'homepage'
              ? 'bg-white dark:bg-[#282420] text-[#1C2434] dark:text-[#F5F5F4] shadow-xs'
              : 'text-[#78716C] dark:text-[#A8A29E] hover:text-[#1C2434] dark:hover:text-[#F5F5F4]'
              }`}
          >
            Homepage (07)
          </button>
          <button
            type="button"
            onClick={() => setScopeFilter('about')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${scopeFilter === 'about'
              ? 'bg-white dark:bg-[#282420] text-[#1C2434] dark:text-[#F5F5F4] shadow-xs'
              : 'text-[#78716C] dark:text-[#A8A29E] hover:text-[#1C2434] dark:hover:text-[#F5F5F4]'
              }`}
          >
            About Us (05)
          </button>
          <button
            type="button"
            onClick={() => setScopeFilter('profession')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${scopeFilter === 'profession'
              ? 'bg-white dark:bg-[#282420] text-[#1C2434] dark:text-[#F5F5F4] shadow-xs'
              : 'text-[#78716C] dark:text-[#A8A29E] hover:text-[#1C2434] dark:hover:text-[#F5F5F4]'
              }`}
          >
            Shop by Profession (03)
          </button>
        </div>

        {scopeFilter !== 'profession' && (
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
        )}
      </div>

      {scopeFilter === 'profession' ? (
        <ShopByProfessionManager key={professionRefreshKey} />
      ) : (
        <>

          {/* Feedback Notification */}
          <VisualMediaNotification
            notification={notification}
            onDismiss={() => setNotification(null)}
          />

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
              const mode = viewportModes[key] || 'desktop';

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

                    {/* Desktop / Tablet / Mobile Preview Toggle */}
                    <DesktopMobileToggle
                      mode={mode}
                      onChange={(nextMode) => toggleViewportMode(key, nextMode)}
                    />
                  </div>

                  {/* Standardized Live Storefront Viewport Preview */}
                  <StorefrontItemDevicePreview
                    itemKey={key}
                    mode={mode}
                    isDark={isDark}
                    hasUnsavedChanges={canPublish}
                    mediaMapping={mediaMapping}
                    stagedMap={stagedUploads}
                    altMap={altTexts}
                    homepageContent={homepageContent}
                    aboutContent={aboutContent}
                  />

                  {/* Replace Asset & Alt Description */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
                    <div className="md:col-span-7 space-y-1.5">
                      <label className="block text-xs font-medium text-[#5A534E] dark:text-[#D6D3D1]">
                        {sec.mediaType === 'video' ? 'Replace Video' : 'Replace Image'}
                      </label>

                      <VisualMediaDropzone
                        inputRef={(el) => {
                          fileInputRefs.current[key] = el;
                        }}
                        accept={sec.mediaType === 'video' ? '.mp4,video/mp4' : 'image/webp,.webp'}
                        emptyTitle={
                          sec.mediaType === 'video'
                            ? 'Drop an MP4 video here, or click to browse'
                            : 'Drop a WebP image here, or click to browse'
                        }
                        emptySubtitle={sec.mediaType === 'video' ? 'MP4 only (.mp4)' : 'WebP only (.webp)'}
                        stagedFileName={staged?.file.name}
                        isDragging={isDragging}
                        isDark={isDark}
                        onDragStateChange={(dragging) => setDraggingSection(dragging ? key : null)}
                        onSelectFile={(file) => handleFileSelection(key, file)}
                      />

                      {VISUAL_MEDIA_UPLOAD_SPECS[key] && (
                        <AdminUploadGuidelines
                          spec={VISUAL_MEDIA_UPLOAD_SPECS[key]}
                          compact
                        />
                      )}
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
                        placeholder={
                          sec.mediaType === 'video'
                            ? 'Describe this video for accessibility and search'
                            : 'Describe this image for accessibility and search'
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl border text-xs leading-relaxed resize-none focus:outline-none focus:border-[#5146E5] focus:ring-1 focus:ring-[#5146E5]/20 transition-all bg-[#FAF9F6] dark:bg-[#141210] border-[#E2DDD5] dark:border-[#322E2A] text-[#1C2434] dark:text-[#F5F5F4] placeholder-[#A8A29E]"
                      />
                    </div>
                  </div>

                  {/* Actions: Save & Publish + Reset to Default */}
                  <VisualMediaActionBar
                    canPublish={canPublish}
                    isUploading={isUploading}
                    isResetting={isResetting}
                    showDiscard={Boolean(staged)}
                    onPublish={() => handleUploadAndPublish(key)}
                    onDiscard={() => handleDiscardStaged(key)}
                    onReset={() => handleResetSection(key)}
                  />
                </section>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
