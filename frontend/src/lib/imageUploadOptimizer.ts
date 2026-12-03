import type { AdminUploadSpec } from './adminMediaSpecs';

export interface PreparedImageResult {
  file: File;
  width: number;
  height: number;
  originalSize: number;
  finalSize: number;
  wasOptimized: boolean;
  warning?: string;
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function loadImageDimensionsAndElement(
  file: File
): Promise<{ width: number; height: number; img: HTMLImageElement; objectUrl: string }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth,
        height: img.naturalHeight,
        img,
        objectUrl,
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`"${file.name}" could not be decoded as a valid image.`));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Optimizes an admin image before direct Cloudinary upload:
 * - Rejects non-image files or files exceeding hard size cap
 * - Automatically downscales oversized images exceeding spec maxWidthPx/maxHeightPx
 * - Applies high-quality WebP compression when oversized so mobile/storefront loads stay fast
 * - Preserves small, already-optimized images untouched (no double compression loss)
 */
export async function prepareImageForUpload(
  file: File,
  spec: AdminUploadSpec,
  options?: { strictWebpOnly?: boolean }
): Promise<PreparedImageResult> {
  if (!file.type.startsWith('image/') && !/\.(webp|png|jpe?g|gif|svg)$/i.test(file.name)) {
    throw new Error(`"${file.name}" is not a supported image file.`);
  }

  if (file.size > spec.hardMaxFileSizeBytes) {
    throw new Error(
      `"${file.name}" is ${formatBytesCompact(file.size)}, which exceeds the maximum ${formatBytesCompact(
        spec.hardMaxFileSizeBytes
      )} upload limit.`
    );
  }

  // Do not rasterize SVG/GIF
  if (file.type === 'image/svg+xml' || file.type === 'image/gif' || /\.(svg|gif)$/i.test(file.name)) {
    return {
      file,
      width: 0,
      height: 0,
      originalSize: file.size,
      finalSize: file.size,
      wasOptimized: false,
    };
  }

  const { width, height, img, objectUrl } = await loadImageDimensionsAndElement(file);

  try {
    const maxW = spec.maxWidthPx || 1920;
    const maxH = spec.maxHeightPx || 1920;
    const needsResize = width > maxW || height > maxH;
    const exceedsTargetWeight = file.size > spec.maxFileSizeBytes;

    let warning: string | undefined;
    if (width < 400 || height < 400) {
      warning = `Low resolution detected (${width}×${height}px); recommended: ${spec.recommendedDimensions}.`;
    }

    // Preserve already well-sized WebP or compact images cleanly without re-encoding
    if (!needsResize && !exceedsTargetWeight) {
      return {
        file,
        width,
        height,
        originalSize: file.size,
        finalSize: file.size,
        wasOptimized: false,
        warning,
      };
    }

    const scale = needsResize ? Math.min(maxW / width, maxH / height, 1) : 1;
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        file,
        width,
        height,
        originalSize: file.size,
        finalSize: file.size,
        wasOptimized: false,
        warning,
      };
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Keep strict WebP output for WebP-only slots or WebP conversion for general raster uploads
    const outputMime =
      options?.strictWebpOnly || spec.targetMimeType === 'image/webp'
        ? 'image/webp'
        : file.type === 'image/png'
          ? 'image/png'
          : 'image/jpeg';

    let quality = 0.88;
    let optimizedBlob = await canvasToBlob(canvas, outputMime, quality);

    // Step quality down gently once more if still noticeably above recommended weight
    if (optimizedBlob && optimizedBlob.size > spec.maxFileSizeBytes && outputMime !== 'image/png') {
      quality = 0.8;
      const tighterBlob = await canvasToBlob(canvas, outputMime, quality);
      if (tighterBlob && tighterBlob.size < optimizedBlob.size) {
        optimizedBlob = tighterBlob;
      }
    }

    if (!optimizedBlob || (!needsResize && optimizedBlob.size >= file.size)) {
      return {
        file,
        width,
        height,
        originalSize: file.size,
        finalSize: file.size,
        wasOptimized: false,
        warning,
      };
    }

    const baseName = file.name.replace(/\.[^/.]+$/, '');
    const ext = outputMime === 'image/webp' ? 'webp' : outputMime === 'image/png' ? 'png' : 'jpg';
    const optimizedFile = new File([optimizedBlob], `${baseName}.${ext}`, {
      type: outputMime,
      lastModified: Date.now(),
    });

    return {
      file: optimizedFile,
      width: targetW,
      height: targetH,
      originalSize: file.size,
      finalSize: optimizedFile.size,
      wasOptimized: true,
      warning,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
