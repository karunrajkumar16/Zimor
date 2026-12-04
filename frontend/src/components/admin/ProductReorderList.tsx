'use client';

import React, { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { GripVertical, ChevronUp, ChevronDown } from 'lucide-react';
import type { Product } from '@/types';

interface ProductReorderListProps {
  items: Product[];
  isDark: boolean;
  isFiltered: boolean;
  disabled?: boolean;
  onReorder: (nextItems: Product[]) => void;
}

const FALLBACK_PRODUCT_IMAGE =
  '/media/image/v1794917827/zimor/products/delo-1.webp';

function moveArrayItem<T>(arr: T[], fromIndex: number, toIndex: number): T[] {
  const next = [...arr];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export const ProductReorderList: React.FC<ProductReorderListProps> = ({
  items,
  isDark,
  isFiltered,
  disabled = false,
  onReorder,
}) => {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const latestItemsRef = useRef<Product[]>(items);
  latestItemsRef.current = items;
  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;

  useEffect(() => {
    if (!draggingId) return;

    const handlePointerMove = (ev: PointerEvent) => {
      ev.preventDefault();

      // Smooth viewport auto-scroll while dragging near screen edges
      const edgeThreshold = 72;
      if (ev.clientY < edgeThreshold) {
        window.scrollBy({ top: -12, behavior: 'auto' });
      } else if (ev.clientY > window.innerHeight - edgeThreshold) {
        window.scrollBy({ top: 12, behavior: 'auto' });
      }

      const container = listRef.current;
      if (!container) return;

      const currentItems = latestItemsRef.current;
      const currentIdx = currentItems.findIndex((p) => p.id === draggingId);
      if (currentIdx === -1) return;

      const rowElements = Array.from(
        container.querySelectorAll<HTMLElement>('[data-reorder-item-id]')
      );
      if (rowElements.length <= 1) return;

      let targetIdx = currentIdx;
      for (let i = 0; i < rowElements.length; i++) {
        const rect = rowElements[i].getBoundingClientRect();
        const midpoint = rect.top + rect.height / 2;
        if (ev.clientY < midpoint) {
          targetIdx = i;
          break;
        }
        targetIdx = i;
      }

      if (targetIdx !== currentIdx && targetIdx >= 0 && targetIdx < currentItems.length) {
        onReorderRef.current(moveArrayItem(currentItems, currentIdx, targetIdx));
      }
    };

    const stopDragging = () => {
      setDraggingId(null);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: false });
    window.addEventListener('pointerup', stopDragging);
    window.addEventListener('pointercancel', stopDragging);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', stopDragging);
      window.removeEventListener('pointercancel', stopDragging);
    };
  }, [draggingId]);

  const handleKeyMove = (e: React.KeyboardEvent, index: number) => {
    if (disabled) return;
    if (e.key === 'ArrowUp' && index > 0) {
      e.preventDefault();
      onReorder(moveArrayItem(items, index, index - 1));
    } else if (e.key === 'ArrowDown' && index < items.length - 1) {
      e.preventDefault();
      onReorder(moveArrayItem(items, index, index + 1));
    }
  };

  if (items.length === 0) {
    return (
      <div className="py-12 px-4 text-center text-xs opacity-65">
        No products match the current search or filter criteria.
      </div>
    );
  }

  return (
    <div
      ref={listRef}
      className={`divide-y ${isDark ? 'divide-[#2E3A47]' : 'divide-[#E2E8F0]'} ${
        draggingId ? 'select-none' : ''
      }`}
    >
      {items.map((p, idx) => {
        const isDragging = draggingId === p.id;
        const stockCount = p.stock ?? 0;
        const globalPos =
          typeof p.sortOrder === 'number' && Number.isFinite(p.sortOrder) ? p.sortOrder + 1 : null;

        return (
          <div
            key={p.id}
            data-reorder-item-id={p.id}
            className={`flex items-center justify-between gap-3 px-3 sm:px-4 py-3 transition-all duration-150 ${
              isDragging
                ? isDark
                  ? 'relative z-20 bg-[#2A263D] ring-2 ring-[#5146E5] shadow-xl scale-[1.01]'
                  : 'relative z-20 bg-[#EEF0FF] ring-2 ring-[#5146E5] shadow-xl scale-[1.01]'
                : isDark
                  ? 'bg-[#1E1C1A] hover:bg-[#25221F]'
                  : 'bg-white hover:bg-[#F8FAFC]'
            }`}
          >
            {/* Left Group: Drag Handle + Position + Thumbnail + Info */}
            <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 flex-1">
              <button
                type="button"
                disabled={disabled}
                onPointerDown={(e) => {
                  if (disabled) return;
                  if (e.button !== 0 && e.pointerType === 'mouse') return;
                  e.preventDefault();
                  e.stopPropagation();
                  setDraggingId(p.id);
                }}
                onKeyDown={(e) => handleKeyMove(e, idx)}
                aria-label={`Drag or press up/down arrow keys to reorder ${p.name}`}
                title="Drag to reorder"
                className={`min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border transition-colors touch-none select-none shrink-0 ${
                  disabled
                    ? 'opacity-40 cursor-not-allowed border-transparent'
                    : isDragging
                      ? 'cursor-grabbing bg-[#5146E5] text-white border-[#5146E5]'
                      : isDark
                        ? 'cursor-grab border-[#36312C] bg-[#25221F] text-[#94A3B8] hover:text-white hover:border-[#5146E5]'
                        : 'cursor-grab border-[#E2E8F0] bg-[#FAF7F2] text-[#64748B] hover:text-[#1C2434] hover:border-[#5146E5]'
                }`}
              >
                <GripVertical className="w-4 h-4 pointer-events-none" />
              </button>

              {/* Position Number Badge */}
              <div className="w-8 sm:w-9 text-center shrink-0">
                <span
                  className={`inline-flex items-center justify-center px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold ${
                    isDragging
                      ? 'bg-[#5146E5] text-white'
                      : isDark
                        ? 'bg-[#25221F] text-[#B4B4B4]'
                        : 'bg-[#F1F5F9] text-[#475569]'
                  }`}
                >
                  #{idx + 1}
                </span>
                {isFiltered && globalPos !== null && (
                  <span className="block text-[9px] text-[#8C837A] mt-0.5">pos {globalPos}</span>
                )}
              </div>

              {/* Thumbnail */}
              <div className="w-11 h-11 rounded-lg overflow-hidden relative shrink-0 bg-gray-100 dark:bg-[#25221F] border border-[#E2E8F0] dark:border-[#2E3A47] pointer-events-none select-none">
                <Image
                  src={p.images?.[0]?.url || FALLBACK_PRODUCT_IMAGE}
                  alt={p.name}
                  fill
                  sizes="44px"
                  className="object-cover"
                />
              </div>

              {/* Product Title & Metadata */}
              <div className={`min-w-0 flex-1 ${draggingId ? 'pointer-events-none select-none' : ''}`}>
                <p className="text-sm font-medium text-[#1C2434] dark:text-[#E2E8F0] truncate">
                  {p.name}
                </p>
                <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                  <span>{p.categoryLabel || p.category}</span>
                  {p.sku && (
                    <>
                      <span>·</span>
                      <span className="font-mono">{p.sku}</span>
                    </>
                  )}
                  {p.isPublished === false && (
                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-gray-100 dark:bg-[#25221F] text-[#64748B] font-medium uppercase">
                      Draft
                    </span>
                  )}
                  {p.isFeatured && (
                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-indigo-500/10 text-[#5146E5] font-medium uppercase">
                      Featured
                    </span>
                  )}
                  {p.isComingSoon && (
                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-50 dark:bg-amber-500/10 text-amber-600 font-medium uppercase">
                      Coming Soon
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Right Group: Price, Stock & Touch/Precision Nudge Controls */}
            <div className={`flex items-center gap-2 sm:gap-4 shrink-0 ${draggingId ? 'pointer-events-none select-none' : ''}`}>
              <div className="hidden md:block text-right">
                <p className="text-sm text-[#1C2434] dark:text-[#E2E8F0]">
                  ₹{p.price?.toLocaleString('en-IN')}
                </p>
                <p
                  className={`text-[11px] font-medium ${
                    stockCount === 0
                      ? 'text-[#EF4444]'
                      : stockCount <= 5
                        ? 'text-[#F59E0B]'
                        : 'text-[#10B981]'
                  }`}
                >
                  {stockCount === 0 ? 'Out of Stock' : stockCount <= 5 ? `Low (${stockCount})` : 'In Stock'}
                </p>
              </div>

              {/* Compact Up/Down Quick Nudge Buttons */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={disabled || idx === 0}
                  onClick={() => onReorder(moveArrayItem(items, idx, idx - 1))}
                  title="Move up"
                  aria-label={`Move ${p.name} up`}
                  className={`p-1.5 rounded-md border transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
                    isDark
                      ? 'border-[#36312C] hover:bg-[#2E2A26] text-[#B4B4B4]'
                      : 'border-[#E2E8F0] hover:bg-[#FAF7F2] text-[#5A534E]'
                  }`}
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={disabled || idx === items.length - 1}
                  onClick={() => onReorder(moveArrayItem(items, idx, idx + 1))}
                  title="Move down"
                  aria-label={`Move ${p.name} down`}
                  className={`p-1.5 rounded-md border transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
                    isDark
                      ? 'border-[#36312C] hover:bg-[#2E2A26] text-[#B4B4B4]'
                      : 'border-[#E2E8F0] hover:bg-[#FAF7F2] text-[#5A534E]'
                  }`}
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
