'use client';

import React, { useMemo } from 'react';
import { AboutZimor, STATIC_SPOTLIGHT_CONFIG, type SpotlightSectionData } from '@/components/home/AboutZimor';
import {
  LifestyleDiscovery,
  STATIC_CRAFTED_CONFIG,
  type CraftedSectionData,
} from '@/components/home/LifestyleDiscovery';
import { AboutClient, type AboutContentData } from '@/components/about/AboutClient';
import { toPublicMediaUrl } from '@/lib/cloudinaryUrl';
import {
  DeviceViewportPreviewFrame,
  type PreviewViewportMode,
} from '@/components/admin/VisualMediaShared';
import type {
  AboutMediaMapping,
  VisualMediaItem,
} from '@/types';

const SPOTLIGHT_KEY_TO_FRAME_ID: Record<string, string> = {
  spotlight_craftsmanship: 'frame-craftsmanship',
  spotlight_everyday: 'frame-details',
  spotlight_details: 'frame-quality',
  spotlight_proudly_made: 'frame-made-in-india',
};

export interface StagedPreviewEntry {
  previewUrl: string;
}

export function StorefrontItemDevicePreview({
  itemKey,
  mode,
  isDark,
  hasUnsavedChanges,
  mediaMapping,
  stagedMap,
  altMap,
  homepageContent,
  aboutContent,
}: {
  itemKey: string;
  mode: PreviewViewportMode;
  isDark: boolean;
  hasUnsavedChanges: boolean;
  mediaMapping: Record<string, VisualMediaItem>;
  stagedMap: Record<string, StagedPreviewEntry>;
  altMap: Record<string, string>;
  homepageContent?: Record<string, any> | null;
  aboutContent?: AboutContentData | null;
}) {
  const resolveSrc = (k: string): string => {
    if (stagedMap[k]?.previewUrl) return stagedMap[k].previewUrl;
    const raw = mediaMapping[k]?.url || '';
    return raw ? toPublicMediaUrl(raw, { fallback: raw }) : '';
  };

  const resolveAlt = (k: string): string =>
    altMap[k] ?? mediaMapping[k]?.alt ?? '';

  const craftedPreview: CraftedSectionData = useMemo(() => {
    const baseCrafted = homepageContent?.craftedInIndia || STATIC_CRAFTED_CONFIG;
    return {
      ...STATIC_CRAFTED_CONFIG,
      ...baseCrafted,
      isPublished: true,
      videoUrl: resolveSrc('craft_video') || baseCrafted.videoUrl || '',
      posterUrl: resolveSrc('craft_poster') || baseCrafted.posterUrl || '',
      supportingImage: resolveSrc('craft_supporting') || baseCrafted.supportingImage || '',
      supportingAlt: resolveAlt('craft_supporting') || baseCrafted.supportingAlt,
    };
  }, [mediaMapping, stagedMap, altMap, homepageContent]);

  const spotlightPreview: SpotlightSectionData = useMemo(() => {
    const baseSpot = homepageContent?.spotlight || STATIC_SPOTLIGHT_CONFIG;
    const framesSource =
      Array.isArray(baseSpot.frames) && baseSpot.frames.length > 0
        ? baseSpot.frames
        : STATIC_SPOTLIGHT_CONFIG.frames;

    const mappedFrames = framesSource.map((frame: any, idx: number) => {
      const matchedKey = Object.entries(SPOTLIGHT_KEY_TO_FRAME_ID).find(
        ([, frameId]) => frameId === frame.id
      )?.[0];
      return {
        ...frame,
        image: matchedKey ? resolveSrc(matchedKey) || frame.image || '' : frame.image || '',
        alt: matchedKey ? resolveAlt(matchedKey) || frame.alt : frame.alt,
        order: frame.order ?? idx + 1,
      };
    });

    return {
      ...STATIC_SPOTLIGHT_CONFIG,
      ...baseSpot,
      isPublished: true,
      frames: mappedFrames,
    };
  }, [mediaMapping, stagedMap, altMap, homepageContent]);

  const aboutPreviewMedia: Partial<AboutMediaMapping> = useMemo(() => {
    const keys = ['brandOverview', 'brandStory', 'brandVision', 'brandMission', 'brandValues'] as const;
    const result: Partial<AboutMediaMapping> = {};
    for (const k of keys) {
      result[k] = {
        id: k,
        title: mediaMapping[k]?.title || k,
        subtitle: '',
        description: mediaMapping[k]?.description || '',
        recommendedAspect: mediaMapping[k]?.recommendedAspect || '',
        recommendedResolution: mediaMapping[k]?.recommendedResolution || '',
        url: resolveSrc(k),
        alt: resolveAlt(k),
      };
    }
    return result;
  }, [mediaMapping, stagedMap, altMap]);

  let variantBadgeText: string | undefined;
  let content: React.ReactNode = null;
  let frameHeight: number | undefined;
  let previewPath = 'zimorworld.com';

  if (itemKey === 'craft_poster' || itemKey === 'craft_video' || itemKey === 'craft_supporting') {
    variantBadgeText =
      mode === 'mobile' || mode === 'tablet'
        ? 'Inheriting Desktop image variant (stacked layout)'
        : '50/50 split showcase';
    frameHeight = mode === 'mobile' ? 540 : mode === 'tablet' ? 560 : 560;
    content = (
      <LifestyleDiscovery
        previewCrafted={craftedPreview}
        forcedViewport={mode}
        craftedOnlyPreview
        showCraftedVideoInPreview={itemKey === 'craft_video'}
      />
    );
  } else if (itemKey in SPOTLIGHT_KEY_TO_FRAME_ID) {
    variantBadgeText =
      mode === 'mobile'
        ? 'Storefront hides collage images below 768px (view Tablet or Desktop)'
        : 'Selected collage frame highlighted';
    frameHeight = mode === 'mobile' ? 430 : mode === 'tablet' ? 560 : 580;
    content = (
      <AboutZimor
        previewSpotlight={spotlightPreview}
        forcedViewport={mode}
        previewHighlightFrameId={SPOTLIGHT_KEY_TO_FRAME_ID[itemKey]}
      />
    );
  } else {
    previewPath = 'zimorworld.com/about';
    const aboutSectionKey = itemKey as
      | 'brandOverview'
      | 'brandStory'
      | 'brandVision'
      | 'brandMission'
      | 'brandValues';
    variantBadgeText =
      aboutSectionKey === 'brandValues' && mode === 'mobile'
        ? 'Storefront hides Brand Values photo below 768px (view Tablet or Desktop)'
        : mode === 'mobile' || mode === 'tablet'
          ? 'Inheriting Desktop image variant (responsive layout)'
          : 'Desktop editorial layout';
    frameHeight = mode === 'mobile' ? 500 : mode === 'tablet' ? 520 : 540;
    content = (
      <AboutClient
        initialContent={aboutContent}
        previewAboutMedia={aboutPreviewMedia}
        forcedViewport={mode}
        sectionOnly={aboutSectionKey}
      />
    );
  }

  return (
    <DeviceViewportPreviewFrame
      mode={mode}
      isDark={isDark}
      hasUnsavedChanges={hasUnsavedChanges}
      variantBadgeText={variantBadgeText}
      previewPath={previewPath}
      frameHeight={frameHeight}
    >
      {content}
    </DeviceViewportPreviewFrame>
  );
}
