import type { ImageLoaderProps } from 'next/image';
import { optimizeCloudinaryImageUrl } from './cloudinaryUrl';

/**
 * Custom Next.js image loader:
 * - Resolves trusted ZIMOR assets to clean first-party /media/image/w_<width>/... paths
 *   rewritten at the CDN edge to Cloudinary (f_auto, q_auto, w_<width>, c_limit) so
 *   WebP/AVIF negotiation, caching, and CDN performance remain intact without exposing res.cloudinary.com.
 * - Preserves local static assets safely without Next server resize overhead.
 */
export default function zimorImageLoader({ src, width, quality }: ImageLoaderProps): string {
  if (!src) return '';
  return optimizeCloudinaryImageUrl(src, width, quality ? quality : 'auto:good');
}
