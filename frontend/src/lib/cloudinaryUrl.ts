// Centralized trusted media URL resolver for ZIMOR storefront and admin.
// Converts trusted ZIMOR Cloudinary assets and asset identifiers into clean
// first-party /media/* paths routed through edge rewrites without exposing
// upstream res.cloudinary.com URLs or allowing arbitrary external URLs.

export const PUBLIC_SITE_ORIGIN = 'https://www.zimorworld.com';

const TRUSTED_CLOUD_NAME = (
  process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || 'kbeyfu3d'
).trim();

export const DEFAULT_PRODUCT_MEDIA_URL =
  '/media/image/v1794917827/zimor/products/delo-1.webp';

export const DEFAULT_REVIEW_VIDEO_THUMB_URL =
  '/media/image/v1794917833/zimor/products/rabota-3.webp';

export interface ParsedTrustedMediaAsset {
  resourceType: 'image' | 'video';
  version?: string;
  assetPath: string; // Always starts with "zimor/"
}

const SAFE_ASSET_PATH_REGEX = /^zimor\/[a-zA-Z0-9_\-./]+$/;

function isSafeRelativeAssetPath(assetPath: string): boolean {
  if (!assetPath || !SAFE_ASSET_PATH_REGEX.test(assetPath)) return false;
  if (assetPath.includes('..') || assetPath.includes('//')) return false;
  return true;
}

function stripDeliveryTransformPrefix(rest: string): { version?: string; assetPath: string } | null {
  const clean = rest.split('?')[0].split('#')[0].replace(/^\/+/, '');
  const segments = clean.split('/').filter(Boolean);
  if (segments.length === 0) return null;

  const zimorIdx = segments.indexOf('zimor');
  if (zimorIdx === -1) return null;

  let version: string | undefined;
  if (zimorIdx > 0 && /^v\d+$/.test(segments[zimorIdx - 1])) {
    version = segments[zimorIdx - 1];
  }

  const assetPath = segments.slice(zimorIdx).join('/');
  if (!isSafeRelativeAssetPath(assetPath)) return null;

  return { version, assetPath };
}

/**
 * Extracts a trusted ZIMOR asset identifier from:
 * - A clean /media/image/... or /media/video/... path
 * - A full ZIMOR Cloudinary URL (res.cloudinary.com/<cloud>/(image|video)/upload/.../zimor/...)
 * - A bare ZIMOR publicId starting with "zimor/"
 * Rejects arbitrary external URLs, foreign Cloudinary clouds, and path traversal.
 */
export function parseTrustedMediaAsset(
  src: string,
  expectedType?: 'image' | 'video'
): ParsedTrustedMediaAsset | null {
  if (!src || typeof src !== 'string') return null;
  const trimmed = src.trim();
  if (!trimmed || trimmed.includes('\\')) return null;

  // 1. Clean first-party /media/(image|video)/... or https://(www.)?zimorworld.com/media/...
  let pathname = trimmed;
  if (/^https?:\/\/(www\.)?zimorworld\.com\/media\//i.test(trimmed)) {
    try {
      pathname = new URL(trimmed).pathname;
    } catch {
      return null;
    }
  }

  const mediaMatch = pathname.match(/^\/media\/(image|video)\/(.+)$/i);
  if (mediaMatch) {
    const resourceType = mediaMatch[1].toLowerCase() === 'video' ? 'video' : 'image';
    if (expectedType && resourceType !== expectedType) return null;
    const parsed = stripDeliveryTransformPrefix(mediaMatch[2]);
    if (!parsed) return null;
    return { resourceType, ...parsed };
  }

  // 2. ZIMOR Cloudinary delivery URL locked to configured cloud name
  const cloudMatch = trimmed.match(
    /^https?:\/\/res\.cloudinary\.com\/([^/]+)\/(image|video)\/upload\/(.+)$/i
  );
  if (cloudMatch) {
    const [, cloudName, rawType, rest] = cloudMatch;
    if (cloudName !== TRUSTED_CLOUD_NAME) return null;
    const resourceType = rawType.toLowerCase() === 'video' ? 'video' : 'image';
    if (expectedType && resourceType !== expectedType) return null;
    const parsed = stripDeliveryTransformPrefix(rest);
    if (!parsed) return null;
    return { resourceType, ...parsed };
  }

  // 3. Bare trusted publicId ("zimor/...")
  if (trimmed.startsWith('zimor/')) {
    const clean = trimmed.split('?')[0].split('#')[0];
    if (!isSafeRelativeAssetPath(clean)) return null;
    const isVideoFile = /\.(mp4|webm|mov)$/i.test(clean) || clean.startsWith('zimor/videos/') || clean.startsWith('zimor/reels/');
    const resourceType = expectedType || (isVideoFile ? 'video' : 'image');
    return { resourceType, assetPath: clean };
  }

  return null;
}

export function isLocalStaticMediaUrl(src: string): boolean {
  if (!src || typeof src !== 'string') return false;
  const trimmed = src.trim();
  if (trimmed.startsWith('blob:')) return true;
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/media/')) {
    return false;
  }
  return !trimmed.includes('..');
}

/**
 * Resolves any trusted ZIMOR media URL or asset ID to a clean first-party /media/* path.
 * Preserves local static files (/products/*, /api/media/local/*, blob:*) safely.
 * Rejects arbitrary external URLs (returns fallback or empty string).
 */
export function toPublicMediaUrl(
  src?: string | null,
  options?: { width?: number; fallback?: string; resourceType?: 'image' | 'video' }
): string {
  const fallback = options?.fallback ?? '';
  if (!src || typeof src !== 'string') return fallback;
  const trimmed = src.trim();
  if (!trimmed) return fallback;

  const parsed = parseTrustedMediaAsset(trimmed, options?.resourceType);
  if (parsed) {
    const parts = ['/media', parsed.resourceType];
    if (
      parsed.resourceType === 'image' &&
      typeof options?.width === 'number' &&
      Number.isFinite(options.width) &&
      options.width > 0
    ) {
      parts.push(`w_${Math.round(options.width)}`);
    }
    if (parsed.version) {
      parts.push(parsed.version);
    }
    parts.push(parsed.assetPath);
    return parts.join('/');
  }

  if (isLocalStaticMediaUrl(trimmed)) {
    return trimmed;
  }

  return fallback;
}

/**
 * Resolves a trusted media URL into an absolute https://www.zimorworld.com/... URL
 * for OpenGraph, SEO metadata, and external sharing links.
 */
export function toPublicAbsoluteMediaUrl(
  src?: string | null,
  fallback = DEFAULT_PRODUCT_MEDIA_URL
): string {
  const rel = toPublicMediaUrl(src, { fallback });
  if (!rel) return `${PUBLIC_SITE_ORIGIN}${fallback}`;
  if (rel.startsWith('/')) return `${PUBLIC_SITE_ORIGIN}${rel}`;
  return `${PUBLIC_SITE_ORIGIN}${fallback}`;
}

/**
 * Generates an on-the-fly responsive storefront image URL routed via first-party
 * /media/image/* edge rewrites with automatic format negotiation (WebP/AVIF via Cloudinary f_auto).
 */
export function optimizeCloudinaryImageUrl(
  src: string,
  width?: number,
  _quality: number | 'auto' | 'auto:good' | 'auto:best' = 'auto:good'
): string {
  if (!src || typeof src !== 'string') return src || '';
  return toPublicMediaUrl(src, {
    width,
    resourceType: 'image',
    fallback: '',
  });
}

/**
 * Generates an optimized storefront video stream URL routed via first-party
 * /media/video/* edge rewrites.
 */
export function optimizeCloudinaryVideoUrl(src: string): string {
  if (!src || typeof src !== 'string') return src || '';
  return toPublicMediaUrl(src, {
    resourceType: 'video',
    fallback: '',
  });
}
