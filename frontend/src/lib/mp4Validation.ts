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

function readAscii(bytes: Uint8Array, start: number, end: number): string {
  let out = '';
  for (let i = start; i < end && i < bytes.length; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) >>> 0) +
    ((bytes[offset + 1] << 16) >>> 0) +
    ((bytes[offset + 2] << 8) >>> 0) +
    (bytes[offset + 3] >>> 0)
  );
}

/**
 * Validates actual container bytes of a file/buffer to ensure it is a genuine
 * ISO Base Media File Format MP4 (.mp4) and NOT a renamed WebP, WebM, MOV, image, or text file.
 */
export function validateMp4Bytes(
  bytes: Uint8Array,
  fileName: string,
  totalByteLength?: number
): Mp4ValidationResult {
  if (!bytes || bytes.length < 16) {
    return {
      valid: false,
      error: `"${fileName}" is not a valid MP4 (.mp4) video file.`,
    };
  }

  // Detect common renamed non-MP4 formats explicitly for clear admin feedback
  if (readAscii(bytes, 0, 4) === 'RIFF' && readAscii(bytes, 8, 12) === 'WEBP') {
    return {
      valid: false,
      error: `"${fileName}" is a WebP image, not an MP4 video. Only genuine MP4 (.mp4) files are allowed.`,
    };
  }

  // EBML signature (WebM / Matroska)
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return {
      valid: false,
      error: `"${fileName}" is a WebM/Matroska video, not an MP4 video. Only genuine MP4 (.mp4) files are allowed.`,
    };
  }

  // Common still image signatures (PNG, JPEG, GIF)
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isGif = readAscii(bytes, 0, 4) === 'GIF8';
  if (isPng || isJpeg || isGif) {
    return {
      valid: false,
      error: `"${fileName}" is an image file, not an MP4 video. Only genuine MP4 (.mp4) files are allowed.`,
    };
  }

  const ftypSize = readUint32BE(bytes, 0);
  const ftypType = readAscii(bytes, 4, 8);
  const fileSize = totalByteLength ?? bytes.length;

  if (
    ftypType !== 'ftyp' ||
    ftypSize < 16 ||
    ftypSize > 4096 ||
    ftypSize % 4 !== 0 ||
    ftypSize > fileSize
  ) {
    return {
      valid: false,
      error: `"${fileName}" is not a valid MP4 (.mp4) video container. Please upload an actual MP4 file.`,
    };
  }

  const majorBrand = readAscii(bytes, 8, 12);
  if (majorBrand === 'qt  ') {
    return {
      valid: false,
      error: `"${fileName}" is a QuickTime (MOV) video, not an MP4 video. Only genuine MP4 (.mp4) files are allowed.`,
    };
  }
  if (majorBrand === 'M4A ') {
    return {
      valid: false,
      error: `"${fileName}" is an M4A audio file, not an MP4 video. Only genuine MP4 (.mp4) files are allowed.`,
    };
  }

  const brands: string[] = [majorBrand];
  const maxBrandOffset = Math.min(ftypSize, bytes.length);
  for (let offset = 16; offset + 4 <= maxBrandOffset; offset += 4) {
    brands.push(readAscii(bytes, offset, offset + 4));
  }

  const hasMp4Brand = brands.some((brand) => KNOWN_MP4_BRANDS.has(brand));
  if (!hasMp4Brand) {
    return {
      valid: false,
      error: `"${fileName}" does not use a supported MP4 container brand. Only genuine MP4 (.mp4) files are allowed.`,
    };
  }

  // Walk top-level ISO BMFF boxes following `ftyp` cleanly within the inspected slice
  // (e.g. WhatsApp inserts a `beam` atom before `moov`, while encoders may pad with `free`/`wide`/`meta`)
  if (fileSize > ftypSize) {
    if (bytes.length < ftypSize + 8) {
      return {
        valid: false,
        error: `"${fileName}" is truncated or not a valid MP4 (.mp4) video file.`,
      };
    }

    let offset = ftypSize;
    let verifiedStructuralBox = false;
    let boxesChecked = 0;

    while (offset + 8 <= bytes.length && boxesChecked < 32) {
      const boxSize = readUint32BE(bytes, offset);
      const boxType = readAscii(bytes, offset + 4, offset + 8);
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
        // Box extends to EOF or uses 64-bit size; only valid if known MP4 container box above
        break;
      }

      if (offset + boxSize > fileSize) {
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
 * Strictly validates a browser File object for MP4 upload:
 * 1. Extension must be .mp4
 * 2. Non-empty MIME type must be video/mp4 or application/mp4
 * 3. Actual container bytes must match a valid MP4 (ISO BMFF) video
 */
export async function validateMp4File(file: File): Promise<Mp4ValidationResult> {
  const lowerName = file.name.toLowerCase();
  const ext = file.name.includes('.') ? file.name.split('.').pop()?.toUpperCase() || 'UNKNOWN' : 'UNKNOWN';

  if (!lowerName.endsWith('.mp4')) {
    return {
      valid: false,
      error: `"${file.name}" (${ext}) is not supported. Please select an MP4 (.mp4) video only.`,
    };
  }

  const mime = (file.type || '').toLowerCase().trim();
  if (mime && mime !== 'video/mp4' && mime !== 'application/mp4') {
    return {
      valid: false,
      error: `"${file.name}" (${mime}) is not supported. Please select an MP4 (.mp4) video only.`,
    };
  }

  const headerSlice = file.slice(0, 4096);
  const buffer = await headerSlice.arrayBuffer();
  return validateMp4Bytes(new Uint8Array(buffer), file.name, file.size);
}
