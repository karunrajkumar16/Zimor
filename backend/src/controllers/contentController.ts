import { Request, Response } from 'express';
import { getDatabaseProvider } from '../db/index.js';
import { setPublicCacheHeaders } from '../utils/cacheHeaders.js';
import { readCache } from '../utils/readCache.js';
import { syncHomepageCraftedVideoToVisualMedia } from './visualMediaController.js';

export async function getContent(req: Request, res: Response) {
  try {
    let { page } = req.params;
    if (page === 'home') page = 'homepage';
    const { section, fresh } = req.query;
    if (fresh === '1') {
      readCache.invalidatePrefix(`content:${page}:`);
    }
    const db = await getDatabaseProvider();
    const items = await db.getContent(page, section as string);
    const defaultSection = items.find((i) => i.section === (section || 'default'));
    const content = defaultSection || (items.length > 0 ? items[0] : null);
    setPublicCacheHeaders(req, res, 300, 300);
    return res.json({ content, items });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch content' });
  }
}

export async function upsertContent(req: Request, res: Response) {
  try {
    let { page } = req.params;
    if (page === 'home') page = 'homepage';
    const { section = 'default', data } = req.body;

    // IMMUTABLE LEGAL POLICIES PROTECTION:
    // Neither the Admin Dashboard nor any API request can alter the Privacy Policy or Terms of Service
    const protectedPages = ['privacy-policy', 'terms-of-service', 'legal-privacy-policy', 'legal-terms-of-service'];
    if (protectedPages.includes(page)) {
      return res.status(403).json({
        error: 'Forbidden: Legal policy documents (Privacy Policy and Terms of Service) are protected, immutable legal content and cannot be modified.',
      });
    }

    const db = await getDatabaseProvider();
    const adminEmail = (req as any).admin?.email || 'admin@zimorworld.com';
    const existingItems =
      page === 'homepage' && section === 'default' && data?.craftedInIndia?.videoUrl
        ? await db.getContent(page, section)
        : [];
    const previousData =
      existingItems.length > 0 && existingItems[0]?.data
        ? (existingItems[0].data as Record<string, any>)
        : null;

    const updated = await db.upsertContent(page, section, data);

    if (page === 'homepage' && section === 'default' && typeof data?.craftedInIndia?.videoUrl === 'string') {
      try {
        await syncHomepageCraftedVideoToVisualMedia(db, data.craftedInIndia.videoUrl, adminEmail);
      } catch (syncErr) {
        if (previousData) {
          await db.upsertContent(page, section, previousData).catch(() => {});
        }
        readCache.invalidatePrefix(`content:${page}:`);
        throw syncErr;
      }
    }

    readCache.invalidatePrefix(`content:${page}:`);
    return res.json({ content: updated });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to update content' });
  }
}
