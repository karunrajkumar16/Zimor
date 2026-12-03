export interface AdminUploadSpec {
  id: string;
  label: string;
  mediaKind: 'image' | 'video';
  recommendedDimensions: string;
  aspectRatio: string;
  supportedFormats: string;
  maxFileSizeLabel: string;
  maxFileSizeBytes: number;
  hardMaxFileSizeBytes: number;
  maxWidthPx?: number;
  maxHeightPx?: number;
  targetMimeType?: 'image/webp' | 'image/jpeg';
  responsiveNote: string;
}

const KB = 1024;
const MB = 1024 * 1024;

export const VISUAL_MEDIA_UPLOAD_SPECS: Record<string, AdminUploadSpec> = {
  craft_poster: {
    id: 'craft_poster',
    label: 'Manufacturing Video Poster',
    mediaKind: 'image',
    recommendedDimensions: '1200 × 1500 px (min 800 × 1000 px)',
    aspectRatio: '4:5 Portrait',
    supportedFormats: 'WebP only (.webp)',
    maxFileSizeLabel: '500 KB',
    maxFileSizeBytes: 500 * KB,
    hardMaxFileSizeBytes: 12 * MB,
    maxWidthPx: 1400,
    maxHeightPx: 1750,
    targetMimeType: 'image/webp',
    responsiveNote: 'Shared fallback poster across Desktop (50/50 split) & Mobile (300px tall); keep focal subject centered.',
  },
  craft_video: {
    id: 'craft_video',
    label: 'Manufacturing Video Stream',
    mediaKind: 'video',
    recommendedDimensions: '1080 × 1350 px or 1920 × 1080 px',
    aspectRatio: '4:5 or 16:9',
    supportedFormats: 'MP4 only (.mp4)',
    maxFileSizeLabel: '15 MB (≤ 8 MB ideal)',
    maxFileSizeBytes: 15 * MB,
    hardMaxFileSizeBytes: 50 * MB,
    responsiveNote: 'Muted looping showcase stream on Homepage (lazy-loaded near viewport).',
  },
  craft_supporting: {
    id: 'craft_supporting',
    label: 'Supporting Heritage Image',
    mediaKind: 'image',
    recommendedDimensions: '1200 × 800 px (min 920 × 613 px)',
    aspectRatio: '3:2 Landscape',
    supportedFormats: 'WebP only (.webp)',
    maxFileSizeLabel: '400 KB',
    maxFileSizeBytes: 400 * KB,
    hardMaxFileSizeBytes: 12 * MB,
    maxWidthPx: 1400,
    maxHeightPx: 934,
    targetMimeType: 'image/webp',
    responsiveNote: 'Locked 3:2 inset frame across Desktop, Tablet, and Mobile.',
  },
  spotlight_craftsmanship: {
    id: 'spotlight_craftsmanship',
    label: 'Spotlight Tile 01 — Rooted in Craftsmanship',
    mediaKind: 'image',
    recommendedDimensions: '1000 × 1000 px (min 800 × 800 px)',
    aspectRatio: '1:1 Square',
    supportedFormats: 'WebP only (.webp)',
    maxFileSizeLabel: '400 KB',
    maxFileSizeBytes: 400 * KB,
    hardMaxFileSizeBytes: 12 * MB,
    maxWidthPx: 1200,
    maxHeightPx: 1200,
    targetMimeType: 'image/webp',
    responsiveNote: 'Shown on Tablet & Desktop (>=768px) with vertical parallax; hidden on mobile.',
  },
  spotlight_everyday: {
    id: 'spotlight_everyday',
    label: 'Spotlight Tile 02 — Designed for Everyday',
    mediaKind: 'image',
    recommendedDimensions: '900 × 1125 px (min 720 × 900 px)',
    aspectRatio: '4:5 Portrait',
    supportedFormats: 'WebP only (.webp)',
    maxFileSizeLabel: '400 KB',
    maxFileSizeBytes: 400 * KB,
    hardMaxFileSizeBytes: 12 * MB,
    maxWidthPx: 1200,
    maxHeightPx: 1500,
    targetMimeType: 'image/webp',
    responsiveNote: 'Shown on Tablet & Desktop (>=768px); top-aligned framing so place subject in upper half.',
  },
  spotlight_details: {
    id: 'spotlight_details',
    label: 'Spotlight Tile 03 — Details That Matter',
    mediaKind: 'image',
    recommendedDimensions: '1200 × 900 px (min 900 × 675 px)',
    aspectRatio: '4:3 Landscape',
    supportedFormats: 'WebP only (.webp)',
    maxFileSizeLabel: '450 KB',
    maxFileSizeBytes: 450 * KB,
    hardMaxFileSizeBytes: 12 * MB,
    maxWidthPx: 1400,
    maxHeightPx: 1050,
    targetMimeType: 'image/webp',
    responsiveNote: 'Shown on Tablet & Desktop (>=768px) with vertical parallax; hidden on mobile.',
  },
  spotlight_proudly_made: {
    id: 'spotlight_proudly_made',
    label: 'Spotlight Tile 04 — Proudly Made in India',
    mediaKind: 'image',
    recommendedDimensions: '1400 × 800 px (min 1000 × 570 px)',
    aspectRatio: '16:9 / 7:4 Wide Landscape',
    supportedFormats: 'WebP only (.webp)',
    maxFileSizeLabel: '550 KB',
    maxFileSizeBytes: 550 * KB,
    hardMaxFileSizeBytes: 12 * MB,
    maxWidthPx: 1600,
    maxHeightPx: 1000,
    targetMimeType: 'image/webp',
    responsiveNote: 'Wide 7/12 masonry span on Tablet & Desktop (>=768px); hidden on mobile.',
  },
  brandOverview: {
    id: 'brandOverview',
    label: 'About Us — Brand Overview Canvas',
    mediaKind: 'image',
    recommendedDimensions: '2400 × 900 px (min 1920 × 720 px)',
    aspectRatio: '24:9 Panoramic Desktop / 16:9 Mobile',
    supportedFormats: 'WebP only (.webp)',
    maxFileSizeLabel: '700 KB',
    maxFileSizeBytes: 700 * KB,
    hardMaxFileSizeBytes: 15 * MB,
    maxWidthPx: 2400,
    maxHeightPx: 1200,
    targetMimeType: 'image/webp',
    responsiveNote: 'Keep main subject inside the center 60% so 16:9 mobile cropping preserves focal subject.',
  },
  brandStory: {
    id: 'brandStory',
    label: 'About Us — Brand Story Portrait',
    mediaKind: 'image',
    recommendedDimensions: '1200 × 1600 px (min 800 × 1067 px)',
    aspectRatio: '3:4 Portrait (4:5 Mobile)',
    supportedFormats: 'WebP only (.webp)',
    maxFileSizeLabel: '500 KB',
    maxFileSizeBytes: 500 * KB,
    hardMaxFileSizeBytes: 12 * MB,
    maxWidthPx: 1400,
    maxHeightPx: 1867,
    targetMimeType: 'image/webp',
    responsiveNote: 'Single portrait image scales cleanly between 3:4 desktop and 4:5 mobile.',
  },
  brandVision: {
    id: 'brandVision',
    label: 'About Us — Brand Vision Spread',
    mediaKind: 'image',
    recommendedDimensions: '1200 × 1200 px (min 800 × 800 px)',
    aspectRatio: '1:1 Square-Safe (4:3 Desktop / 4:5 Mobile)',
    supportedFormats: 'WebP only (.webp)',
    maxFileSizeLabel: '500 KB',
    maxFileSizeBytes: 500 * KB,
    hardMaxFileSizeBytes: 12 * MB,
    maxWidthPx: 1400,
    maxHeightPx: 1400,
    targetMimeType: 'image/webp',
    responsiveNote: 'Square 1:1 composition prevents clipping across 4:3 desktop and 4:5 mobile cards.',
  },
  brandMission: {
    id: 'brandMission',
    label: 'About Us — Brand Mission Spread',
    mediaKind: 'image',
    recommendedDimensions: '1200 × 1200 px (min 800 × 800 px)',
    aspectRatio: '1:1 Square-Safe (4:3 Desktop / 4:5 Mobile)',
    supportedFormats: 'WebP only (.webp)',
    maxFileSizeLabel: '500 KB',
    maxFileSizeBytes: 500 * KB,
    hardMaxFileSizeBytes: 12 * MB,
    maxWidthPx: 1400,
    maxHeightPx: 1400,
    targetMimeType: 'image/webp',
    responsiveNote: 'Square 1:1 composition prevents clipping across 4:3 desktop and 4:5 mobile cards.',
  },
  brandValues: {
    id: 'brandValues',
    label: 'About Us — Brand Values Visual',
    mediaKind: 'image',
    recommendedDimensions: '1200 × 1500 px (min 800 × 1000 px)',
    aspectRatio: '4:5 Portrait',
    supportedFormats: 'WebP only (.webp)',
    maxFileSizeLabel: '500 KB',
    maxFileSizeBytes: 500 * KB,
    hardMaxFileSizeBytes: 12 * MB,
    maxWidthPx: 1400,
    maxHeightPx: 1750,
    targetMimeType: 'image/webp',
    responsiveNote: 'Displayed on Tablet & Desktop (>=768px); hidden on mobile.',
  },
};

export const PROFESSION_UPLOAD_SPECS: Record<'desktop' | 'mobile', AdminUploadSpec> = {
  desktop: {
    id: 'profession_desktop',
    label: 'Profession Card — Desktop Image',
    mediaKind: 'image',
    recommendedDimensions: '1200 × 1800 px (min 800 × 1200 px)',
    aspectRatio: '2:3 Tall Portrait',
    supportedFormats: 'WebP, PNG, JPG (WebP recommended)',
    maxFileSizeLabel: '600 KB',
    maxFileSizeBytes: 600 * KB,
    hardMaxFileSizeBytes: 15 * MB,
    maxWidthPx: 1400,
    maxHeightPx: 2100,
    targetMimeType: 'image/webp',
    responsiveNote: 'Used on Tablet & Desktop 3-column grid (520–600px card + parallax); leave 15% top/bottom headroom.',
  },
  mobile: {
    id: 'profession_mobile',
    label: 'Profession Card — Mobile Image',
    mediaKind: 'image',
    recommendedDimensions: '900 × 1125 px (min 640 × 800 px)',
    aspectRatio: '4:5 Portrait',
    supportedFormats: 'WebP, PNG, JPG (WebP recommended)',
    maxFileSizeLabel: '400 KB',
    maxFileSizeBytes: 400 * KB,
    hardMaxFileSizeBytes: 15 * MB,
    maxWidthPx: 1080,
    maxHeightPx: 1350,
    targetMimeType: 'image/webp',
    responsiveNote: 'Optional mobile-only crop for the 74vw × 360px mobile carousel (inherits Desktop if unset).',
  },
};

export const BANNER_UPLOAD_SPECS: Record<'desktop' | 'mobile', AdminUploadSpec> = {
  desktop: {
    id: 'banner_desktop',
    label: 'Hero Banner — Desktop Background',
    mediaKind: 'image',
    recommendedDimensions: '1920 × 1080 px (min 1440 × 810 px)',
    aspectRatio: '16:9 Landscape',
    supportedFormats: 'WebP, PNG, JPG (WebP recommended)',
    maxFileSizeLabel: '800 KB',
    maxFileSizeBytes: 800 * KB,
    hardMaxFileSizeBytes: 15 * MB,
    maxWidthPx: 1920,
    maxHeightPx: 1200,
    targetMimeType: 'image/webp',
    responsiveNote: 'Full-bleed 100vw Hero on Laptop/Desktop; subtle 3.5% scale animation applies.',
  },
  mobile: {
    id: 'banner_mobile',
    label: 'Hero Banner — Mobile Background',
    mediaKind: 'image',
    recommendedDimensions: '900 × 1350 px (min 720 × 1080 px)',
    aspectRatio: '2:3 Portrait',
    supportedFormats: 'WebP, PNG, JPG (WebP recommended)',
    maxFileSizeLabel: '500 KB',
    maxFileSizeBytes: 500 * KB,
    hardMaxFileSizeBytes: 15 * MB,
    maxWidthPx: 1080,
    maxHeightPx: 1620,
    targetMimeType: 'image/webp',
    responsiveNote: 'Optional mobile portrait asset for Hero (inherits Desktop landscape image with center-crop if blank).',
  },
};

export const PRODUCT_UPLOAD_SPEC: AdminUploadSpec = {
  id: 'product_gallery',
  label: 'Product Studio Image',
  mediaKind: 'image',
  recommendedDimensions: '1200 × 1500 px (min 900 × 1125 px)',
  aspectRatio: '4:5 Portrait (3:4 PDP compatible)',
  supportedFormats: 'WebP, PNG, JPG (WebP recommended)',
  maxFileSizeLabel: '500 KB per image',
  maxFileSizeBytes: 500 * KB,
  hardMaxFileSizeBytes: 15 * MB,
  maxWidthPx: 1600,
  maxHeightPx: 2000,
  targetMimeType: 'image/webp',
  responsiveNote: 'Clean studio background; rendered with object-contain across Shop cards (4:5) & Product Detail (3:4 desktop / 4:5 mobile).',
};

export const HOME_CONTENT_UPLOAD_SPECS = {
  heroDesktop: BANNER_UPLOAD_SPECS.desktop,
  heroMobile: BANNER_UPLOAD_SPECS.mobile,
  lifestyleCard: PROFESSION_UPLOAD_SPECS.desktop,
  craftVideo: VISUAL_MEDIA_UPLOAD_SPECS.craft_video,
  craftPoster: VISUAL_MEDIA_UPLOAD_SPECS.craft_poster,
  craftSupporting: VISUAL_MEDIA_UPLOAD_SPECS.craft_supporting,
  reelVideo: {
    id: 'reel_video',
    label: 'Shoppable Reel Video',
    mediaKind: 'video' as const,
    recommendedDimensions: '1080 × 1920 px (min 720 × 1280 px)',
    aspectRatio: '9:16 Vertical',
    supportedFormats: 'MP4 or WebM (.mp4 recommended)',
    maxFileSizeLabel: '15 MB (≤ 8 MB ideal)',
    maxFileSizeBytes: 15 * MB,
    hardMaxFileSizeBytes: 50 * MB,
    responsiveNote: 'Auto-plays muted inside 205–260px vertical reel cards when scrolled into view.',
  },
  reelPoster: {
    id: 'reel_poster',
    label: 'Shoppable Reel Poster Thumbnail',
    mediaKind: 'image' as const,
    recommendedDimensions: '720 × 1280 px (min 540 × 960 px)',
    aspectRatio: '9:16 Vertical',
    supportedFormats: 'WebP, PNG, JPG (WebP recommended)',
    maxFileSizeLabel: '350 KB',
    maxFileSizeBytes: 350 * KB,
    hardMaxFileSizeBytes: 12 * MB,
    maxWidthPx: 900,
    maxHeightPx: 1600,
    targetMimeType: 'image/webp' as const,
    responsiveNote: 'Served at 480w on card poster before video playback starts.',
  },
};

export function getSpotlightSpecByIndex(idx: number): AdminUploadSpec {
  const keys = [
    'spotlight_craftsmanship',
    'spotlight_everyday',
    'spotlight_details',
    'spotlight_proudly_made',
  ];
  return VISUAL_MEDIA_UPLOAD_SPECS[keys[idx] || 'spotlight_craftsmanship'];
}

export function getMediaVaultSpecForFolder(folder: string): AdminUploadSpec {
  switch (folder) {
    case 'zimor/products':
      return PRODUCT_UPLOAD_SPEC;
    case 'zimor/banners':
      return BANNER_UPLOAD_SPECS.desktop;
    case 'zimor/about':
      return {
        ...VISUAL_MEDIA_UPLOAD_SPECS.brandOverview,
        label: 'About Us Assets (WebP Only)',
        recommendedDimensions: 'Brand Overview: 2400 × 900 px · Story: 1200 × 1600 px · Cards: 1200 × 1200 px',
        aspectRatio: 'Section-specific (24:9 / 3:4 / 1:1 / 4:5)',
        supportedFormats: 'WebP only (.webp)',
        maxFileSizeLabel: '700 KB',
      };
    case 'zimor/profession':
    case 'zimor/homepage/lifestyle':
      return PROFESSION_UPLOAD_SPECS.desktop;
    case 'zimor/videos':
      return VISUAL_MEDIA_UPLOAD_SPECS.craft_video;
    case 'zimor/reels':
      return HOME_CONTENT_UPLOAD_SPECS.reelVideo;
    case 'zimor/homepage':
      return {
        ...VISUAL_MEDIA_UPLOAD_SPECS.craft_poster,
        label: 'Homepage Showcase Assets',
        recommendedDimensions: 'Craft Poster: 1200 × 1500 px · Heritage: 1200 × 800 px · Spotlight: 900–1400 px',
        aspectRatio: 'Section-specific (4:5 / 3:2 / 1:1 / 16:9)',
        supportedFormats: 'WebP, PNG, JPG (WebP recommended)',
        maxFileSizeLabel: '550 KB',
      };
    default:
      return {
        id: 'media_general',
        label: 'General Media Asset',
        mediaKind: 'image',
        recommendedDimensions: '1200 × 1500 px (Portrait) or 1600 × 900 px (Landscape)',
        aspectRatio: 'Match destination container',
        supportedFormats: 'Images (WebP recommended, PNG, JPG) or MP4 Video',
        maxFileSizeLabel: '800 KB (Images) / 15 MB (Video)',
        maxFileSizeBytes: 800 * KB,
        hardMaxFileSizeBytes: 50 * MB,
        maxWidthPx: 1920,
        maxHeightPx: 1920,
        targetMimeType: 'image/webp',
        responsiveNote: 'Match aspect ratio of the target storefront section to prevent cropping.',
      };
  }
}
