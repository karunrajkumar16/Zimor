import { config } from '../config/index.js';

const TRUSTED_ASSET_REGEX = /^zimor\/[a-zA-Z0-9_\-./]+$/;

function isSafeAssetPath(assetPath: string): boolean {
  if (!assetPath || !TRUSTED_ASSET_REGEX.test(assetPath)) return false;
  if (assetPath.includes('..') || assetPath.includes('//')) return false;
  return true;
}

function getTrustedCloudName(): string {
  return (config.cloudinary.cloudName || process.env.CLOUDINARY_CLOUD_NAME || 'kbeyfu3d').trim();
}

function extractTrustedVersionAndPath(rest: string): { version?: string; assetPath: string } | null {
  const clean = rest.split('?')[0].split('#')[0].replace(/^\/+/, '');
  const segments = clean.split('/').filter(Boolean);
  const zimorIdx = segments.indexOf('zimor');
  if (zimorIdx === -1) return null;

  let version: string | undefined;
  if (zimorIdx > 0 && /^v\d+$/.test(segments[zimorIdx - 1])) {
    version = segments[zimorIdx - 1];
  }

  const assetPath = segments.slice(zimorIdx).join('/');
  if (!isSafeAssetPath(assetPath)) return null;

  return { version, assetPath };
}

/**
 * Converts a trusted ZIMOR Cloudinary URL, /media/* path, or zimor/* asset ID
 * into a clean first-party /media/(image|video)/... path.
 * Returns null for untrusted external URLs or non-zimor paths.
 */
export function resolveTrustedMediaPath(
  input: unknown,
  expectedType?: 'image' | 'video'
): string | null {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed || trimmed.includes('\\')) return null;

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
    const parsed = extractTrustedVersionAndPath(mediaMatch[2]);
    if (!parsed) return null;
    const widthMatch = mediaMatch[2].match(/^(w_\d+)\//);
    const parts = ['/media', resourceType];
    if (resourceType === 'image' && widthMatch) parts.push(widthMatch[1]);
    if (parsed.version) parts.push(parsed.version);
    parts.push(parsed.assetPath);
    return parts.join('/');
  }

  const cloudMatch = trimmed.match(
    /^https?:\/\/res\.cloudinary\.com\/([^/]+)\/(image|video)\/upload\/(.+)$/i
  );
  if (cloudMatch) {
    const [, cloudName, rawType, rest] = cloudMatch;
    if (cloudName !== getTrustedCloudName()) return null;
    const resourceType = rawType.toLowerCase() === 'video' ? 'video' : 'image';
    if (expectedType && resourceType !== expectedType) return null;
    const parsed = extractTrustedVersionAndPath(rest);
    if (!parsed) return null;
    const parts = ['/media', resourceType];
    if (parsed.version) parts.push(parsed.version);
    parts.push(parsed.assetPath);
    return parts.join('/');
  }

  if (trimmed.startsWith('zimor/')) {
    const clean = trimmed.split('?')[0].split('#')[0];
    if (!isSafeAssetPath(clean)) return null;
    const isVideo = /\.(mp4|webm|mov)$/i.test(clean) || clean.startsWith('zimor/videos/') || clean.startsWith('zimor/reels/');
    const resourceType = expectedType || (isVideo ? 'video' : 'image');
    return `/media/${resourceType}/${clean}`;
  }

  return null;
}

export function isAllowedStorefrontMediaUrl(url: unknown): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (resolveTrustedMediaPath(trimmed) !== null) return true;
  if (trimmed.startsWith('/products/') || trimmed.startsWith('/api/media/local/')) {
    return !trimmed.includes('..');
  }
  return false;
}

/**
 * Normalizes any trusted ZIMOR media URL (or falls back cleanly for local static paths).
 * Rejects arbitrary untrusted external URLs by returning fallback (default empty string).
 */
export function toPublicMediaUrl(url: unknown, fallback = ''): string {
  if (!url || typeof url !== 'string') return fallback;
  const trimmed = url.trim();
  const resolved = resolveTrustedMediaPath(trimmed);
  if (resolved) return resolved;
  if (
    trimmed.startsWith('/') &&
    !trimmed.startsWith('//') &&
    !trimmed.startsWith('/media/') &&
    !trimmed.includes('..')
  ) {
    return trimmed;
  }
  return fallback;
}

/**
 * Recursively rewrites ZIMOR Cloudinary URLs in outgoing JSON API responses into
 * clean first-party /media/* paths while leaving non-string values (Dates, ObjectIds, etc.) untouched.
 */
export function sanitizePublicMediaPayload<T>(value: T): T {
  const visited = new WeakSet<object>();

  function walk(node: any): any {
    if (typeof node === 'string') {
      if (node.includes('res.cloudinary.com/') || node.startsWith('/media/')) {
        const clean = resolveTrustedMediaPath(node);
        return clean || node;
      }
      return node;
    }

    if (!node || typeof node !== 'object') {
      return node;
    }

    if (node instanceof Date || Buffer.isBuffer(node)) {
      return node;
    }

    if (typeof node.toHexString === 'function') {
      return node;
    }

    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        node[i] = walk(node[i]);
      }
      return node;
    }

    if (typeof node.toJSON === 'function' && node.constructor?.name === 'model') {
      return walk(node.toJSON());
    }

    if (visited.has(node)) return node;
    visited.add(node);

    for (const key of Object.keys(node)) {
      node[key] = walk(node[key]);
    }
    return node;
  }

  return walk(value);
}

export const DEFAULT_PUBLIC_PRODUCT_IMAGE =
  '/media/image/v1794917827/zimor/products/delo-1.webp';
