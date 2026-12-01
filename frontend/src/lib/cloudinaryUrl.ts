// Helpers for optimizing Cloudinary image and video delivery on the fly without
// modifying original assets stored in Cloudinary.

const CLOUDINARY_IMAGE_REGEX =
  /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.+)$/i;
const CLOUDINARY_VIDEO_REGEX =
  /^(https:\/\/res\.cloudinary\.com\/[^/]+\/video\/upload\/)(.+)$/i;

/**
 * Generates an on-the-fly optimized Cloudinary image URL using responsive width,
 * automatic format negotiation (AVIF/WebP fallback), and balanced quality.
 */
export function optimizeCloudinaryImageUrl(
  src: string,
  width?: number,
  quality: number | 'auto' | 'auto:good' | 'auto:best' = 'auto:good'
): string {
  if (!src || typeof src !== 'string') return src;
  const trimmed = src.trim();
  const match = trimmed.match(CLOUDINARY_IMAGE_REGEX);
  if (!match) return trimmed;

  const [, prefix, rest] = match;
  // Strip any existing transform segment only if it's purely delivery params (not a folder/version)
  // Version segments always look like v1234567890/...
  const firstSlashIdx = rest.indexOf('/');
  const firstSeg = firstSlashIdx >= 0 ? rest.slice(0, firstSlashIdx) : '';
  const hasExistingTransforms =
    firstSeg && !/^v\d+$/.test(firstSeg) && (firstSeg.includes('_') || firstSeg.includes(','));

  const assetTail = hasExistingTransforms ? rest.slice(firstSlashIdx + 1) : rest;
  const qToken = typeof quality === 'number' ? `q_${quality}` : `q_${quality}`;
  const transforms = width ? `f_auto,${qToken},w_${width},c_limit` : `f_auto,${qToken}`;

  return `${prefix}${transforms}/${assetTail}`;
}

/**
 * Generates an optimized Cloudinary video stream URL using automatic codec & compression
 * (f_auto, q_auto:good, vc_auto) while preserving crisp motion clarity.
 */
export function optimizeCloudinaryVideoUrl(src: string): string {
  if (!src || typeof src !== 'string') return src;
  const trimmed = src.trim();
  const match = trimmed.match(CLOUDINARY_VIDEO_REGEX);
  if (!match) return trimmed;

  const [, prefix, rest] = match;
  const firstSlashIdx = rest.indexOf('/');
  const firstSeg = firstSlashIdx >= 0 ? rest.slice(0, firstSlashIdx) : '';
  const hasExistingTransforms =
    firstSeg && !/^v\d+$/.test(firstSeg) && (firstSeg.includes('_') || firstSeg.includes(','));

  const assetTail = hasExistingTransforms ? rest.slice(firstSlashIdx + 1) : rest;
  return `${prefix}f_auto,q_auto:good,vc_auto/${assetTail}`;
}
