/**
 * Safe, idempotent, rollbackable migration of Base64 `data:image/*` strings in Homepage CMS (`SiteContent`)
 * to Cloudinary CDN URLs.
 *
 * Usage:
 *   npx tsx scripts/migrate-homepage-base64-to-cloudinary.ts --dry-run
 *   npx tsx scripts/migrate-homepage-base64-to-cloudinary.ts --apply --backup <path>
 *   npx tsx scripts/migrate-homepage-base64-to-cloudinary.ts --rollback <backup-path>
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { v2 as cloudinary } from 'cloudinary';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

import { connectToDatabase } from '../src/db/mongodb.js';
import { SiteContentModel } from '../src/db/models/SiteContent.js';
import { MediaItemModel } from '../src/db/models/MediaItem.js';
import { readCache } from '../src/utils/readCache.js';

interface FoundBase64 {
  docId: string;
  page: string;
  section: string;
  fieldPath: string;
  mime: string;
  ext: string;
  buffer: Buffer;
  sha256: string;
  targetFolder: string;
  publicIdSlug: string;
}

function getExtFromMime(mime: string): string {
  const clean = mime.toLowerCase();
  if (clean === 'image/jpeg' || clean === 'image/jpg') return 'jpg';
  if (clean === 'image/webp') return 'webp';
  if (clean === 'image/png') return 'png';
  if (clean === 'image/gif') return 'gif';
  return 'jpg';
}

function inferFolder(fieldPath: string): string {
  if (fieldPath.startsWith('heroSlides')) return 'zimor/banners';
  if (fieldPath.startsWith('lifestyle')) return 'zimor/homepage/lifestyle';
  if (fieldPath.startsWith('reels')) return 'zimor/reels';
  return 'zimor/homepage';
}

function collectBase64Images(
  node: unknown,
  fieldPath: string,
  meta: { docId: string; page: string; section: string },
  out: FoundBase64[]
) {
  if (typeof node === 'string') {
    const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/s.exec(node.trim());
    if (match) {
      const mime = match[1];
      const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
      const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
      const ext = getExtFromMime(mime);
      const targetFolder = inferFolder(fieldPath);
      const prefix = fieldPath.startsWith('heroSlides') ? 'hero-slide' : 'cms-asset';
      out.push({
        ...meta,
        fieldPath,
        mime,
        ext,
        buffer,
        sha256,
        targetFolder,
        publicIdSlug: `${prefix}-${sha256.slice(0, 16)}`,
      });
    }
    return;
  }
  if (Array.isArray(node)) {
    node.forEach((item, idx) => collectBase64Images(item, `${fieldPath}[${idx}]`, meta, out));
    return;
  }
  if (node && typeof node === 'object') {
    for (const [key, val] of Object.entries(node as Record<string, unknown>)) {
      const nextPath = fieldPath ? `${fieldPath}.${key}` : key;
      collectBase64Images(val, nextPath, meta, out);
    }
  }
}

function replaceDataUrisInNode(node: unknown, mapBySha: Map<string, string>): { value: unknown; replaced: number } {
  if (typeof node === 'string') {
    const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/s.exec(node.trim());
    if (match) {
      const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
      const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
      const replacementUrl = mapBySha.get(sha256);
      if (!replacementUrl) {
        throw new Error(`Missing verified Cloudinary replacement URL for hash ${sha256.slice(0, 16)}`);
      }
      return { value: replacementUrl, replaced: 1 };
    }
    return { value: node, replaced: 0 };
  }
  if (Array.isArray(node)) {
    let total = 0;
    const nextArr = node.map((item) => {
      const res = replaceDataUrisInNode(item, mapBySha);
      total += res.replaced;
      return res.value;
    });
    return { value: nextArr, replaced: total };
  }
  if (node && typeof node === 'object') {
    let total = 0;
    const nextObj: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      const res = replaceDataUrisInNode(v, mapBySha);
      total += res.replaced;
      nextObj[k] = res.value;
    }
    return { value: nextObj, replaced: total };
  }
  return { value: node, replaced: 0 };
}

async function verifyRemoteImageUrl(url: string): Promise<{ ok: boolean; status: number; contentType: string; bytes: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    const buf = Buffer.from(await res.arrayBuffer());
    const contentType = res.headers.get('content-type') || '';
    return {
      ok: res.ok && contentType.startsWith('image/') && buf.length > 1000,
      status: res.status,
      contentType,
      bytes: buf.length,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function uploadOrReuseCloudinaryAsset(item: FoundBase64): Promise<{
  secureUrl: string;
  publicId: string;
  width?: number;
  height?: number;
  bytes: number;
  reused: boolean;
}> {
  const fullPublicId = `${item.targetFolder}/${item.publicIdSlug}`;

  // 1. Reuse if already registered cleanly in Cloudinary
  try {
    const existing = await cloudinary.api.resource(fullPublicId, { resource_type: 'image' });
    if (existing?.secure_url) {
      const verified = await verifyRemoteImageUrl(existing.secure_url);
      if (verified.ok) {
        return {
          secureUrl: existing.secure_url,
          publicId: existing.public_id,
          width: existing.width,
          height: existing.height,
          bytes: existing.bytes || verified.bytes,
          reused: true,
        };
      }
    }
  } catch {
    // Resource does not exist yet — upload below
  }

  // 2. Upload lossless original buffer deterministically (no overwrite, no duplicate upload)
  const uploaded: any = await new Promise((resolve, reject) => {
    cloudinary.uploader
      .upload_stream(
        {
          folder: item.targetFolder,
          public_id: item.publicIdSlug,
          overwrite: false,
          unique_filename: false,
          resource_type: 'image',
        },
        (error, result) => {
          if (error || !result) reject(error || new Error('Cloudinary upload failed'));
          else resolve(result);
        }
      )
      .end(item.buffer);
  });

  const verified = await verifyRemoteImageUrl(uploaded.secure_url);
  if (!verified.ok) {
    throw new Error(
      `Uploaded Cloudinary asset failed verification (${verified.status}, ${verified.contentType}, ${verified.bytes}B): ${uploaded.secure_url}`
    );
  }

  return {
    secureUrl: uploaded.secure_url,
    publicId: uploaded.public_id,
    width: uploaded.width,
    height: uploaded.height,
    bytes: uploaded.bytes || verified.bytes,
    reused: false,
  };
}

async function runRollback(backupPath: string) {
  const raw = fs.readFileSync(backupPath, 'utf-8');
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed?.docs) || parsed.docs.length === 0) {
    throw new Error(`Invalid backup file: ${backupPath}`);
  }
  await connectToDatabase();
  for (const doc of parsed.docs) {
    await SiteContentModel.updateOne(
      { _id: doc._id },
      { $set: { data: doc.data, updatedAt: new Date() } }
    );
  }
  readCache.invalidatePrefix('content:homepage:');
  console.log(`ROLLBACK_COMPLETE restored=${parsed.docs.length} docs from=${backupPath}`);
}

async function main() {
  const args = process.argv.slice(2);
  const rollbackIdx = args.indexOf('--rollback');
  if (rollbackIdx !== -1) {
    const targetPath = args[rollbackIdx + 1];
    if (!targetPath) throw new Error('--rollback requires <backup-path>');
    await runRollback(targetPath);
    process.exit(0);
  }

  const isApply = args.includes('--apply');
  const backupIdx = args.indexOf('--backup');
  const backupPath =
    backupIdx !== -1 && args[backupIdx + 1]
      ? args[backupIdx + 1]
      : `/tmp/zimor-homepage-cms-backup-${Date.now()}.json`;

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME || '';
  const apiKey = process.env.CLOUDINARY_API_KEY || '';
  const apiSecret = process.env.CLOUDINARY_API_SECRET || '';
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error('Missing Cloudinary credentials in environment');
  }
  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });

  await connectToDatabase();
  const docs = await SiteContentModel.find({ page: 'homepage' }).lean();
  const found: FoundBase64[] = [];
  for (const doc of docs) {
    collectBase64Images(
      (doc as any).data,
      '',
      {
        docId: String((doc as any)._id),
        page: (doc as any).page,
        section: (doc as any).section,
      },
      found
    );
  }

  console.log(`Found ${found.length} Base64 image(s) across ${docs.length} homepage SiteContent document(s).`);
  for (const item of found) {
    console.log(
      ` - [${item.section}] ${item.fieldPath}: ${item.mime}, ${item.buffer.length} bytes, sha256=${item.sha256.slice(0, 16)}, folder=${item.targetFolder}`
    );
  }

  if (found.length === 0) {
    console.log('MIGRATION_NOOP_ZERO_BASE64_IMAGES');
    process.exit(0);
  }

  if (!isApply) {
    console.log('DRY_RUN_COMPLETE (pass --apply to create backup, upload, verify, and update)');
    process.exit(0);
  }

  // Step 1: Write verified pre-migration backup snapshot BEFORE making any edits
  fs.mkdirSync(path.dirname(backupPath), { recursive: true });
  fs.writeFileSync(
    backupPath,
    JSON.stringify({ createdAt: new Date().toISOString(), docs }, null, 2),
    'utf-8'
  );
  console.log(`BACKUP_WRITTEN path=${backupPath} bytes=${fs.statSync(backupPath).size}`);

  // Step 2: Deduplicate by SHA-256 and upload + verify each asset before mutating MongoDB
  const urlBySha = new Map<string, string>();
  const uploadReports: Array<Record<string, unknown>> = [];

  for (const item of found) {
    if (urlBySha.has(item.sha256)) {
      continue;
    }
    const res = await uploadOrReuseCloudinaryAsset(item);
    urlBySha.set(item.sha256, res.secureUrl);

    await MediaItemModel.updateOne(
      { publicId: res.publicId },
      {
        $setOnInsert: {
          title: item.fieldPath,
          url: res.secureUrl,
          publicId: res.publicId,
          folder: item.targetFolder,
          filename: `${item.publicIdSlug}.${item.ext}`,
          mimeType: item.mime,
          size: res.bytes,
          width: res.width,
          height: res.height,
          alt: item.fieldPath,
        },
      },
      { upsert: true }
    );

    uploadReports.push({
      fieldPath: item.fieldPath,
      publicId: res.publicId,
      secureUrl: res.secureUrl,
      width: res.width,
      height: res.height,
      bytes: res.bytes,
      reused: res.reused,
    });
  }

  // Step 3: Replace Base64 fields inside MongoDB and verify zero Base64 remain
  let totalReplaced = 0;
  for (const doc of docs) {
    const beforeBytes = JSON.stringify((doc as any).data).length;
    const { value: nextData, replaced } = replaceDataUrisInNode((doc as any).data, urlBySha);
    if (replaced > 0) {
      await SiteContentModel.updateOne(
        { _id: (doc as any)._id },
        { $set: { data: nextData, updatedAt: new Date() } }
      );
      totalReplaced += replaced;
      const afterBytes = JSON.stringify(nextData).length;
      console.log(
        `UPDATED section="${(doc as any).section}" replaced=${replaced} dataBytesBefore=${beforeBytes} dataBytesAfter=${afterBytes}`
      );
    }
  }

  readCache.invalidatePrefix('content:homepage:');

  // Step 4: Post-migration DB verification read
  const verifyDocs = await SiteContentModel.find({ page: 'homepage' }).lean();
  const remaining: FoundBase64[] = [];
  for (const d of verifyDocs) {
    collectBase64Images(
      (d as any).data,
      '',
      { docId: String((d as any)._id), page: (d as any).page, section: (d as any).section },
      remaining
    );
  }
  if (remaining.length > 0) {
    throw new Error(`Verification failed: ${remaining.length} Base64 image(s) still remain in MongoDB!`);
  }

  console.log('UPLOAD_REPORTS:', JSON.stringify(uploadReports, null, 2));
  console.log(`MIGRATION_VERIFIED_SUCCESS replaced=${totalReplaced} remainingBase64=0`);
  process.exit(0);
}

main().catch((err) => {
  console.error('MIGRATION_FAILED:', err);
  process.exit(1);
});
