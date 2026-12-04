'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FolderOpen, Trash2 } from 'lucide-react';
import { useAdminTheme } from '@/context/AdminThemeContext';
import { LifestyleDiscovery } from '@/components/home/LifestyleDiscovery';
import { apiFetch } from '@/lib/api';
import { uploadDirectToCloudinary } from '@/lib/cloudinaryDirectUpload';
import { toPublicMediaUrl } from '@/lib/cloudinaryUrl';
import { PROFESSION_UPLOAD_SPECS } from '@/lib/adminMediaSpecs';
import { prepareImageForUpload } from '@/lib/imageUploadOptimizer';
import { AdminUploadGuidelines } from '@/components/admin/AdminUploadGuidelines';
import {
  DesktopMobileToggle,
  DeviceViewportPreviewFrame,
  MediaLibraryPickerModal,
  VisualMediaActionBar,
  VisualMediaDropzone,
  VisualMediaNotification,
  type PreviewViewportMode,
  type VisualMediaNotice,
} from '@/components/admin/VisualMediaShared';
import type {
  MediaItem,
  ProfessionCardConfig,
  ProfessionCardId,
  ShopByProfessionAdminState,
} from '@/types';

interface StagedVariantFile {
  file: File;
  previewUrl: string;
  dimensions?: { width: number; height: number };
}

type VariantKey = `${ProfessionCardId}:${'desktop' | 'mobile'}`;

const CARD_ORDER: ProfessionCardId[] = ['everyday', 'work', 'travel'];

const CARD_LABELS: Record<ProfessionCardId, { number: string; short: string; title: string; subtitle: string }> = {
  everyday: {
    number: '01',
    short: 'Everyday',
    title: 'Everyday Profession Card',
    subtitle: 'First editorial card inside Shop by Lifestyle on the Homepage.',
  },
  work: {
    number: '02',
    short: 'Work',
    title: 'Work Profession Card',
    subtitle: 'Second editorial card inside Shop by Lifestyle on the Homepage.',
  },
  travel: {
    number: '03',
    short: 'Travel',
    title: 'Travel Profession Card',
    subtitle: 'Third editorial card inside Shop by Lifestyle on the Homepage.',
  },
};

function resolvePreviewUrl(url?: string): string {
  if (!url) return '';
  return toPublicMediaUrl(url, { fallback: url });
}

function isCardModified(published?: ProfessionCardConfig, current?: ProfessionCardConfig): boolean {
  if (!published || !current) return false;
  return (
    (published.name || '') !== (current.name || '') ||
    (published.subtitle || '') !== (current.subtitle || '') ||
    (published.description || '') !== (current.description || '') ||
    (published.silhouette || '') !== (current.silhouette || '') ||
    (published.linkText || 'Explore') !== (current.linkText || 'Explore') ||
    (published.alt || '') !== (current.alt || '') ||
    (published.desktopImage || '') !== (current.desktopImage || '') ||
    (published.mobileImage || '') !== (current.mobileImage || '') ||
    (published.objectPosition || '50% 50%') !== (current.objectPosition || '50% 50%')
  );
}

export function ShopByProfessionManager() {
  const { isDark } = useAdminTheme();

  const [publishedMap, setPublishedMap] = useState<Record<ProfessionCardId, ProfessionCardConfig> | null>(null);
  const [draftMap, setDraftMap] = useState<Record<ProfessionCardId, ProfessionCardConfig> | null>(null);
  const [selectedCardId, setSelectedCardId] = useState<ProfessionCardId>('everyday');
  const [viewportModes, setViewportModes] = useState<Record<ProfessionCardId, PreviewViewportMode>>({
    everyday: 'desktop',
    work: 'desktop',
    travel: 'desktop',
  });
  const [editVariant, setEditVariant] = useState<'desktop' | 'mobile'>('desktop');

  const [stagedFiles, setStagedFiles] = useState<Partial<Record<VariantKey, StagedVariantFile>>>({});
  const [draggingVariant, setDraggingVariant] = useState<VariantKey | null>(null);
  const [publishingCard, setPublishingCard] = useState<ProfessionCardId | null>(null);
  const [resettingCard, setResettingCard] = useState<ProfessionCardId | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [libraryTargetVariant, setLibraryTargetVariant] = useState<'desktop' | 'mobile' | null>(null);
  const [notification, setNotification] = useState<VisualMediaNotice | null>(null);

  const fileInputRefs = useRef<Partial<Record<VariantKey, HTMLInputElement | null>>>({});
  const selectionSeqRef = useRef<Partial<Record<VariantKey, number>>>({});
  const stagedFilesRef = useRef(stagedFiles);
  stagedFilesRef.current = stagedFiles;

  useEffect(() => {
    return () => {
      Object.values(stagedFilesRef.current).forEach((entry) => {
        if (entry?.previewUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(entry.previewUrl);
        }
      });
    };
  }, []);

  const cardSurface = isDark
    ? 'bg-[#191715] border-[#2B2723]'
    : 'bg-white border-[#EAE5DC] shadow-xs';

  const fetchProfessionCards = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/visual-media/profession/admin', { cache: 'no-store' });
      const data: ShopByProfessionAdminState = await res.json().catch(() => ({} as any));
      if (!res.ok) {
        throw new Error((data as any)?.error || `Failed to load Shop by Profession (${res.status})`);
      }

      const cardsList = Array.isArray(data?.published?.cards) ? data.published.cards : [];
      const nextMap = {} as Record<ProfessionCardId, ProfessionCardConfig>;
      for (const id of CARD_ORDER) {
        const match = cardsList.find((c) => c.id === id);
        if (match) nextMap[id] = match;
      }

      setPublishedMap(nextMap);
      setDraftMap(nextMap);
    } catch (err: any) {
      setNotification({
        type: 'error',
        text: err?.message || 'Unable to load Shop by Profession cards.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProfessionCards();
  }, [fetchProfessionCards]);

  const activeViewportMode = viewportModes[selectedCardId] || 'desktop';
  const activeUploadVariant: 'desktop' | 'mobile' = editVariant;
  const publishedCard = publishedMap?.[selectedCardId];
  const draftCard = draftMap?.[selectedCardId];
  const stagedDesktop = stagedFiles[`${selectedCardId}:desktop`];
  const stagedMobile = stagedFiles[`${selectedCardId}:mobile`];
  const activeStaged = stagedFiles[`${selectedCardId}:${activeUploadVariant}`];
  const meta = CARD_LABELS[selectedCardId];

  const hasTextOrImageEdits = isCardModified(publishedCard, draftCard);
  const hasStagedForCard = Boolean(stagedDesktop || stagedMobile);
  const canPublish = hasTextOrImageEdits || hasStagedForCard;

  const previewCardsWithStaged = useMemo(() => {
    return CARD_ORDER.map((id) => {
      const baseCard = draftMap?.[id];
      if (!baseCard) return null;
      const dStaged = stagedFiles[`${id}:desktop`]?.previewUrl;
      const mStaged = stagedFiles[`${id}:mobile`]?.previewUrl;
      return {
        ...baseCard,
        desktopImage: dStaged || baseCard.desktopImage,
        mobileImage: mStaged || baseCard.mobileImage,
      };
    }).filter((c): c is ProfessionCardConfig => Boolean(c));
  }, [draftMap, stagedFiles]);

  const updateDraftCard = (cardId: ProfessionCardId, patch: Partial<ProfessionCardConfig>) => {
    setDraftMap((curr) => {
      if (!curr || !curr[cardId]) return curr;
      return {
        ...curr,
        [cardId]: {
          ...curr[cardId],
          ...patch,
        },
      };
    });
  };

  const clearStagedVariant = (key: VariantKey) => {
    setStagedFiles((curr) => {
      const target = curr[key];
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      const next = { ...curr };
      delete next[key];
      return next;
    });
    const inputEl = fileInputRefs.current[key];
    if (inputEl) inputEl.value = '';
  };

  const handleStageFile = async (cardId: ProfessionCardId, variant: 'desktop' | 'mobile', file: File) => {
    const ext = file.name.toLowerCase();
    const isImage =
      file.type.startsWith('image/') || /\.(webp|png|jpe?g)$/i.test(ext);
    const vKey: VariantKey = `${cardId}:${variant}`;
    const seq = (selectionSeqRef.current[vKey] || 0) + 1;
    selectionSeqRef.current[vKey] = seq;
    if (!isImage) {
      if (fileInputRefs.current[vKey]) {
        fileInputRefs.current[vKey]!.value = '';
      }
      setNotification({
        type: 'warning',
        text: 'Please choose a valid WebP, PNG, or JPG image file.',
      });
      return;
    }

    let finalFile = file;
    let detectedDims: { width: number; height: number } | undefined;
    try {
      const prepared = await prepareImageForUpload(file, PROFESSION_UPLOAD_SPECS[variant]);
      if (selectionSeqRef.current[vKey] !== seq) return;
      finalFile = prepared.file;
      if (prepared.width && prepared.height) {
        detectedDims = { width: prepared.width, height: prepared.height };
      }
    } catch (optErr: any) {
      if (selectionSeqRef.current[vKey] !== seq) return;
      if (fileInputRefs.current[vKey]) {
        fileInputRefs.current[vKey]!.value = '';
      }
      setNotification({
        type: 'warning',
        text: optErr?.message || 'Unable to process selected image.',
      });
      return;
    }
    if (selectionSeqRef.current[vKey] !== seq) return;

    const previewUrl = URL.createObjectURL(finalFile);
    setStagedFiles((curr) => {
      if (curr[vKey]?.previewUrl?.startsWith('blob:')) {
        URL.revokeObjectURL(curr[vKey]!.previewUrl);
      }
      return {
        ...curr,
        [vKey]: { file: finalFile, previewUrl, dimensions: detectedDims },
      };
    });
    setNotification(null);
  };

  const handleDiscardCard = (cardId: ProfessionCardId) => {
    clearStagedVariant(`${cardId}:desktop`);
    clearStagedVariant(`${cardId}:mobile`);
    if (publishedMap?.[cardId]) {
      setDraftMap((curr) => (curr ? { ...curr, [cardId]: publishedMap[cardId] } : curr));
    }
    setNotification(null);
  };

  const handleSaveAndPublishCard = async (cardId: ProfessionCardId) => {
    const card = draftMap?.[cardId];
    if (!card) return;

    const deskFile = stagedFiles[`${cardId}:desktop`];
    const mobFile = stagedFiles[`${cardId}:mobile`];
    const pub = publishedMap?.[cardId];

    if (!deskFile && !mobFile && !isCardModified(pub, card)) {
      setNotification({
        type: 'warning',
        text: `Update an image, focal point, or text field for ${CARD_LABELS[cardId].short} before publishing.`,
      });
      return;
    }

    setPublishingCard(cardId);
    setNotification(null);

    try {
      let desktopImage = card.desktopImage;
      let desktopPublicId = card.desktopPublicId;
      let desktopWidth = card.desktopWidth;
      let desktopHeight = card.desktopHeight;

      let mobileImage = card.mobileImage;
      let mobilePublicId = card.mobilePublicId;
      let mobileWidth = card.mobileWidth;
      let mobileHeight = card.mobileHeight;

      let lastFormat: string | undefined;
      let lastSize: number | undefined;

      if (deskFile) {
        const uploadedDesk = await uploadDirectToCloudinary(deskFile.file, {
          folder: 'zimor/profession',
          resourceType: 'image',
          alt: card.alt || card.name,
        });
        desktopImage = toPublicMediaUrl(uploadedDesk.secureUrl || uploadedDesk.url, {
          fallback: uploadedDesk.url,
        });
        desktopPublicId = uploadedDesk.publicId;
        desktopWidth = uploadedDesk.width;
        desktopHeight = uploadedDesk.height;
        lastFormat = uploadedDesk.format;
        lastSize = uploadedDesk.size;
      }

      if (mobFile) {
        const uploadedMob = await uploadDirectToCloudinary(mobFile.file, {
          folder: 'zimor/profession',
          resourceType: 'image',
          alt: card.alt || card.name,
        });
        mobileImage = toPublicMediaUrl(uploadedMob.secureUrl || uploadedMob.url, {
          fallback: uploadedMob.url,
        });
        mobilePublicId = uploadedMob.publicId;
        mobileWidth = uploadedMob.width;
        mobileHeight = uploadedMob.height;
        lastFormat = uploadedMob.format;
        lastSize = uploadedMob.size;
      }

      const payload = {
        name: card.name,
        subtitle: card.subtitle,
        description: card.description,
        silhouette: card.silhouette,
        linkText: card.linkText,
        alt: card.alt,
        objectPosition: card.objectPosition,
        desktopImage,
        desktopPublicId,
        desktopWidth,
        desktopHeight,
        mobileImage,
        mobilePublicId,
        mobileWidth,
        mobileHeight,
        format: lastFormat,
        size: lastSize,
      };

      const res = await apiFetch(`/api/visual-media/profession/${cardId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Failed to publish ${CARD_LABELS[cardId].short} card`);
      }

      const updatedCard: ProfessionCardConfig = data.card;
      setPublishedMap((curr) => (curr ? { ...curr, [cardId]: updatedCard } : curr));
      setDraftMap((curr) => (curr ? { ...curr, [cardId]: updatedCard } : curr));
      clearStagedVariant(`${cardId}:desktop`);
      clearStagedVariant(`${cardId}:mobile`);

      setNotification({
        type: 'success',
        text: `Published changes for ${updatedCard.name} to the live homepage.`,
      });
    } catch (err: any) {
      setNotification({
        type: 'error',
        text: err?.message || `Failed to save & publish ${CARD_LABELS[cardId].short} card.`,
      });
    } finally {
      setPublishingCard(null);
    }
  };

  const handleResetCard = async (cardId: ProfessionCardId) => {
    const label = CARD_LABELS[cardId].title;
    if (!confirm(`Reset "${label}" back to its default configuration and image?`)) {
      return;
    }

    setResettingCard(cardId);
    setNotification(null);

    try {
      const res = await apiFetch(`/api/visual-media/profession/${cardId}/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to reset card to default');
      }

      const resetCard: ProfessionCardConfig = data.card;
      setPublishedMap((curr) => (curr ? { ...curr, [cardId]: resetCard } : curr));
      setDraftMap((curr) => (curr ? { ...curr, [cardId]: resetCard } : curr));
      clearStagedVariant(`${cardId}:desktop`);
      clearStagedVariant(`${cardId}:mobile`);

      setNotification({
        type: 'success',
        text: `Reset ${label} to default settings.`,
      });
    } catch (err: any) {
      setNotification({
        type: 'error',
        text: err?.message || 'Failed to reset profession card.',
      });
    } finally {
      setResettingCard(null);
    }
  };

  const handleSelectLibraryAsset = (item: MediaItem) => {
    if (!draftCard || !libraryTargetVariant) return;
    const cleanUrl = toPublicMediaUrl(item.url, { fallback: item.url });
    clearStagedVariant(`${selectedCardId}:${libraryTargetVariant}`);

    if (libraryTargetVariant === 'desktop') {
      updateDraftCard(selectedCardId, {
        desktopImage: cleanUrl,
        desktopPublicId: item.publicId,
        desktopWidth: item.width,
        desktopHeight: item.height,
      });
    } else {
      updateDraftCard(selectedCardId, {
        mobileImage: cleanUrl,
        mobilePublicId: item.publicId,
        mobileWidth: item.width,
        mobileHeight: item.height,
      });
    }
    setLibraryTargetVariant(null);
    setNotification(null);
  };

  const handleRemoveVariantImage = (variant: 'desktop' | 'mobile') => {
    if (!draftCard) return;
    clearStagedVariant(`${selectedCardId}:${variant}`);
    if (variant === 'desktop') {
      updateDraftCard(selectedCardId, {
        desktopImage: '',
        desktopPublicId: undefined,
        desktopWidth: undefined,
        desktopHeight: undefined,
      });
    } else {
      updateDraftCard(selectedCardId, {
        mobileImage: '',
        mobilePublicId: undefined,
        mobileWidth: undefined,
        mobileHeight: undefined,
      });
    }
  };

  const desktopDisplayUrl = stagedDesktop?.previewUrl || resolvePreviewUrl(draftCard?.desktopImage);
  const mobileDisplayUrl = stagedMobile?.previewUrl || resolvePreviewUrl(draftCard?.mobileImage);
  const hasDedicatedMobile = Boolean(mobileDisplayUrl);

  const activeUploadVariantKey: VariantKey = `${selectedCardId}:${activeUploadVariant}`;
  const activeHasOwnImage =
    activeUploadVariant === 'desktop'
      ? Boolean(stagedDesktop || draftCard?.desktopImage)
      : Boolean(stagedMobile || draftCard?.mobileImage);

  return (
    <div className="space-y-6">
      {/* Compact Card Selector Pills matching Visual Media Quick Jump bar */}
      <nav className="flex flex-wrap items-center gap-1.5" aria-label="Select Profession Card">
        {CARD_ORDER.map((id) => {
          const itemMeta = CARD_LABELS[id];
          const isSelected = selectedCardId === id;
          const isDirty =
            isCardModified(publishedMap?.[id], draftMap?.[id]) ||
            Boolean(stagedFiles[`${id}:desktop`] || stagedFiles[`${id}:mobile`]);

          return (
            <button
              key={id}
              type="button"
              disabled={publishingCard !== null || resettingCard !== null}
              onClick={() => setSelectedCardId(id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer disabled:opacity-50 ${
                isSelected
                  ? 'border-[#5146E5] bg-[#5146E5]/10 text-[#1C2434] dark:text-[#F5F5F4]'
                  : 'border-[#EAE5DC] dark:border-[#2B2723] bg-white dark:bg-[#191715] text-[#5A534E] dark:text-[#B4B4B4] hover:border-[#5146E5]/50 hover:text-[#1C2434] dark:hover:text-[#F5F5F4]'
              }`}
            >
              <span className="font-mono text-[11px] text-[#5146E5] dark:text-[#818CF8]">
                {itemMeta.number}
              </span>
              <span>{draftMap?.[id]?.name || itemMeta.short}</span>
              {isDirty && (
                <span
                  title="Unpublished changes"
                  className="w-1.5 h-1.5 rounded-full bg-amber-500 ml-0.5"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Feedback Notification */}
      <VisualMediaNotification
        notification={notification}
        onDismiss={() => setNotification(null)}
      />

      {/* Single Consistent Card Editing Screen (About Us Editor Pattern) */}
      {loading || !draftCard ? (
        <div className={`rounded-2xl border p-6 sm:p-8 animate-pulse space-y-4 ${cardSurface}`}>
          <div className="h-5 w-48 rounded bg-[#EAE5DC] dark:bg-[#2B2723]" />
          <div className="h-80 w-full rounded-xl bg-[#F4F1EB] dark:bg-[#141210]" />
        </div>
      ) : (
        <section
          id={`profession-card-${selectedCardId}`}
          className={`rounded-2xl border p-5 sm:p-7 space-y-5 transition-colors ${cardSurface}`}
        >
          {/* Card Header, Short Description & Desktop/Mobile Toggle */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-xs font-semibold text-[#5146E5] dark:text-[#818CF8]">
                  {meta.number}
                </span>
                <h2 className="text-base sm:text-lg font-semibold tracking-tight text-[#1C2434] dark:text-[#F5F5F4]">
                  {meta.title}
                </h2>
                {canPublish && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/10 text-amber-700 dark:text-amber-400">
                    Unpublished changes
                  </span>
                )}
              </div>
              <p className="text-sm text-[#78716C] dark:text-[#A8A29E]">{meta.subtitle}</p>
            </div>

            <DesktopMobileToggle
              mode={activeViewportMode}
              onChange={(mode) => {
                setViewportModes((curr) => ({ ...curr, [selectedCardId]: mode }));
                if (mode === 'desktop' || mode === 'mobile') {
                  setEditVariant(mode);
                }
              }}
            />
          </div>

          {/* Standardized Live Storefront Viewport Preview (Desktop / Tablet / Mobile) */}
          <DeviceViewportPreviewFrame
            mode={activeViewportMode}
            isDark={isDark}
            frameHeight={activeViewportMode === 'mobile' ? 490 : 540}
          >
            <LifestyleDiscovery
              previewProfessionCards={previewCardsWithStaged}
              forcedViewport={activeViewportMode}
              cardsOnlyPreview
              selectedPreviewCardId={selectedCardId}
              onSelectPreviewCard={setSelectedCardId}
            />
          </DeviceViewportPreviewFrame>

          {/* Replace Image (Desktop / Mobile Variant Selector) & Alt Description */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
            <div className="md:col-span-7 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <label className="block text-xs font-medium text-[#5A534E] dark:text-[#D6D3D1]">
                    Replace {activeUploadVariant === 'desktop' ? 'Desktop' : 'Mobile'} Image
                  </label>
                  <div className="inline-flex rounded-md bg-[#F4F1EB] dark:bg-[#141210] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        setEditVariant('desktop');
                        if (activeViewportMode === 'mobile') {
                          setViewportModes((curr) => ({ ...curr, [selectedCardId]: 'desktop' }));
                        }
                      }}
                      className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                        activeUploadVariant === 'desktop'
                          ? 'bg-white dark:bg-[#282420] text-[#1C2434] dark:text-[#F5F5F4] font-medium shadow-2xs'
                          : 'text-[#78716C] dark:text-[#A8A29E]'
                      }`}
                    >
                      Desktop
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditVariant('mobile');
                        if (activeViewportMode === 'desktop') {
                          setViewportModes((curr) => ({ ...curr, [selectedCardId]: 'mobile' }));
                        }
                      }}
                      className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                        activeUploadVariant === 'mobile'
                          ? 'bg-white dark:bg-[#282420] text-[#1C2434] dark:text-[#F5F5F4] font-medium shadow-2xs'
                          : 'text-[#78716C] dark:text-[#A8A29E]'
                      }`}
                    >
                      Mobile
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setLibraryTargetVariant(activeUploadVariant)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#5146E5] dark:text-[#818CF8] hover:underline cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>Library</span>
                  </button>

                  {activeHasOwnImage && (
                    <button
                      type="button"
                      onClick={() => handleRemoveVariantImage(activeUploadVariant)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
              </div>

              <VisualMediaDropzone
                inputRef={(el) => {
                  fileInputRefs.current[activeUploadVariantKey] = el;
                }}
                accept="image/webp,image/png,image/jpeg,.webp,.png,.jpg,.jpeg"
                stagedFileName={activeStaged?.file.name}
                isDragging={draggingVariant === activeUploadVariantKey}
                isDark={isDark}
                onDragStateChange={(dragging) =>
                  setDraggingVariant(dragging ? activeUploadVariantKey : null)
                }
                onSelectFile={(file) => handleStageFile(selectedCardId, activeUploadVariant, file)}
                emptyTitle={`Drop a ${activeUploadVariant} image here, or click to browse`}
                emptySubtitle={
                  activeUploadVariant === 'mobile' && !hasDedicatedMobile && Boolean(desktopDisplayUrl)
                    ? 'Currently inheriting Desktop image · Upload to set a Mobile-only crop'
                    : 'WebP, PNG, or JPG supported (WebP recommended)'
                }
              />

              <AdminUploadGuidelines
                spec={PROFESSION_UPLOAD_SPECS[activeUploadVariant]}
                compact
              />
            </div>

            <div className="md:col-span-5 space-y-1.5">
              <label
                htmlFor={`profession-alt-${selectedCardId}`}
                className="block text-xs font-medium text-[#5A534E] dark:text-[#D6D3D1]"
              >
                Alt Description
              </label>
              <textarea
                id={`profession-alt-${selectedCardId}`}
                rows={4}
                value={draftCard.alt || ''}
                onChange={(e) => updateDraftCard(selectedCardId, { alt: e.target.value })}
                placeholder="Describe this card visual for accessibility and search"
                className="w-full px-3.5 py-2.5 rounded-xl border text-xs leading-relaxed resize-none focus:outline-none focus:border-[#5146E5] focus:ring-1 focus:ring-[#5146E5]/20 transition-all bg-[#FAF9F6] dark:bg-[#141210] border-[#E2DDD5] dark:border-[#322E2A] text-[#1C2434] dark:text-[#F5F5F4] placeholder-[#A8A29E]"
              />
            </div>
          </div>

          {/* Card Content Fields: Heading, Tagline/Subtitle, Description, Bottom Label & Link Text */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div className="space-y-1.5">
              <label
                htmlFor={`profession-heading-${selectedCardId}`}
                className="block text-xs font-medium text-[#5A534E] dark:text-[#D6D3D1]"
              >
                Card Heading
              </label>
              <input
                id={`profession-heading-${selectedCardId}`}
                type="text"
                value={draftCard.name}
                onChange={(e) => updateDraftCard(selectedCardId, { name: e.target.value })}
                placeholder="EVERYDAY"
                className="w-full px-3.5 py-2 rounded-xl border text-xs focus:outline-none focus:border-[#5146E5] focus:ring-1 focus:ring-[#5146E5]/20 transition-all bg-[#FAF9F6] dark:bg-[#141210] border-[#E2DDD5] dark:border-[#322E2A] text-[#1C2434] dark:text-[#F5F5F4]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor={`profession-subtitle-${selectedCardId}`}
                className="block text-xs font-medium text-[#5A534E] dark:text-[#D6D3D1]"
              >
                Tagline / Subtitle
              </label>
              <input
                id={`profession-subtitle-${selectedCardId}`}
                type="text"
                value={draftCard.subtitle}
                onChange={(e) => updateDraftCard(selectedCardId, { subtitle: e.target.value })}
                placeholder="For the everyday."
                className="w-full px-3.5 py-2 rounded-xl border text-xs focus:outline-none focus:border-[#5146E5] focus:ring-1 focus:ring-[#5146E5]/20 transition-all bg-[#FAF9F6] dark:bg-[#141210] border-[#E2DDD5] dark:border-[#322E2A] text-[#1C2434] dark:text-[#F5F5F4]"
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label
                htmlFor={`profession-description-${selectedCardId}`}
                className="block text-xs font-medium text-[#5A534E] dark:text-[#D6D3D1]"
              >
                Card Description
              </label>
              <textarea
                id={`profession-description-${selectedCardId}`}
                rows={2}
                value={draftCard.description || ''}
                onChange={(e) => updateDraftCard(selectedCardId, { description: e.target.value })}
                placeholder="Optional short description shown below the tagline on the card"
                className="w-full px-3.5 py-2 rounded-xl border text-xs leading-relaxed resize-none focus:outline-none focus:border-[#5146E5] focus:ring-1 focus:ring-[#5146E5]/20 transition-all bg-[#FAF9F6] dark:bg-[#141210] border-[#E2DDD5] dark:border-[#322E2A] text-[#1C2434] dark:text-[#F5F5F4] placeholder-[#A8A29E]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor={`profession-label-${selectedCardId}`}
                className="block text-xs font-medium text-[#5A534E] dark:text-[#D6D3D1]"
              >
                Bottom Product Label
              </label>
              <input
                id={`profession-label-${selectedCardId}`}
                type="text"
                value={draftCard.silhouette}
                onChange={(e) => updateDraftCard(selectedCardId, { silhouette: e.target.value })}
                placeholder="The Classic Shoulder Bag"
                className="w-full px-3.5 py-2 rounded-xl border text-xs focus:outline-none focus:border-[#5146E5] focus:ring-1 focus:ring-[#5146E5]/20 transition-all bg-[#FAF9F6] dark:bg-[#141210] border-[#E2DDD5] dark:border-[#322E2A] text-[#1C2434] dark:text-[#F5F5F4]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor={`profession-linktext-${selectedCardId}`}
                className="block text-xs font-medium text-[#5A534E] dark:text-[#D6D3D1]"
              >
                Bottom Link Text
              </label>
              <input
                id={`profession-linktext-${selectedCardId}`}
                type="text"
                value={draftCard.linkText || 'Explore'}
                onChange={(e) => updateDraftCard(selectedCardId, { linkText: e.target.value })}
                placeholder="Explore"
                className="w-full px-3.5 py-2 rounded-xl border text-xs focus:outline-none focus:border-[#5146E5] focus:ring-1 focus:ring-[#5146E5]/20 transition-all bg-[#FAF9F6] dark:bg-[#141210] border-[#E2DDD5] dark:border-[#322E2A] text-[#1C2434] dark:text-[#F5F5F4]"
              />
            </div>
          </div>

          {/* Actions: Save & Publish + Discard + Reset to Default */}
          <VisualMediaActionBar
            canPublish={canPublish}
            isUploading={publishingCard === selectedCardId}
            isResetting={resettingCard === selectedCardId}
            showDiscard={canPublish}
            onPublish={() => handleSaveAndPublishCard(selectedCardId)}
            onDiscard={() => handleDiscardCard(selectedCardId)}
            onReset={() => handleResetCard(selectedCardId)}
          />
        </section>
      )}

      {/* Cloudinary Media Library Modal */}
      <MediaLibraryPickerModal
        isOpen={Boolean(libraryTargetVariant)}
        variantLabel={`${CARD_LABELS[selectedCardId].short} · ${libraryTargetVariant || activeUploadVariant}`}
        cardSurface={cardSurface}
        onClose={() => setLibraryTargetVariant(null)}
        onSelect={handleSelectLibraryAsset}
      />
    </div>
  );
}
