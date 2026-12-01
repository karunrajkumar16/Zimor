import type { ImageLoaderProps } from 'next/image';
import { optimizeCloudinaryImageUrl } from './cloudinaryUrl';

/**
 * Custom Next.js image loader:
 * - Delivers responsive AVIF/WebP variants directly from Cloudinary CDN (f_auto, q_auto:good, w_<width>, c_limit)
 *   so mobile, tablet, and desktop screens receive appropriately sized assets without touching original uploads.
 * - Preserves local / non-Cloudinary assets safely without Next server resize overhead.
 */
export default function zimorImageLoader({ src, width, quality }: ImageLoaderProps): string {
  if (!src) return '';
  if (src.startsWith('https://res.cloudinary.com/')) {
    return optimizeCloudinaryImageUrl(src, width, quality ? quality : 'auto:good');
  }
  return src;
}
