import { Request, Response } from 'express';
import { getDatabaseProvider } from '../db/index.js';
import { AuthenticatedRequest } from '../middleware/auth.js';
import {
  ProfessionCardConfig,
  ProfessionCardId,
  ShopByProfessionAdminState,
  ShopByProfessionData,
} from '../types/index.js';
import { setPublicCacheHeaders } from '../utils/cacheHeaders.js';
import { isAllowedStorefrontMediaUrl, toPublicMediaUrl } from '../utils/mediaUrl.js';
import { readCache } from '../utils/readCache.js';

const PROFESSION_PAGE = 'shop_by_profession';
const PROFESSION_SECTION = 'cards';
const ALLOWED_CARD_IDS: ProfessionCardId[] = ['everyday', 'work', 'travel'];

const DEFAULT_PROFESSION_CARDS: Record<ProfessionCardId, ProfessionCardConfig> = {
  everyday: {
    id: 'everyday',
    name: 'EVERYDAY',
    subtitle: 'For the everyday.',
    description: '',
    silhouette: 'The Classic Shoulder Bag',
    linkText: 'Explore',
    href: '/shop?section=everyday#everyday',
    desktopImage: '/media/image/v1794917846/zimor/lifestyle/brandgirl3.webp',
    desktopPublicId: 'zimor/lifestyle/brandgirl3',
    mobileImage: '',
    objectPosition: '50% 50%',
    alt: 'EVERYDAY — For the everyday. The Classic Shoulder Bag',
    order: 1,
  },
  work: {
    id: 'work',
    name: 'WORK',
    subtitle: 'For what lies ahead.',
    description: '',
    silhouette: 'The Rabota & Delo Totes',
    linkText: 'Explore',
    href: '/shop?section=work#work',
    desktopImage: '/media/image/v1794917850/zimor/about/image.webp',
    desktopPublicId: 'zimor/about/image',
    mobileImage: '',
    objectPosition: '50% 50%',
    alt: 'WORK — For what lies ahead. The Rabota & Delo Totes',
    order: 2,
  },
  travel: {
    id: 'travel',
    name: 'TRAVEL',
    subtitle: 'For places beyond.',
    description: '',
    silhouette: 'The Rabota & Delo Totes',
    linkText: 'Explore',
    href: '/shop?section=travel#travel',
    desktopImage: '/media/image/v1794917845/zimor/lifestyle/brandgirl2.webp',
    desktopPublicId: 'zimor/lifestyle/brandgirl2',
    mobileImage: '',
    objectPosition: '50% 50%',
    alt: 'TRAVEL — For places beyond. The Rabota & Delo Totes',
    order: 3,
  },
};

function sanitizeMediaUrl(rawUrl: unknown, fieldLabel: string): string {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (!isAllowedStorefrontMediaUrl(trimmed)) {
    throw new Error(`${fieldLabel} must reference a trusted Cloudinary or /media asset URL.`);
  }
  return toPublicMediaUrl(trimmed, trimmed);
}

function sanitizeObjectPosition(rawPos: unknown, fallback = '50% 50%'): string {
  if (typeof rawPos !== 'string') return fallback;
  const trimmed = rawPos.trim();
  if (!trimmed) return fallback;
  if (
    /^(\d{1,3}%\s+\d{1,3}%|center|top|bottom|left|right)(\s+(center|top|bottom|left|right))?$/i.test(
      trimmed
    )
  ) {
    return trimmed;
  }
  return fallback;
}

function sanitizeOptionalDim(rawVal: unknown): number | undefined {
  const num = Number(rawVal);
  if (!Number.isFinite(num) || num <= 0) return undefined;
  return Math.round(num);
}

function sanitizeHref(rawHref: unknown, fallback: string): string {
  if (typeof rawHref !== 'string') return fallback;
  const trimmed = rawHref.trim();
  if (!trimmed || !trimmed.startsWith('/')) return fallback;
  return trimmed.slice(0, 200);
}

function sanitizeCard(
  base: ProfessionCardConfig,
  override?: Partial<ProfessionCardConfig> | null,
  actor?: string
): ProfessionCardConfig {
  if (!override || typeof override !== 'object') {
    return { ...base };
  }

  const desktopImage =
    override.desktopImage !== undefined
      ? sanitizeMediaUrl(override.desktopImage, `${base.name} desktop background image`)
      : base.desktopImage;

  const mobileImage =
    override.mobileImage !== undefined
      ? sanitizeMediaUrl(override.mobileImage, `${base.name} mobile background image`)
      : base.mobileImage;

  const nextName =
    typeof override.name === 'string' && override.name.trim()
      ? override.name.trim().slice(0, 60)
      : base.name;

  const nextSubtitle =
    typeof override.subtitle === 'string'
      ? override.subtitle.trim().slice(0, 120)
      : base.subtitle;

  return {
    ...base,
    id: base.id,
    order: base.order,
    href: sanitizeHref(override.href, base.href),
    name: nextName,
    subtitle: nextSubtitle,
    description:
      typeof override.description === 'string'
        ? override.description.trim().slice(0, 280)
        : base.description,
    silhouette:
      typeof override.silhouette === 'string'
        ? override.silhouette.trim().slice(0, 120)
        : base.silhouette,
    linkText:
      typeof override.linkText === 'string' && override.linkText.trim()
        ? override.linkText.trim().slice(0, 40)
        : base.linkText,
    desktopImage,
    desktopPublicId: desktopImage
      ? typeof override.desktopPublicId === 'string'
        ? override.desktopPublicId.trim().slice(0, 240)
        : base.desktopPublicId
      : undefined,
    desktopWidth: desktopImage
      ? sanitizeOptionalDim(override.desktopWidth) ?? base.desktopWidth
      : undefined,
    desktopHeight: desktopImage
      ? sanitizeOptionalDim(override.desktopHeight) ?? base.desktopHeight
      : undefined,
    mobileImage,
    mobilePublicId: mobileImage
      ? typeof override.mobilePublicId === 'string'
        ? override.mobilePublicId.trim().slice(0, 240)
        : base.mobilePublicId
      : undefined,
    mobileWidth: mobileImage
      ? sanitizeOptionalDim(override.mobileWidth) ?? base.mobileWidth
      : undefined,
    mobileHeight: mobileImage
      ? sanitizeOptionalDim(override.mobileHeight) ?? base.mobileHeight
      : undefined,
    objectPosition: sanitizeObjectPosition(override.objectPosition, base.objectPosition),
    alt:
      typeof override.alt === 'string' && override.alt.trim()
        ? override.alt.trim().slice(0, 240)
        : `${nextName} — ${nextSubtitle || base.subtitle}`,
    updatedAt: typeof override.updatedAt === 'string' ? override.updatedAt : base.updatedAt,
    updatedBy: typeof override.updatedBy === 'string' ? override.updatedBy : actor || base.updatedBy,
  };
}

/**
 * Hydrates initial baseline from current published homepage lifestyle cards & media
 * when shop_by_profession hasn't been customized yet, preserving existing storefront content.
 */
async function buildBaseProfessionCards(): Promise<Record<ProfessionCardId, ProfessionCardConfig>> {
  const base: Record<ProfessionCardId, ProfessionCardConfig> = {
    everyday: { ...DEFAULT_PROFESSION_CARDS.everyday },
    work: { ...DEFAULT_PROFESSION_CARDS.work },
    travel: { ...DEFAULT_PROFESSION_CARDS.travel },
  };

  try {
    const db = getDatabaseProvider();
    const homepageContents = await db.getContent('homepage');
    const lifestyleSec = homepageContents.find((c) => c.section === 'lifestyle')?.data as
      | Record<string, any>
      | undefined;
    const mediaSec = homepageContents.find((c) => c.section === 'media')?.data as
      | Record<string, any>
      | undefined;

    for (const cardId of ALLOWED_CARD_IDS) {
      const existingCard = Array.isArray(lifestyleSec?.cards)
        ? lifestyleSec.cards.find((c: any) => c?.id === cardId)
        : undefined;
      const existingMedia = mediaSec?.[`lifestyle_${cardId}`];
      const rawImg = existingCard?.editorialImage || existingMedia?.url || '';

      let desktopImage = base[cardId].desktopImage;
      if (rawImg && isAllowedStorefrontMediaUrl(rawImg)) {
        desktopImage = toPublicMediaUrl(rawImg, rawImg);
      }

      base[cardId] = sanitizeCard(base[cardId], {
        name: existingCard?.name || base[cardId].name,
        subtitle: existingCard?.subtitle || base[cardId].subtitle,
        silhouette: existingCard?.silhouette || base[cardId].silhouette,
        href: existingCard?.href || base[cardId].href,
        desktopImage,
        desktopPublicId: existingMedia?.publicId || base[cardId].desktopPublicId,
        alt: existingMedia?.alt || base[cardId].alt,
      });
    }
  } catch (err) {
    console.warn('Could not hydrate existing homepage lifestyle defaults for shop_by_profession:', err);
  }

  return base;
}

function mergeCardsWithBase(
  baseMap: Record<ProfessionCardId, ProfessionCardConfig>,
  stored?: Partial<ShopByProfessionData> | null,
  actor?: string
): ShopByProfessionData {
  const storedCards = Array.isArray(stored?.cards) ? stored!.cards : [];
  const mergedCards: ProfessionCardConfig[] = ALLOWED_CARD_IDS.map((cardId) => {
    const found = storedCards.find((c) => c?.id === cardId);
    return sanitizeCard(baseMap[cardId], found, actor);
  });

  return {
    cards: mergedCards,
    updatedAt: stored?.updatedAt,
    updatedBy: stored?.updatedBy,
  };
}

function stableFingerprint(data: ShopByProfessionData): string {
  const ordered = ALLOWED_CARD_IDS.map((id) => {
    const c = data.cards.find((item) => item.id === id);
    return {
      id,
      name: c?.name || '',
      subtitle: c?.subtitle || '',
      description: c?.description || '',
      silhouette: c?.silhouette || '',
      linkText: c?.linkText || '',
      href: c?.href || '',
      desktopImage: c?.desktopImage || '',
      mobileImage: c?.mobileImage || '',
      objectPosition: c?.objectPosition || '50% 50%',
      alt: c?.alt || '',
    };
  });
  return JSON.stringify(ordered);
}

async function readProfessionState(persistIfMissing = false): Promise<{
  published: ShopByProfessionData;
  draft: ShopByProfessionData;
  previousPublished: ShopByProfessionData | null;
  baseMap: Record<ProfessionCardId, ProfessionCardConfig>;
}> {
  const db = getDatabaseProvider();
  const contents = await db.getContent(PROFESSION_PAGE, PROFESSION_SECTION);
  const record = contents.find((c) => c.section === PROFESSION_SECTION);
  const rawData = (record?.data || {}) as Record<string, any>;

  const baseMap =
    !record || !rawData.published
      ? await buildBaseProfessionCards()
      : {
          everyday: { ...DEFAULT_PROFESSION_CARDS.everyday },
          work: { ...DEFAULT_PROFESSION_CARDS.work },
          travel: { ...DEFAULT_PROFESSION_CARDS.travel },
        };

  const published = mergeCardsWithBase(baseMap, rawData.published);
  const draft = rawData.draft
    ? mergeCardsWithBase(baseMap, rawData.draft)
    : mergeCardsWithBase(baseMap, published);
  const previousPublished = rawData.previousPublished
    ? mergeCardsWithBase(baseMap, rawData.previousPublished)
    : null;

  // Materialize baseline only during explicit write operations, never during GET traffic
  if (persistIfMissing && (!record || !rawData.published)) {
    const migratedAt = new Date().toISOString();
    published.updatedAt = published.updatedAt || migratedAt;
    published.updatedBy = published.updatedBy || 'system-migration';
    draft.updatedAt = draft.updatedAt || migratedAt;
    draft.updatedBy = draft.updatedBy || 'system-migration';
    try {
      await db.upsertContent(PROFESSION_PAGE, PROFESSION_SECTION, {
        published,
        draft,
        previousPublished,
        updatedAt: migratedAt,
        updatedBy: 'system-migration',
      });
      readCache.invalidatePrefix(`content:${PROFESSION_PAGE}:`);
    } catch (migrationErr) {
      console.warn('Could not persist initial shop_by_profession baseline:', migrationErr);
    }
  }

  return { published, draft, previousPublished, baseMap };
}

function buildAdminResponse(state: {
  published: ShopByProfessionData;
  draft: ShopByProfessionData;
  previousPublished: ShopByProfessionData | null;
}): ShopByProfessionAdminState {
  const hasDraftChanges =
    stableFingerprint(state.published) !== stableFingerprint(state.draft);
  return {
    published: state.published,
    draft: state.draft,
    hasDraftChanges,
    canRestorePrevious: Boolean(state.previousPublished),
    publishedAt: state.published.updatedAt,
    publishedBy: state.published.updatedBy,
    draftUpdatedAt: state.draft.updatedAt,
    draftUpdatedBy: state.draft.updatedBy,
  };
}

export async function getPublishedProfessionCardsData(): Promise<{
  published: ShopByProfessionData;
  cards: ProfessionCardConfig[];
  updatedAt: string | null;
}> {
  const { published } = await readProfessionState(false);
  return {
    published,
    cards: published.cards,
    updatedAt: published.updatedAt || null,
  };
}

/**
 * GET /api/visual-media/profession
 * Public endpoint returning published Everyday, Work, and Travel profession cards for Homepage SSR/client.
 */
export async function getPublishedProfessionCards(req: Request, res: Response) {
  try {
    if (req.query.fresh === '1') {
      readCache.invalidatePrefix(`content:${PROFESSION_PAGE}:`);
    }
    const payload = await getPublishedProfessionCardsData();
    setPublicCacheHeaders(req, res, 300, 300);
    res.json(payload);
  } catch (err) {
    console.error('Error loading published Shop by Profession cards:', err);
    res.status(500).json({ error: 'Failed to load Shop by Profession cards' });
  }
}

/**
 * GET /api/visual-media/profession/admin
 * Protected admin endpoint returning published + draft states without shared caching.
 */
export async function getAdminProfessionCards(_req: AuthenticatedRequest, res: Response) {
  try {
    res.setHeader('Cache-Control', 'private, no-store');
    const state = await readProfessionState();
    res.json(buildAdminResponse(state));
  } catch (err) {
    console.error('Error loading admin Shop by Profession state:', err);
    res.status(500).json({ error: 'Failed to load admin Shop by Profession configuration' });
  }
}

/**
 * PUT /api/visual-media/profession/draft
 * Persists staged draft changes for Everyday, Work, and Travel cards without modifying live storefront.
 */
export async function saveProfessionCardsDraft(req: AuthenticatedRequest, res: Response) {
  try {
    res.setHeader('Cache-Control', 'private, no-store');
    const incomingCards = req.body?.cards;
    if (!Array.isArray(incomingCards)) {
      return res.status(400).json({ error: 'Request body must include a cards array.' });
    }

    const adminEmail = req.admin?.email || 'admin';
    const now = new Date().toISOString();
    const { published, previousPublished, baseMap } = await readProfessionState();

    const sanitizedDraft = mergeCardsWithBase(
      baseMap,
      {
        cards: incomingCards,
        updatedAt: now,
        updatedBy: adminEmail,
      },
      adminEmail
    );
    sanitizedDraft.updatedAt = now;
    sanitizedDraft.updatedBy = adminEmail;

    const db = getDatabaseProvider();
    await db.upsertContent(PROFESSION_PAGE, PROFESSION_SECTION, {
      published,
      draft: sanitizedDraft,
      previousPublished,
      updatedAt: now,
      updatedBy: adminEmail,
    });

    readCache.invalidatePrefix(`content:${PROFESSION_PAGE}:`);

    res.json(
      buildAdminResponse({
        published,
        draft: sanitizedDraft,
        previousPublished,
      })
    );
  } catch (err: any) {
    const message = err instanceof Error ? err.message : 'Failed to save Shop by Profession draft';
    const status = message.includes('must reference a trusted') ? 400 : 500;
    console.error('Error saving Shop by Profession draft:', err);
    res.status(status).json({ error: message });
  }
}

/**
 * POST /api/visual-media/profession/publish
 * Atomically publishes staged Everyday, Work, and Travel cards to live Homepage storefront
 * and invalidates backend readCache (Next.js proxy handles revalidatePath('/')).
 */
export async function publishProfessionCards(req: AuthenticatedRequest, res: Response) {
  try {
    res.setHeader('Cache-Control', 'private, no-store');
    const adminEmail = req.admin?.email || 'admin';
    const now = new Date().toISOString();
    const { published: currentPublished, draft: currentDraft, baseMap } =
      await readProfessionState();

    const sourceCards = Array.isArray(req.body?.cards) ? req.body.cards : currentDraft.cards;

    const nextPublished = mergeCardsWithBase(
      baseMap,
      {
        cards: sourceCards,
        updatedAt: now,
        updatedBy: adminEmail,
      },
      adminEmail
    );
    nextPublished.updatedAt = now;
    nextPublished.updatedBy = adminEmail;

    const nextDraft = mergeCardsWithBase(
      baseMap,
      {
        cards: nextPublished.cards,
        updatedAt: now,
        updatedBy: adminEmail,
      },
      adminEmail
    );
    nextDraft.updatedAt = now;
    nextDraft.updatedBy = adminEmail;

    const db = getDatabaseProvider();
    await db.upsertContent(PROFESSION_PAGE, PROFESSION_SECTION, {
      published: nextPublished,
      draft: nextDraft,
      previousPublished: currentPublished,
      updatedAt: now,
      updatedBy: adminEmail,
    });

    readCache.invalidatePrefix(`content:${PROFESSION_PAGE}:`);

    res.json(
      buildAdminResponse({
        published: nextPublished,
        draft: nextDraft,
        previousPublished: currentPublished,
      })
    );
  } catch (err: any) {
    const message = err instanceof Error ? err.message : 'Failed to publish Shop by Profession cards';
    const status = message.includes('must reference a trusted') ? 400 : 500;
    console.error('Error publishing Shop by Profession cards:', err);
    res.status(status).json({ error: message });
  }
}

/**
 * POST /api/visual-media/profession/restore
 * Supports 'discard-draft', 'previous-published', or 'defaults'.
 */
export async function restoreProfessionCards(req: AuthenticatedRequest, res: Response) {
  try {
    res.setHeader('Cache-Control', 'private, no-store');
    const mode = req.body?.mode as 'discard-draft' | 'previous-published' | 'defaults' | undefined;
    const publishNow = Boolean(req.body?.publishNow);
    const adminEmail = req.admin?.email || 'admin';
    const now = new Date().toISOString();

    const { published, previousPublished, baseMap } = await readProfessionState();
    const db = getDatabaseProvider();

    if (mode === 'previous-published') {
      if (!previousPublished) {
        return res
          .status(400)
          .json({ error: 'No previously published Shop by Profession snapshot is available.' });
      }
      const restoredPublished = mergeCardsWithBase(baseMap, previousPublished, adminEmail);
      restoredPublished.updatedAt = now;
      restoredPublished.updatedBy = adminEmail;

      const restoredDraft = mergeCardsWithBase(baseMap, restoredPublished, adminEmail);
      restoredDraft.updatedAt = now;
      restoredDraft.updatedBy = adminEmail;

      await db.upsertContent(PROFESSION_PAGE, PROFESSION_SECTION, {
        published: restoredPublished,
        draft: restoredDraft,
        previousPublished: published,
        updatedAt: now,
        updatedBy: adminEmail,
      });
      readCache.invalidatePrefix(`content:${PROFESSION_PAGE}:`);

      return res.json(
        buildAdminResponse({
          published: restoredPublished,
          draft: restoredDraft,
          previousPublished: published,
        })
      );
    }

    if (mode === 'defaults') {
      const resetData: ShopByProfessionData = {
        cards: ALLOWED_CARD_IDS.map((id) => ({ ...DEFAULT_PROFESSION_CARDS[id] })),
        updatedAt: now,
        updatedBy: adminEmail,
      };
      const nextPublished = publishNow ? resetData : published;
      const nextPrevious = publishNow ? published : previousPublished;

      await db.upsertContent(PROFESSION_PAGE, PROFESSION_SECTION, {
        published: nextPublished,
        draft: resetData,
        previousPublished: nextPrevious,
        updatedAt: now,
        updatedBy: adminEmail,
      });
      readCache.invalidatePrefix(`content:${PROFESSION_PAGE}:`);

      return res.json(
        buildAdminResponse({
          published: nextPublished,
          draft: resetData,
          previousPublished: nextPrevious,
        })
      );
    }

    // Default: 'discard-draft'
    const resetDraft = mergeCardsWithBase(baseMap, published, adminEmail);
    resetDraft.updatedAt = now;
    resetDraft.updatedBy = adminEmail;

    await db.upsertContent(PROFESSION_PAGE, PROFESSION_SECTION, {
      published,
      draft: resetDraft,
      previousPublished,
      updatedAt: now,
      updatedBy: adminEmail,
    });
    readCache.invalidatePrefix(`content:${PROFESSION_PAGE}:`);

    return res.json(
      buildAdminResponse({
        published,
        draft: resetDraft,
        previousPublished,
      })
    );
  } catch (err) {
    console.error('Error restoring Shop by Profession cards:', err);
    res.status(500).json({ error: 'Failed to restore Shop by Profession cards' });
  }
}

/**
 * PUT /api/visual-media/profession/:cardId
 * Updates and publishes a single Shop by Profession card ('everyday' | 'work' | 'travel') independently,
 * preserving the other two cards cleanly without modifying unrelated sections.
 */
export async function updateAndPublishProfessionCard(req: AuthenticatedRequest, res: Response) {
  try {
    res.setHeader('Cache-Control', 'private, no-store');
    const cardId = req.params.cardId as ProfessionCardId;
    if (!ALLOWED_CARD_IDS.includes(cardId)) {
      return res.status(400).json({ error: `Unknown profession card "${cardId}". Must be everyday, work, or travel.` });
    }

    const adminEmail = req.admin?.email || 'admin';
    const now = new Date().toISOString();
    const { published: currentPublished, baseMap } = await readProfessionState();
    const db = getDatabaseProvider();

    const existingCard =
      currentPublished.cards.find((c) => c.id === cardId) || baseMap[cardId];

    // Record newly uploaded Cloudinary assets in MediaItem library if provided
    const body = req.body || {};
    for (const variant of ['desktop', 'mobile'] as const) {
      const urlVal = variant === 'desktop' ? body.desktopImage : body.mobileImage;
      const publicIdVal = variant === 'desktop' ? body.desktopPublicId : body.mobilePublicId;
      const widthVal = variant === 'desktop' ? body.desktopWidth : body.mobileWidth;
      const heightVal = variant === 'desktop' ? body.desktopHeight : body.mobileHeight;
      const prevPublicId = variant === 'desktop' ? existingCard.desktopPublicId : existingCard.mobilePublicId;
      if (urlVal && publicIdVal && publicIdVal !== prevPublicId && isAllowedStorefrontMediaUrl(urlVal)) {
        const cleanExt = body.format ? `.${String(body.format).replace(/^\./, '')}` : '.webp';
        const filename = `profession-${cardId}-${variant}-${Date.now()}${cleanExt}`;
        await db
          .createMediaItem({
            filename,
            originalName: filename,
            url: toPublicMediaUrl(urlVal, urlVal),
            publicId: String(publicIdVal),
            mimeType: cleanExt === '.png' ? 'image/png' : cleanExt === '.jpg' || cleanExt === '.jpeg' ? 'image/jpeg' : 'image/webp',
            size: typeof body.size === 'number' ? body.size : 0,
            width: typeof widthVal === 'number' ? widthVal : undefined,
            height: typeof heightVal === 'number' ? heightVal : undefined,
            alt: typeof body.alt === 'string' && body.alt.trim() ? body.alt.trim() : existingCard.alt,
            folder: 'zimor/profession',
          })
          .catch((e) => console.error('[PROFESSION MEDIA ITEM RECORD ERROR]:', e));
      }
    }

    const updatedCard = sanitizeCard(
      existingCard,
      {
        ...body,
        updatedAt: now,
        updatedBy: adminEmail,
      },
      adminEmail
    );
    updatedCard.updatedAt = now;
    updatedCard.updatedBy = adminEmail;

    const nextCards = currentPublished.cards.map((c) =>
      c.id === cardId ? updatedCard : c
    );

    const nextPublished: ShopByProfessionData = {
      cards: nextCards,
      updatedAt: now,
      updatedBy: adminEmail,
    };

    const nextDraft: ShopByProfessionData = {
      cards: nextCards,
      updatedAt: now,
      updatedBy: adminEmail,
    };

    await db.upsertContent(PROFESSION_PAGE, PROFESSION_SECTION, {
      published: nextPublished,
      draft: nextDraft,
      previousPublished: currentPublished,
      updatedAt: now,
      updatedBy: adminEmail,
    });

    readCache.invalidatePrefix(`content:${PROFESSION_PAGE}:`);

    return res.json({
      success: true,
      card: updatedCard,
      ...buildAdminResponse({
        published: nextPublished,
        draft: nextDraft,
        previousPublished: currentPublished,
      }),
    });
  } catch (err: any) {
    const message = err instanceof Error ? err.message : 'Failed to update Shop by Profession card';
    const status = message.includes('must reference a trusted') ? 400 : 500;
    console.error('Error updating single Shop by Profession card:', err);
    return res.status(status).json({ error: message });
  }
}

/**
 * POST /api/visual-media/profession/:cardId/reset
 * Resets a single Shop by Profession card ('everyday' | 'work' | 'travel') back to its default configuration.
 */
export async function resetSingleProfessionCard(req: AuthenticatedRequest, res: Response) {
  try {
    res.setHeader('Cache-Control', 'private, no-store');
    const cardId = req.params.cardId as ProfessionCardId;
    if (!ALLOWED_CARD_IDS.includes(cardId)) {
      return res.status(400).json({ error: `Unknown profession card "${cardId}".` });
    }

    const adminEmail = req.admin?.email || 'admin';
    const now = new Date().toISOString();
    const { published: currentPublished } = await readProfessionState();
    const db = getDatabaseProvider();

    const resetCard: ProfessionCardConfig = {
      ...DEFAULT_PROFESSION_CARDS[cardId],
      updatedAt: now,
      updatedBy: 'Factory Default Reset',
    };

    const nextCards = currentPublished.cards.map((c) =>
      c.id === cardId ? resetCard : c
    );

    const nextPublished: ShopByProfessionData = {
      cards: nextCards,
      updatedAt: now,
      updatedBy: adminEmail,
    };

    const nextDraft: ShopByProfessionData = {
      cards: nextCards,
      updatedAt: now,
      updatedBy: adminEmail,
    };

    await db.upsertContent(PROFESSION_PAGE, PROFESSION_SECTION, {
      published: nextPublished,
      draft: nextDraft,
      previousPublished: currentPublished,
      updatedAt: now,
      updatedBy: adminEmail,
    });

    readCache.invalidatePrefix(`content:${PROFESSION_PAGE}:`);

    return res.json({
      success: true,
      card: resetCard,
      ...buildAdminResponse({
        published: nextPublished,
        draft: nextDraft,
        previousPublished: currentPublished,
      }),
    });
  } catch (err) {
    console.error('Error resetting single Shop by Profession card:', err);
    return res.status(500).json({ error: 'Failed to reset Shop by Profession card' });
  }
}
