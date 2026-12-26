import path from 'path';
import { Request, Response } from 'express';
import { config } from '../config/index.js';
import { getDatabaseProvider } from '../db/index.js';
import { getMediaProvider } from '../media/index.js';
import { VisualMediaItem, VisualMediaMapping } from '../types/index.js';
import { DEFAULT_ABOUT_MEDIA } from './aboutMediaController.js';
import { setPublicCacheHeaders } from '../utils/cacheHeaders.js';
import { isAllowedStorefrontMediaUrl, toPublicMediaUrl } from '../utils/mediaUrl.js';
import { readCache } from '../utils/readCache.js';
import { validateMp4Upload, isStrictMp4AssetUrl } from '../utils/mp4Validation.js';

// ============================================================================
// VERIFIED STOREFRONT FACTORY DEFAULTS (ZERO LAYOUT SHIFT & RELIABLE CDN ASSETS)
// ============================================================================

const PROFESSION_MANAGED_KEYS = new Set([
  'lifestyle_everyday',
  'lifestyle_work',
  'lifestyle_travel',
]);

export const DEFAULT_HOMEPAGE_VISUAL_MEDIA: Record<string, VisualMediaItem> = {
  // 1. Homepage → Crafted in India
  craft_poster: {
    id: 'craft_poster',
    scope: 'homepage',
    sectionGroup: 'Crafted in India',
    title: 'Manufacturing Video Poster',
    label: 'Craftsmanship Video Cover / Fallback Poster',
    description: 'High-resolution poster image loaded before the manufacturing video plays.',
    recommendedAspect: '4:5 or 1:1 or 16:9',
    recommendedResolution: '1200 x 1500 px (min 800 x 1000)',
    url: 'https://res.cloudinary.com/kbeyfu3d/image/upload/v1794917849/zimor/about/craftsmanship-atelier.webp',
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
    description: 'Seamless loop video showcasing Indian leatherworking craftsmanship.',
    recommendedAspect: '4:5 or 16:9 Vertical/Square Video',
    recommendedResolution: '1080p MP4 (.mp4)',
    url: 'https://res.cloudinary.com/kbeyfu3d/video/upload/v1794917863/zimor/videos/cafune-craftsmanship.mp4',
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
    description: 'Landscape photograph displayed inside the editorial narrative panel.',
    recommendedAspect: '3:2 Landscape',
    recommendedResolution: '1200 x 800 px (min 920 x 613)',
    url: 'https://res.cloudinary.com/kbeyfu3d/image/upload/v1794917847/zimor/about/artisan-heritage-landscape.webp',
    publicId: 'zimor/about/artisan-heritage-landscape',
    alt: 'Crafted in India artisan heritage and leatherwork atelier',
    cloudinaryFolder: 'zimor/homepage',
    mediaType: 'image',
  },

  // 3. Homepage → In the Spotlight (About Zimor Masonry)
  spotlight_craftsmanship: {
    id: 'spotlight_craftsmanship',
    scope: 'homepage',
    sectionGroup: 'In the Spotlight',
    title: 'Rooted in Craftsmanship',
    label: 'Atelier & Hand-Stitching Frame (Tile 02)',
    description: 'Editorial masonry tile highlighting artisanal hand-stitching with needle and thread.',
    recommendedAspect: '4:5 or 1:1 Portrait / Square',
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
    label: 'Handbag Macro & Texture Frame (Tile 03)',
    description: 'Editorial masonry tile showcasing the Rabota tote texture, zipper, and fine grain.',
    recommendedAspect: '3:4 or 4:5 Portrait',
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
    label: 'Hardware & Silhouette Frame (Tile 04)',
    description: 'Editorial masonry tile displaying refined brass hardware and cruelty-free leather.',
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
    label: 'Indian Atelier & Provenance Frame (Tile 05)',
    description: 'Wide cinematic masonry tile displaying master artisans and leather rolls in India.',
    recommendedAspect: '16:9 or 21:9 Panoramic Landscape',
    recommendedResolution: '1400 x 800 px (min 1000 x 600)',
    url: 'https://res.cloudinary.com/kbeyfu3d/image/upload/v1794917847/zimor/about/artisan-heritage-landscape.webp',
    publicId: 'zimor/about/artisan-heritage-landscape',
    alt: 'Master artisan in Indian leathercraft atelier surrounded by leather rolls and hand tools',
    cloudinaryFolder: 'zimor/homepage',
    mediaType: 'image',
  },
};

export const DEFAULT_ABOUT_VISUAL_MEDIA: Record<string, VisualMediaItem> = {
  brandOverview: {
    id: 'brandOverview',
    scope: 'about',
    sectionGroup: 'Brand Overview',
    title: 'Brand Overview Canvas',
    label: 'Section 01 — Panoramic Editorial Banner',
    description: 'Main wide-canvas visual displayed under Section 01 – Brand Overview.',
    recommendedAspect: '21:9 or 24:9 Panoramic',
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
    label: 'Section 03 — Atelier & Craftsmanship Portrait',
    description: 'Vertical editorial portrait displayed next to the Section 03 – Brand Story narrative.',
    recommendedAspect: '3:4 or 4:5 Portrait',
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
    label: 'Section 04 — Inspiring Women Editorial Card',
    description: 'Atmospheric background image for Section 04 – Brand Vision card.',
    recommendedAspect: '4:3 or 1:1 Card',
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
    label: 'Section 05 — Leathercraft Atelier Editorial Card',
    description: 'Atmospheric background image for Section 05 – Brand Mission card.',
    recommendedAspect: '4:3 or 1:1 Card',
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
    label: 'Section 06 — Quiet Luxury Atelier Photography',
    description: 'Editorial craftsmanship photography displayed alongside the 7 Brand Values in Section 06.',
    recommendedAspect: '4:5 Portrait',
    recommendedResolution: '1200 x 1500 px (min 800 x 1000)',
    url: 'https://res.cloudinary.com/kbeyfu3d/image/upload/v1794917850/zimor/about/brand-values-craft.webp',
    publicId: 'zimor/about/brand-values-craft',
    alt: 'Artisanal leathercraft and precision stitching at the Zimor atelier',
    cloudinaryFolder: 'zimor/about',
    mediaType: 'image',
  },
};

export const ALL_DEFAULT_VISUAL_MEDIA: Record<string, VisualMediaItem> = {
  ...DEFAULT_HOMEPAGE_VISUAL_MEDIA,
  ...DEFAULT_ABOUT_VISUAL_MEDIA,
};

// ============================================================================
// HELPERS
// ============================================================================

export function isWebPBuffer(buffer: Buffer): boolean {
  if (!buffer || buffer.length < 12) return false;
  const isRiff = buffer.toString('ascii', 0, 4) === 'RIFF';
  const isWebp = buffer.toString('ascii', 8, 12) === 'WEBP';
  return isRiff && isWebp;
}

async function syncCraftedVideoToHomepageContent(
  db: Awaited<ReturnType<typeof getDatabaseProvider>>,
  rawVideoUrl: string
): Promise<void> {
  const homeContentItems = await db.getContent('homepage', 'default');
  const existingData =
    homeContentItems.length > 0 && homeContentItems[0].data
      ? (homeContentItems[0].data as Record<string, any>)
      : {};
  const existingCrafted =
    existingData.craftedInIndia && typeof existingData.craftedInIndia === 'object'
      ? existingData.craftedInIndia
      : {};

  await db.upsertContent('homepage', 'default', {
    ...existingData,
    craftedInIndia: {
      ...existingCrafted,
      videoUrl: toPublicMediaUrl(rawVideoUrl, rawVideoUrl),
    },
  });
}

export async function syncHomepageCraftedVideoToVisualMedia(
  db: Awaited<ReturnType<typeof getDatabaseProvider>>,
  rawVideoUrl: string,
  adminEmail = 'admin@zimorworld.com'
): Promise<void> {
  const cleanUrl = toPublicMediaUrl(rawVideoUrl, rawVideoUrl);
  if (!cleanUrl) return;
  const homeItems = await db.getContent('homepage', 'media');
  const existing =
    homeItems.length > 0 && homeItems[0].data
      ? (homeItems[0].data as VisualMediaMapping)
      : DEFAULT_HOMEPAGE_VISUAL_MEDIA;
  const currentCraft = existing.craft_video || DEFAULT_HOMEPAGE_VISUAL_MEDIA.craft_video;
  if (toPublicMediaUrl(currentCraft.url, currentCraft.url) === cleanUrl) {
    return;
  }

  await db.upsertContent('homepage', 'media', {
    ...existing,
    craft_video: {
      ...currentCraft,
      url: cleanUrl,
      updatedAt: new Date().toISOString(),
      updatedBy: adminEmail,
    },
  } as unknown as Record<string, unknown>);
  readCache.invalidatePrefix('content:homepage:');
}

async function verifyUploadedAssetInStorage(params: {
  url: string;
  publicId?: string;
  expectedMediaType: 'image' | 'video';
}): Promise<{
  verified: boolean;
  secureUrl?: string;
  format?: string;
  width?: number;
  height?: number;
  bytes?: number;
  error?: string;
}> {
  const { url, publicId, expectedMediaType } = params;
  if (!isAllowedStorefrontMediaUrl(url)) {
    return { verified: false, error: 'Invalid media URL origin. Must be a trusted ZIMOR asset.' };
  }

  if (config.useMockMedia) {
    return { verified: true, secureUrl: url };
  }

  // Primary verification via Cloudinary Admin API when credentials are present and publicId is given
  if (
    publicId &&
    config.cloudinary.cloudName &&
    config.cloudinary.apiKey &&
    config.cloudinary.apiSecret
  ) {
    try {
      const { v2: cloudinary } = await import('cloudinary');
      cloudinary.config({
        cloud_name: config.cloudinary.cloudName,
        api_key: config.cloudinary.apiKey,
        api_secret: config.cloudinary.apiSecret,
        secure: true,
      });
      const resource = await cloudinary.api.resource(publicId, {
        resource_type: expectedMediaType,
      });
      const resourceFormat = typeof resource?.format === 'string' ? resource.format.toLowerCase() : '';
      if (expectedMediaType === 'video' && resourceFormat !== 'mp4') {
        return {
          verified: false,
          error: `Cloudinary stored format "${resourceFormat || 'unknown'}" is not MP4 (.mp4).`,
        };
      }
      return {
        verified: true,
        secureUrl: typeof resource?.secure_url === 'string' ? resource.secure_url : url,
        format: resourceFormat || undefined,
        width: typeof resource?.width === 'number' ? resource.width : undefined,
        height: typeof resource?.height === 'number' ? resource.height : undefined,
        bytes: typeof resource?.bytes === 'number' ? resource.bytes : undefined,
      };
    } catch (err: any) {
      const statusCode = err?.http_code || err?.error?.http_code;
      if (statusCode === 404) {
        return {
          verified: false,
          error: 'Uploaded media file was not found in Cloudinary storage. Please upload again.',
        };
      }
      // Fall through to HTTP HEAD check if Admin API is rate-limited or transiently unavailable
    }
  }

  // Fallback / direct URL reachability verification against Cloudinary CDN
  if (/^https?:\/\/res\.cloudinary\.com\//i.test(url)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const headRes = await fetch(url, { method: 'HEAD', signal: controller.signal });
      if (!headRes.ok) {
        return {
          verified: false,
          error: `Cloudinary delivery check failed (HTTP ${headRes.status}). Please re-upload the asset.`,
        };
      }
      const ct = (headRes.headers.get('content-type') || '').toLowerCase();
      if (expectedMediaType === 'video' && ct && !ct.startsWith('video/')) {
        return {
          verified: false,
          error: `Unexpected content-type "${ct}" returned for video asset.`,
        };
      }
      return { verified: true, secureUrl: url };
    } catch {
      return {
        verified: false,
        error: 'Could not verify the uploaded media asset in Cloudinary storage. Please try again.',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return { verified: true, secureUrl: url };
}

async function persistHomepageVisualMappingWithCraftSync(
  db: Awaited<ReturnType<typeof getDatabaseProvider>>,
  itemId: string,
  updatedItem: VisualMediaItem
): Promise<{ previousMapping: VisualMediaMapping | null }> {
  const homeItems = await db.getContent('homepage', 'media');
  const previousMapping =
    homeItems.length > 0 && homeItems[0].data
      ? ({ ...(homeItems[0].data as VisualMediaMapping) } as VisualMediaMapping)
      : null;
  const existing = previousMapping || DEFAULT_HOMEPAGE_VISUAL_MEDIA;

  const newHomeMapping: VisualMediaMapping = {
    ...existing,
    [itemId]: updatedItem,
  };

  await db.upsertContent('homepage', 'media', newHomeMapping as unknown as Record<string, unknown>);

  if (itemId === 'craft_video') {
    try {
      await syncCraftedVideoToHomepageContent(db, updatedItem.url);
    } catch (syncErr) {
      // Roll back homepage/media so homepage/media and homepage/default never diverge
      if (previousMapping) {
        await db
          .upsertContent('homepage', 'media', previousMapping as unknown as Record<string, unknown>)
          .catch(() => {});
      }
      readCache.invalidatePrefix('content:homepage:');
      throw syncErr;
    }
  }

  readCache.invalidatePrefix('content:homepage:');
  return { previousMapping };
}

// ============================================================================
// CONTROLLERS
// ============================================================================

/**
 * GET /api/visual-media
 * Returns all visual media items for both Homepage and About page.
 */
export async function getVisualMedia(req: Request, res: Response) {
  try {
    const { scope, fresh } = req.query; // 'homepage' | 'about' | undefined (all)
    if (fresh === '1') {
      readCache.invalidatePrefix('content:homepage:');
      readCache.invalidatePrefix('content:about:');
    }
    const db = await getDatabaseProvider();

    // Fetch Homepage & About Media in parallel when needed
    const [homeItems, aboutItems] = await Promise.all([
      db.getContent('homepage', 'media'),
      db.getContent('about', 'media'),
    ]);
    const rawHomeData: VisualMediaMapping =
      homeItems.length > 0 && homeItems[0].data
        ? (homeItems[0].data as VisualMediaMapping)
        : {};

    // Hydrate defaults strictly in memory during GET so read paths never write to MongoDB
    const mergedHome: VisualMediaMapping = { ...DEFAULT_HOMEPAGE_VISUAL_MEDIA, ...rawHomeData };
    for (const key of Object.keys(DEFAULT_HOMEPAGE_VISUAL_MEDIA)) {
      if (!rawHomeData[key]) {
        mergedHome[key] = DEFAULT_HOMEPAGE_VISUAL_MEDIA[key];
      }
    }
    const homeData: VisualMediaMapping = mergedHome;

    // Exclude legacy profession keys (Everyday, Work, Travel) from Visual Media Manager Homepage tab;
    // existing MongoDB fields & Cloudinary assets remain preserved in place for Shop by Profession.
    const visibleHomeData: VisualMediaMapping = {};
    for (const [k, v] of Object.entries(homeData)) {
      if (!PROFESSION_MANAGED_KEYS.has(k)) {
        visibleHomeData[k] = v;
      }
    }

    // 2. Use pre-fetched About Page Media from MongoDB
    let aboutData: Record<string, any> =
      aboutItems.length > 0 && aboutItems[0].data
        ? (aboutItems[0].data as Record<string, any>)
        : {};

    // Map aboutData into VisualMediaItem format
    const mergedAbout: VisualMediaMapping = {};
    for (const key of Object.keys(DEFAULT_ABOUT_VISUAL_MEDIA)) {
      const def = DEFAULT_ABOUT_VISUAL_MEDIA[key];
      const existing = aboutData[key];
      mergedAbout[key] = {
        ...def,
        url: existing?.url || def.url,
        publicId: existing?.publicId || def.publicId,
        alt: existing?.alt || def.alt,
        updatedAt: existing?.updatedAt || def.updatedAt,
        updatedBy: existing?.updatedBy || def.updatedBy,
      };
    }

    if (scope === 'homepage') {
      setPublicCacheHeaders(req, res, 300, 300);
      return res.json({
        scope: 'homepage',
        media: visibleHomeData,
        items: Object.values(visibleHomeData),
      });
    }

    if (scope === 'about') {
      setPublicCacheHeaders(req, res, 300, 300);
      return res.json({
        scope: 'about',
        media: mergedAbout,
        items: Object.values(mergedAbout),
      });
    }

    const allItems: VisualMediaMapping = {
      ...visibleHomeData,
      ...mergedAbout,
    };

    setPublicCacheHeaders(req, res, 300, 300);
    return res.json({
      media: allItems,
      homepage: visibleHomeData,
      about: mergedAbout,
      items: Object.values(allItems),
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch visual media' });
  }
}

/**
 * GET /api/homepage-media
 * Public endpoint for storefront homepage components to consume dynamic media.
 */
export async function getHomepageMedia(req: Request, res: Response) {
  try {
    if (req.query.fresh === '1') {
      readCache.invalidatePrefix('content:homepage:');
    }
    const db = await getDatabaseProvider();
    const homeItems = await db.getContent('homepage', 'media');
    const homeData: VisualMediaMapping =
      homeItems.length > 0 && homeItems[0].data
        ? (homeItems[0].data as VisualMediaMapping)
        : DEFAULT_HOMEPAGE_VISUAL_MEDIA;

    const merged: VisualMediaMapping = { ...DEFAULT_HOMEPAGE_VISUAL_MEDIA, ...homeData };
    setPublicCacheHeaders(req, res, 300, 300);
    return res.json({ media: merged });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to load homepage media' });
  }
}

/**
 * POST /api/visual-media/upload
 * Strictly uploads WebP/image/video asset to Cloudinary in the correct folder,
 * updates MongoDB mappings, and returns the updated item.
 */
export async function uploadVisualMedia(req: Request, res: Response) {
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ error: 'No media file provided.' });
    }

    const itemId = (req.body.id || req.body.section || req.query.id || req.query.section || '') as string;
    const targetDef = ALL_DEFAULT_VISUAL_MEDIA[itemId];
    if (!targetDef) {
      return res.status(400).json({
        error: `Invalid visual media identifier "${itemId}". Available IDs: ${Object.keys(ALL_DEFAULT_VISUAL_MEDIA).join(', ')}`,
      });
    }

    const mime = (file.mimetype || '').toLowerCase();
    const ext = path.extname(file.originalname || '').toLowerCase();
    const isVideoSection = targetDef.mediaType === 'video';

    if (isVideoSection) {
      const mp4Validation = validateMp4Upload(file);
      if (!mp4Validation.valid) {
        return res.status(400).json({
          error: mp4Validation.error || `Unsupported file format for ${targetDef.title}. Please upload an MP4 (.mp4) video only.`,
        });
      }
    } else {
      // Allow WebP, PNG, JPG, JPEG for image fields
      const isAllowedImage =
        mime === 'image/webp' ||
        mime === 'image/jpeg' ||
        mime === 'image/jpg' ||
        mime === 'image/png' ||
        ext === '.webp' ||
        ext === '.jpg' ||
        ext === '.jpeg' ||
        ext === '.png';

      if (!isAllowedImage) {
        return res.status(400).json({
          error: `Unsupported file format for ${targetDef.title}. Please upload a WebP, JPEG, or PNG image. Received: ${mime || 'unknown'} (${ext || 'unknown'})`,
        });
      }
    }

    // Determine Cloudinary target folder based on exact section definition
    const folder = targetDef.cloudinaryFolder || (targetDef.scope === 'about' ? 'zimor/about' : 'zimor/homepage');
    const safeBaseName = targetDef.id.replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = `${safeBaseName}-${Date.now()}${ext}`;
    const alt = req.body.alt || targetDef.alt || file.originalname;

    const mediaProvider = getMediaProvider();
    const uploaded = await mediaProvider.upload(file.buffer, {
      filename,
      mimeType: file.mimetype,
      folder,
      alt,
    });

    const db = await getDatabaseProvider();

    // Trace in MediaItem collection
    await db.createMediaItem({
      filename,
      originalName: file.originalname,
      url: uploaded.url,
      publicId: uploaded.publicId,
      mimeType: file.mimetype,
      size: file.size,
      width: uploaded.width,
      height: uploaded.height,
      alt,
      folder,
    });

    // Update in MongoDB SiteContent
    const adminEmail = (req as any).admin?.email || 'admin@zimorworld.com';
    const normalizedUploadedUrl = toPublicMediaUrl(uploaded.url, uploaded.url);
    const updatedItem: VisualMediaItem = {
      ...targetDef,
      url: normalizedUploadedUrl,
      publicId: uploaded.publicId,
      alt,
      width: uploaded.width,
      height: uploaded.height,
      updatedAt: new Date().toISOString(),
      updatedBy: adminEmail,
    };

    if (targetDef.scope === 'homepage') {
      await persistHomepageVisualMappingWithCraftSync(db, itemId, updatedItem);
    } else {
      // Sync About page mapping in MongoDB
      const aboutItems = await db.getContent('about', 'media');
      const existing =
        aboutItems.length > 0 && aboutItems[0].data
          ? (aboutItems[0].data as Record<string, any>)
          : DEFAULT_ABOUT_MEDIA;

      const newAboutMapping = {
        ...existing,
        [itemId]: {
          ...(existing[itemId] || DEFAULT_ABOUT_MEDIA[itemId]),
          url: normalizedUploadedUrl,
          publicId: uploaded.publicId,
          alt,
          width: uploaded.width,
          height: uploaded.height,
          updatedAt: new Date().toISOString(),
          updatedBy: adminEmail,
        },
      };

      await db.upsertContent('about', 'media', newAboutMapping as unknown as Record<string, unknown>);
      readCache.invalidatePrefix('content:about:');
    }

    return res.status(200).json({
      success: true,
      syncedHomepage: itemId === 'craft_video',
      message: `Successfully updated visual media asset for ${targetDef.title}`,
      item: updatedItem,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to upload visual media asset' });
  }
}

/**
 * PUT /api/visual-media/:id
 * Updates asset metadata (e.g. alt text or manual URL).
 */
export async function updateVisualMedia(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const targetDef = ALL_DEFAULT_VISUAL_MEDIA[id];
    if (!targetDef) {
      return res.status(400).json({ error: `Unknown visual media item "${id}"` });
    }

    const { url, alt, publicId, originalFilename, width, height, format, mimeType, resourceType } = req.body;

    let verifiedAsset: Awaited<ReturnType<typeof verifyUploadedAssetInStorage>> | null = null;
    if (url !== undefined) {
      if (typeof url !== 'string' || !url.trim()) {
        return res.status(400).json({ error: 'Invalid media URL provided.' });
      }
      if (!isAllowedStorefrontMediaUrl(url)) {
        return res.status(400).json({ error: 'Invalid media URL origin. Must be a trusted ZIMOR asset.' });
      }
      if (targetDef.mediaType === 'video') {
        if (!isStrictMp4AssetUrl(url, format, mimeType, resourceType)) {
          return res.status(400).json({
            error: `Unsupported file format for ${targetDef.title}. Only genuine MP4 (.mp4) videos are supported.`,
          });
        }
      } else {
        const lowerFormat = typeof format === 'string' ? format.trim().toLowerCase() : '';
        const cleanPath = url.split('?')[0].split('#')[0].trim().toLowerCase();
        if (
          ['mp4', 'webm', 'mov', 'avi', 'mkv'].includes(lowerFormat) ||
          /\.(mp4|webm|mov|avi|mkv)$/.test(cleanPath)
        ) {
          return res.status(400).json({
            error: `Video files are not supported for ${targetDef.title}. Please upload a supported image.`,
          });
        }
      }

      if (publicId || /^https?:\/\/res\.cloudinary\.com\//i.test(url)) {
        verifiedAsset = await verifyUploadedAssetInStorage({
          url,
          publicId: typeof publicId === 'string' ? publicId : undefined,
          expectedMediaType: targetDef.mediaType === 'video' ? 'video' : 'image',
        });
        if (!verifiedAsset.verified) {
          return res.status(400).json({
            error: verifiedAsset.error || 'Uploaded media asset could not be verified in cloud storage.',
          });
        }
      }
    }

    const db = await getDatabaseProvider();
    const adminEmail = (req as any).admin?.email || 'admin@zimorworld.com';
    const canonicalSourceUrl = verifiedAsset?.secureUrl || url;
    const normalizedUrl =
      canonicalSourceUrl !== undefined
        ? toPublicMediaUrl(canonicalSourceUrl, canonicalSourceUrl)
        : undefined;
    const verifiedWidth = verifiedAsset?.width ?? (typeof width === 'number' ? width : undefined);
    const verifiedHeight = verifiedAsset?.height ?? (typeof height === 'number' ? height : undefined);
    const verifiedSize = verifiedAsset?.bytes ?? (typeof req.body.size === 'number' ? req.body.size : 0);

    // If new asset was uploaded (url + publicId provided), record in MediaItem collection
    if (canonicalSourceUrl && publicId) {
      const folder = targetDef.cloudinaryFolder || (targetDef.scope === 'about' ? 'zimor/about' : 'zimor/homepage');
      const safeBaseName = targetDef.id.replace(/[^a-zA-Z0-9_-]/g, '_');
      const ext = verifiedAsset?.format
        ? `.${verifiedAsset.format}`
        : format
          ? `.${format}`
          : (targetDef.mediaType === 'video' ? '.mp4' : '.webp');
      const filename = `${safeBaseName}-${Date.now()}${ext}`;
      await db.createMediaItem({
        filename,
        originalName:
          typeof originalFilename === 'string' && originalFilename.trim()
            ? originalFilename.trim()
            : filename,
        url: normalizedUrl || canonicalSourceUrl,
        publicId,
        mimeType: targetDef.mediaType === 'video' ? 'video/mp4' : 'image/webp',
        size: verifiedSize,
        width: verifiedWidth,
        height: verifiedHeight,
        alt: alt || targetDef.alt,
        folder,
      });
    }

    if (targetDef.scope === 'homepage') {
      const homeItems = await db.getContent('homepage', 'media');
      const existing =
        homeItems.length > 0 && homeItems[0].data
          ? (homeItems[0].data as VisualMediaMapping)
          : DEFAULT_HOMEPAGE_VISUAL_MEDIA;

      const currentItem = existing[id] || targetDef;
      const updatedItem: VisualMediaItem = {
        ...currentItem,
        url: normalizedUrl !== undefined ? normalizedUrl : currentItem.url,
        alt: alt !== undefined ? alt : currentItem.alt,
        publicId: publicId !== undefined ? publicId : currentItem.publicId,
        ...(typeof verifiedWidth === 'number' ? { width: verifiedWidth } : {}),
        ...(typeof verifiedHeight === 'number' ? { height: verifiedHeight } : {}),
        updatedAt: new Date().toISOString(),
        updatedBy: adminEmail,
      };

      await persistHomepageVisualMappingWithCraftSync(db, id, updatedItem);
      return res.json({
        success: true,
        syncedHomepage: id === 'craft_video',
        storageVerified: Boolean(verifiedAsset?.verified),
        item: updatedItem,
      });
    } else {
      const aboutItems = await db.getContent('about', 'media');
      const existing =
        aboutItems.length > 0 && aboutItems[0].data
          ? (aboutItems[0].data as Record<string, any>)
          : DEFAULT_ABOUT_MEDIA;

      const currentItem = existing[id] || DEFAULT_ABOUT_MEDIA[id];
      const updatedAbout = {
        ...currentItem,
        url: normalizedUrl !== undefined ? normalizedUrl : currentItem.url,
        alt: alt !== undefined ? alt : currentItem.alt,
        publicId: publicId !== undefined ? publicId : currentItem.publicId,
        ...(typeof verifiedWidth === 'number' ? { width: verifiedWidth } : {}),
        ...(typeof verifiedHeight === 'number' ? { height: verifiedHeight } : {}),
        updatedAt: new Date().toISOString(),
        updatedBy: adminEmail,
      };

      const newMapping = {
        ...existing,
        [id]: updatedAbout,
      };

      await db.upsertContent('about', 'media', newMapping as unknown as Record<string, unknown>);
      readCache.invalidatePrefix('content:about:');
      return res.json({
        success: true,
        storageVerified: Boolean(verifiedAsset?.verified),
        item: updatedAbout,
      });
    }
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to update asset metadata' });
  }
}

/**
 * POST /api/visual-media/reset
 * Resets a single asset or entire section back to factory default.
 */
export async function resetVisualMedia(req: Request, res: Response) {
  try {
    const { id } = req.body;
    if (!id) {
      return res.status(400).json({ error: 'Asset id is required to reset' });
    }

    const defaultItem = ALL_DEFAULT_VISUAL_MEDIA[id];
    if (!defaultItem) {
      return res.status(400).json({ error: `Cannot reset unknown item "${id}"` });
    }

    const db = await getDatabaseProvider();

    if (defaultItem.scope === 'homepage') {
      const resetItem: VisualMediaItem = {
        ...defaultItem,
        url: toPublicMediaUrl(defaultItem.url, defaultItem.url),
        updatedAt: new Date().toISOString(),
        updatedBy: 'Factory Default Reset',
      };

      await persistHomepageVisualMappingWithCraftSync(db, id, resetItem);
      return res.json({ success: true, syncedHomepage: id === 'craft_video', item: resetItem });
    } else {
      const aboutDefault = DEFAULT_ABOUT_MEDIA[id];
      const aboutItems = await db.getContent('about', 'media');
      const existing =
        aboutItems.length > 0 && aboutItems[0].data
          ? (aboutItems[0].data as Record<string, any>)
          : DEFAULT_ABOUT_MEDIA;

      const newMapping = {
        ...existing,
        [id]: {
          ...aboutDefault,
          updatedAt: new Date().toISOString(),
          updatedBy: 'Factory Default Reset',
        },
      };

      await db.upsertContent('about', 'media', newMapping as unknown as Record<string, unknown>);
      readCache.invalidatePrefix('content:about:');
      return res.json({ success: true, item: newMapping[id] });
    }
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to reset visual media item' });
  }
}
