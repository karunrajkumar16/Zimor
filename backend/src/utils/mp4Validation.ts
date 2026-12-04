import path from 'path';

export interface Mp4ValidationResult {
  valid: boolean;
  error?: string;
}

const KNOWN_MP4_BRANDS = new Set([
  'isom',
  'iso2',
  'iso3',
  'iso4',
  'iso5',
  'iso6',
  'iso7',
  'iso8',
  'mp41',
  'mp42',
  'avc1',
  'hvc1',
  'mp4v',
  'm4v ',
  'M4V ',
  'f4v ',
  'F4V ',
  'dash',
  'msnv',
]);

const KNOWN_NEXT_BOX_TYPES = new Set([
  'moov',
  'mdat',
  'free',
  'skip',
  'wide',
  'meta',
  'uuid',
  'pdin',
  'styp',
  'sidx',
  'moof',
  'junk',
  'pict',
  'beam',
  'udta',
  'edts',
  'prft',
  'emsg',
  'ipro',
  'iref',
  'mere',
]);

const STRUCTURAL_MP4_BOX_TYPES = new Set([
  'moov',
  'mdat',
  'moof',
  'styp',
  'sidx',
  'free',
  'skip',
  'wide',
  'meta',
  'uuid',
  'pdin',
  'junk',
  'pict',
]);

function isPrintableFourCC(code: string): boolean {
  return /^[\x20-\x7E]{4}$/.test(code);
}

/**
 * Validates actual container bytes of a Node Buffer to confirm it is an authentic
 * ISO BMFF MP4 (.mp4) video and rejects renamed WebP, WebM, MOV, images, or arbitrary files.
 */
export function validateMp4Buffer(buffer: Buffer, fileName = 'upload.mp4'): Mp4ValidationResult {
  if (!buffer || buffer.length < 16) {
    return {
      valid: false,
      error: `"${fileName}" is not a valid MP4 (.mp4) video file.`,
    };
  }

  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return {
      valid: false,
      error: `"${fileName}" is a WebP image, not an MP4 video. Only MP4 (.mp4) files are supported.`,
    };
  }

  if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) {
    return {
      valid: false,
      error: `"${fileName}" is a WebM/Matroska video, not an MP4 video. Only MP4 (.mp4) files are supported.`,
    };
  }

  const isPng = buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isGif = buffer.toString('ascii', 0, 4) === 'GIF8';
  if (isPng || isJpeg || isGif) {
    return {
      valid: false,
      error: `"${fileName}" is an image file, not an MP4 video. Only MP4 (.mp4) files are supported.`,
    };
  }

  const ftypSize = buffer.readUInt32BE(0);
  const ftypType = buffer.toString('ascii', 4, 8);
  if (
    ftypType !== 'ftyp' ||
    ftypSize < 16 ||
    ftypSize > 4096 ||
    ftypSize % 4 !== 0 ||
    ftypSize > buffer.length
  ) {
    return {
      valid: false,
      error: `"${fileName}" is not a valid MP4 (.mp4) container. Please upload an actual MP4 video.`,
    };
  }

  const majorBrand = buffer.toString('ascii', 8, 12);
  if (majorBrand === 'qt  ') {
    return {
      valid: false,
      error: `"${fileName}" is a QuickTime (MOV) video, not an MP4 video. Only MP4 (.mp4) files are supported.`,
    };
  }
  if (majorBrand === 'M4A ') {
    return {
      valid: false,
      error: `"${fileName}" is an M4A audio file, not an MP4 video. Only MP4 (.mp4) files are supported.`,
    };
  }

  const brands: string[] = [majorBrand];
  for (let offset = 16; offset + 4 <= ftypSize; offset += 4) {
    brands.push(buffer.toString('ascii', offset, offset + 4));
  }

  if (!brands.some((brand) => KNOWN_MP4_BRANDS.has(brand))) {
    return {
      valid: false,
      error: `"${fileName}" does not match a valid MP4 container brand. Only MP4 (.mp4) files are supported.`,
    };
  }

  if (buffer.length > ftypSize) {
    if (buffer.length < ftypSize + 8) {
      return {
        valid: false,
        error: `"${fileName}" is truncated or not a valid MP4 (.mp4) video file.`,
      };
    }

    let offset = ftypSize;
    let verifiedStructuralBox = false;
    let boxesChecked = 0;

    while (offset + 8 <= buffer.length && boxesChecked < 32) {
      const boxSize = buffer.readUInt32BE(offset);
      const boxType = buffer.toString('ascii', offset + 4, offset + 8);
      const isValidSize = boxSize === 0 || boxSize === 1 || boxSize >= 8;

      if (!isPrintableFourCC(boxType) || !isValidSize) {
        return {
          valid: false,
          error: `"${fileName}" is corrupted or not a valid MP4 (.mp4) video file.`,
        };
      }

      if (boxesChecked === 0 && !KNOWN_NEXT_BOX_TYPES.has(boxType)) {
        return {
          valid: false,
          error: `"${fileName}" is corrupted or not a valid MP4 (.mp4) video file.`,
        };
      }

      if (STRUCTURAL_MP4_BOX_TYPES.has(boxType)) {
        verifiedStructuralBox = true;
        break;
      }

      if (boxSize === 0 || boxSize === 1) {
        break;
      }

      if (offset + boxSize > buffer.length) {
        return {
          valid: false,
          error: `"${fileName}" is corrupted or not a valid MP4 (.mp4) video file.`,
        };
      }

      offset += boxSize;
      boxesChecked += 1;
    }

    if (!verifiedStructuralBox && boxesChecked === 0) {
      return {
        valid: false,
        error: `"${fileName}" is corrupted or not a valid MP4 (.mp4) video file.`,
      };
    }
  }

  return { valid: true };
}

/**
 * Validates extension, MIME type, and actual binary buffer for uploaded Multer MP4 files.
 */
export function validateMp4Upload(file: {
  originalname?: string;
  mimetype?: string;
  buffer?: Buffer;
}): Mp4ValidationResult {
  const originalName = file.originalname || 'upload';
  const ext = path.extname(originalName).toLowerCase();
  const mime = (file.mimetype || '').toLowerCase().trim();

  if (ext !== '.mp4') {
    return {
      valid: false,
      error: `Unsupported file format (${ext || 'unknown'}). Please upload an MP4 (.mp4) video only.`,
    };
  }

  if (mime && mime !== 'video/mp4' && mime !== 'application/mp4') {
    return {
      valid: false,
      error: `Unsupported MIME type (${mime}). Please upload an MP4 (.mp4) video only.`,
    };
  }

  if (!file.buffer) {
    return {
      valid: false,
      error: 'Uploaded MP4 file buffer is missing.',
    };
  }

  return validateMp4Buffer(file.buffer, originalName);
}

/**
 * Validates metadata/URL for published Cloudinary/storefront MP4 video records.
 */
export function isStrictMp4AssetUrl(
  url: string,
  format?: unknown,
  mimeType?: unknown,
  resourceType?: unknown
): boolean {
  if (typeof resourceType === 'string' && resourceType.trim() && resourceType.trim().toLowerCase() !== 'video') {
    return false;
  }
  if (typeof format === 'string' && format.trim() && format.trim().toLowerCase() !== 'mp4') {
    return false;
  }
  if (
    typeof mimeType === 'string' &&
    mimeType.trim() &&
    mimeType.trim().toLowerCase() !== 'video/mp4' &&
    mimeType.trim().toLowerCase() !== 'application/mp4'
  ) {
    return false;
  }
  const trimmed = url.trim();
  if (/\/image\/upload\//i.test(trimmed) || trimmed.startsWith('/media/image/')) {
    return false;
  }
  const cleanPath = trimmed.split('?')[0].split('#')[0].toLowerCase();
  return cleanPath.endsWith('.mp4');
}
