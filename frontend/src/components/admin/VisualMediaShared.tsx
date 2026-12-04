'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileCheck,
  Loader2,
  Lock,
  Monitor,
  PanelLeft,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Share,
  Shield,
  Smartphone,
  Tablet,
  Upload,
  Wifi,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { toPublicMediaUrl } from '@/lib/cloudinaryUrl';
import type { MediaItem } from '@/types';

export interface VisualMediaNotice {
  type: 'success' | 'error' | 'warning';
  text: string;
}

export function VisualMediaNotification({
  notification,
  onDismiss,
}: {
  notification: VisualMediaNotice | null;
  onDismiss: () => void;
}) {
  if (!notification) return null;

  return (
    <div
      className={`p-3.5 rounded-xl text-xs flex items-center justify-between gap-3 border ${
        notification.type === 'success'
          ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-400'
          : notification.type === 'warning'
            ? 'bg-amber-500/10 border-amber-500/20 text-amber-700 dark:text-amber-400'
            : 'bg-rose-500/10 border-rose-500/20 text-rose-700 dark:text-rose-400'
      }`}
    >
      <div className="flex items-center gap-2">
        {notification.type === 'success' ? (
          <CheckCircle2 className="w-4 h-4 shrink-0" />
        ) : (
          <AlertTriangle className="w-4 h-4 shrink-0" />
        )}
        <span className="font-medium">{notification.text}</span>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="opacity-70 hover:opacity-100 p-0.5 rounded transition-opacity cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

export type PreviewViewportMode = 'desktop' | 'tablet' | 'mobile';

export const PREVIEW_VIEWPORT_WIDTHS: Record<PreviewViewportMode, number> = {
  desktop: 1280,
  tablet: 768,
  mobile: 390,
};

export function DesktopMobileToggle({
  mode,
  onChange,
}: {
  mode: PreviewViewportMode;
  onChange: (mode: PreviewViewportMode) => void;
}) {
  const options: Array<{ id: PreviewViewportMode; label: string; Icon: typeof Monitor }> = [
    { id: 'desktop', label: 'Desktop', Icon: Monitor },
    { id: 'tablet', label: 'Tablet', Icon: Tablet },
    { id: 'mobile', label: 'Mobile', Icon: Smartphone },
  ];

  return (
    <div className="inline-flex items-center p-1 rounded-lg bg-[#F4F1EB] dark:bg-[#12100E] self-start sm:self-center shrink-0">
      {options.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          onClick={() => onChange(id)}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
            mode === id
              ? 'bg-white dark:bg-[#282420] text-[#1C2434] dark:text-[#F5F5F4] shadow-xs'
              : 'text-[#78716C] dark:text-[#A8A29E] hover:text-[#1C2434] dark:hover:text-[#F5F5F4]'
          }`}
        >
          <Icon className="w-3.5 h-3.5" />
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}

const DEVICE_MOCKUP_DIMENSIONS: Record<
  PreviewViewportMode,
  { outerWidth: number; outerHeight: number; viewportWidth: number; label: string }
> = {
  desktop: {
    outerWidth: 1520,
    outerHeight: 836,
    viewportWidth: 1280,
    label: 'MacBook Pro · 1280px',
  },
  tablet: {
    outerWidth: 840,
    outerHeight: 988,
    viewportWidth: 768,
    label: 'iPad Pro · 768px',
  },
  mobile: {
    outerWidth: 446,
    outerHeight: 864,
    viewportWidth: 390,
    label: 'iPhone 15 Pro · 390px',
  },
};

export function DeviceViewportPreviewFrame({
  mode,
  isDark,
  previewPath = 'zimorworld.com',
  frameHeight,
  children,
}: {
  mode: PreviewViewportMode;
  isDark: boolean;
  hasUnsavedChanges?: boolean;
  variantBadgeText?: string;
  previewPath?: string;
  frameHeight?: number;
  children: React.ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(880);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateWidth = () => {
      const nextW = el.clientWidth;
      if (nextW > 100) setContainerWidth(nextW);
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const dims = DEVICE_MOCKUP_DIMENSIONS[mode];
  const innerAvailableWidth = Math.max(260, containerWidth - 32);
  const maxPreviewHeight = frameHeight
    ? Math.max(frameHeight + 70, 560)
    : mode === 'desktop'
      ? 540
      : 600;
  const scale = Math.min(
    1,
    innerAvailableWidth / dims.outerWidth,
    maxPreviewHeight / dims.outerHeight
  );
  const scaledWidth = Math.round(dims.outerWidth * scale);
  const scaledHeight = Math.round(dims.outerHeight * scale);

  return (
    <div
      ref={containerRef}
      className={`rounded-xl border overflow-hidden transition-all ${
        isDark
          ? 'bg-[#0F0D0B] border-[#2B2723]'
          : 'bg-[#EFECE6] border-[#E2DDD5]'
      }`}
    >
      {/* Centered Proportional Apple Device Mockup Stage */}
      <div className="p-4 sm:p-6 flex justify-center items-start overflow-x-hidden">
        <div
          className="relative shrink-0"
          style={{ width: scaledWidth, height: scaledHeight }}
        >
          <div
            style={{
              width: dims.outerWidth,
              height: dims.outerHeight,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
            }}
          >
            {/* 1. MACBOOK PRO MOCKUP (1280px Safari Desktop Viewport) */}
            {mode === 'desktop' && (
              <div className="w-[1520px] flex flex-col items-center select-none">
                {/* MacBook Aluminum Lid */}
                <div className="relative w-[1324px] rounded-t-[26px] rounded-b-[8px] bg-gradient-to-b from-[#343438] via-[#1B1B1E] to-[#111113] p-[22px] pt-[24px] pb-[18px] border border-[#525259] shadow-[0_24px_55px_-12px_rgba(0,0,0,0.45),inset_0_1px_1px_rgba(255,255,255,0.28)]">
                  {/* MacBook Display Notch + Camera Optic */}
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[92px] h-[18px] bg-[#0B0B0D] rounded-b-[9px] flex items-center justify-center z-20 border-x border-b border-[#27272B]">
                    <span className="w-[7px] h-[7px] rounded-full bg-[#152238] ring-1 ring-[#334155] flex items-center justify-center">
                      <span className="w-[2.5px] h-[2.5px] rounded-full bg-[#38BDF8]/65" />
                    </span>
                  </div>

                  {/* MacBook Inner Screen (1280 × 760) */}
                  <div className="w-[1280px] h-[760px] rounded-[10px] overflow-hidden bg-white ring-1 ring-black/80 flex flex-col">
                    {/* macOS Safari Browser Toolbar */}
                    <div className="h-[46px] shrink-0 bg-gradient-to-b from-[#F9F9FB] to-[#EFEFF2] border-b border-[#D5D5DA] px-4 flex items-center justify-between gap-4 text-[#4B4B50]">
                      <div className="flex items-center gap-4">
                        <div className="flex items-center gap-2" aria-hidden="true">
                          <span className="w-3 h-3 rounded-full bg-[#FF5F56] border border-[#E0443E]" />
                          <span className="w-3 h-3 rounded-full bg-[#FFBD2E] border border-[#DEA123]" />
                          <span className="w-3 h-3 rounded-full bg-[#27C93F] border border-[#1AAB29]" />
                        </div>
                        <div className="flex items-center gap-2 text-[#6E6E73]">
                          <PanelLeft className="w-4 h-4" />
                          <ChevronLeft className="w-4 h-4 opacity-70" />
                          <ChevronRight className="w-4 h-4 opacity-40" />
                        </div>
                      </div>

                      {/* Safari Centered Address Bar */}
                      <div className="w-[480px] h-[28px] rounded-[7px] bg-white border border-[#D4D4D8] shadow-[0_1px_2px_rgba(0,0,0,0.04)] px-3 flex items-center justify-between text-[12px] text-[#1D1D1F]">
                        <Shield className="w-3.5 h-3.5 text-[#8E8E93]" />
                        <div className="flex items-center gap-1.5 font-sans font-medium truncate">
                          <Lock className="w-3 h-3 text-[#6E6E73]" />
                          <span>{previewPath}</span>
                        </div>
                        <RotateCw className="w-3 h-3 text-[#8E8E93]" />
                      </div>

                      <div className="flex items-center gap-3.5 text-[#6E6E73]">
                        <Share className="w-4 h-4" />
                        <Plus className="w-4 h-4" />
                        <Copy className="w-3.5 h-3.5" />
                      </div>
                    </div>

                    {/* Actual Scrollable 1280px Desktop Storefront Viewport */}
                    <div className="w-[1280px] h-[714px] overflow-y-auto overflow-x-hidden bg-white select-text">
                      {children}
                    </div>
                  </div>
                </div>

                {/* MacBook Lower Aluminum Chassis Base / Deck Edge */}
                <div className="relative w-[1520px] h-[26px] rounded-t-[4px] rounded-b-[18px] bg-gradient-to-b from-[#D9DBE0] via-[#B8BCC4] to-[#8C9099] border-t border-white/75 shadow-[0_18px_36px_-8px_rgba(0,0,0,0.45)]">
                  {/* Screen Hinge Groove */}
                  <div className="w-[1060px] h-[4px] mx-auto bg-[#1D1D1F] rounded-b-xs" />
                  {/* Centered Unmistakable Thumb Scoop Notch */}
                  <div className="w-[210px] h-[10px] mx-auto mt-[2px] rounded-b-[10px] bg-gradient-to-b from-[#7E828B] to-[#A6AAB3] shadow-[inset_0_2px_4px_rgba(0,0,0,0.3)]" />
                  {/* Left & Right Rubber Feet */}
                  <div className="absolute -bottom-[3px] left-[70px] w-[52px] h-[3px] rounded-b-full bg-[#222226]" />
                  <div className="absolute -bottom-[3px] right-[70px] w-[52px] h-[3px] rounded-b-full bg-[#222226]" />
                </div>
              </div>
            )}

            {/* 2. IPAD PRO MOCKUP (768px Responsive Tablet Viewport) */}
            {mode === 'tablet' && (
              <div className="relative w-[840px] h-[988px] px-[6px] py-[4px] flex items-center justify-center select-none">
                {/* Hardware Top Power & Right Volume Buttons */}
                <div className="absolute top-[1px] right-[72px] w-[46px] h-[4px] rounded-t-sm bg-[#4A4A52]" />
                <div className="absolute right-[2px] top-[96px] w-[4px] h-[38px] rounded-r-sm bg-[#4A4A52]" />
                <div className="absolute right-[2px] top-[144px] w-[4px] h-[38px] rounded-r-sm bg-[#4A4A52]" />

                {/* iPad Outer Aluminum Rim & Slim Black Glass Bezel */}
                <div className="relative w-[828px] h-[980px] rounded-[42px] bg-[#161618] p-[30px] shadow-[0_26px_60px_-10px_rgba(0,0,0,0.48),inset_0_0_0_2px_rgba(255,255,255,0.16),0_0_0_3px_#3D3D42]">
                  {/* Front Center Stage FaceTime Camera Detail */}
                  <div className="absolute top-[11px] left-1/2 -translate-x-1/2 flex items-center gap-2.5 z-20">
                    <span className="w-[6px] h-[6px] rounded-full bg-[#242428]" />
                    <span className="w-[10px] h-[10px] rounded-full bg-[#0F172A] ring-1 ring-[#334155] flex items-center justify-center">
                      <span className="w-[3.5px] h-[3.5px] rounded-full bg-[#38BDF8]/70" />
                    </span>
                    <span className="w-[5px] h-[5px] rounded-full bg-[#242428]" />
                  </div>

                  {/* Inner iPad Screen (768 × 920) */}
                  <div className="w-[768px] h-[920px] rounded-[18px] overflow-hidden bg-white ring-1 ring-black/60 flex flex-col">
                    {/* iPadOS Status Bar + Compact Safari Header */}
                    <div className="shrink-0 bg-[#F8F8FA] border-b border-[#DFDFE4]">
                      <div className="h-[24px] px-5 flex items-center justify-between text-[11px] font-semibold text-[#1D1D1F]">
                        <span>9:41</span>
                        <div className="flex items-center gap-2">
                          <Wifi className="w-3.5 h-3.5" />
                          <span>100%</span>
                          <div className="w-[22px] h-[11px] rounded-[3px] border border-[#1D1D1F]/70 p-[1.5px] flex items-center">
                            <div className="w-full h-full bg-[#1D1D1F] rounded-[1px]" />
                          </div>
                        </div>
                      </div>
                      <div className="h-[34px] px-4 flex items-center justify-between text-[#5A5A60]">
                        <div className="flex items-center gap-2">
                          <PanelLeft className="w-3.5 h-3.5" />
                          <ChevronLeft className="w-3.5 h-3.5 opacity-70" />
                          <ChevronRight className="w-3.5 h-3.5 opacity-40" />
                        </div>
                        <div className="w-[320px] h-[24px] rounded-[6px] bg-[#E9E9EE] px-3 flex items-center justify-center gap-1.5 text-[11px] font-medium text-[#1D1D1F]">
                          <Lock className="w-2.5 h-2.5 text-[#6E6E73]" />
                          <span>{previewPath}</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <Share className="w-3.5 h-3.5" />
                          <Plus className="w-3.5 h-3.5" />
                        </div>
                      </div>
                    </div>

                    {/* Actual Scrollable 768px Tablet Storefront Viewport */}
                    <div className="w-[768px] flex-1 overflow-y-auto overflow-x-hidden bg-white select-text">
                      {children}
                    </div>

                    {/* iPadOS Bottom Home Indicator */}
                    <div className="h-[22px] shrink-0 bg-white border-t border-black/5 flex items-center justify-center">
                      <span className="w-[140px] h-[4.5px] rounded-full bg-[#1D1D1F]/80" />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 3. IPHONE 15 PRO MOCKUP (390px Responsive Mobile Viewport) */}
            {mode === 'mobile' && (
              <div className="relative w-[446px] h-[864px] px-[6px] py-[4px] flex items-center justify-center select-none">
                {/* Titanium Left Side Hardware Buttons (Action + Volume Up/Down) */}
                <div className="absolute left-[2px] top-[122px] w-[4px] h-[26px] rounded-l-sm bg-[#4E4E56]" />
                <div className="absolute left-[2px] top-[170px] w-[4px] h-[48px] rounded-l-sm bg-[#4E4E56]" />
                <div className="absolute left-[2px] top-[232px] w-[4px] h-[48px] rounded-l-sm bg-[#4E4E56]" />
                {/* Titanium Right Side Power Button */}
                <div className="absolute right-[2px] top-[192px] w-[4px] h-[74px] rounded-r-sm bg-[#4E4E56]" />

                {/* iPhone Outer Titanium Shell & Black Bezel */}
                <div className="relative w-[434px] h-[856px] rounded-[58px] bg-[#121214] p-[22px] shadow-[0_28px_65px_-12px_rgba(0,0,0,0.52),inset_0_0_0_2px_rgba(255,255,255,0.2),0_0_0_4px_#323237]">
                  {/* Inner iPhone Screen (390 × 812) */}
                  <div className="w-[390px] h-[812px] rounded-[40px] overflow-hidden bg-white relative flex flex-col">
                    {/* iOS Top Status Bar + Authentic Dynamic Island */}
                    <div className="h-[52px] shrink-0 bg-white px-7 pt-1 flex items-center justify-between relative z-20">
                      <span className="text-[13px] font-semibold tracking-tight text-[#111]">
                        9:41
                      </span>

                      {/* Dynamic Island Pill with Front Optics Glint */}
                      <div className="w-[116px] h-[32px] rounded-full bg-black shadow-inner flex items-center justify-end pr-2.5">
                        <span className="w-[11px] h-[11px] rounded-full bg-[#0F172A] ring-1 ring-[#1E293B] flex items-center justify-center">
                          <span className="w-[4px] h-[4px] rounded-full bg-[#38BDF8]/65" />
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 text-[#111]">
                        <div className="flex items-end gap-[1.5px] h-[10px]" aria-hidden="true">
                          <span className="w-[2.5px] h-[4px] rounded-[0.5px] bg-[#111]" />
                          <span className="w-[2.5px] h-[6px] rounded-[0.5px] bg-[#111]" />
                          <span className="w-[2.5px] h-[8px] rounded-[0.5px] bg-[#111]" />
                          <span className="w-[2.5px] h-[10px] rounded-[0.5px] bg-[#111]" />
                        </div>
                        <Wifi className="w-3.5 h-3.5" />
                        <div className="w-[22px] h-[11px] rounded-[3px] border border-[#111]/75 p-[1.5px] flex items-center">
                          <div className="w-full h-full bg-[#111] rounded-[1px]" />
                        </div>
                      </div>
                    </div>

                    {/* Actual Scrollable 390px Mobile Storefront Viewport */}
                    <div className="w-[390px] flex-1 overflow-y-auto overflow-x-hidden bg-white select-text">
                      {children}
                    </div>

                    {/* Mobile Safari URL Pill + iOS Home Indicator */}
                    <div className="shrink-0 bg-[#F8F8FA]/95 border-t border-[#E4E4E8] px-5 pt-2 pb-2.5 flex flex-col items-center gap-2">
                      <div className="w-full h-[30px] rounded-[10px] bg-white border border-[#DCDCE0] shadow-2xs flex items-center justify-center gap-1.5 text-[11px] font-medium text-[#1D1D1F]">
                        <Lock className="w-2.5 h-2.5 text-[#6E6E73]" />
                        <span>{previewPath}</span>
                      </div>
                      <span className="w-[132px] h-[4.5px] rounded-full bg-[#111]/85" />
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function VisualMediaDropzone({
  inputRef,
  accept,
  stagedFileName,
  isDragging,
  isDark,
  onDragStateChange,
  onSelectFile,
  emptyTitle = 'Drop a WebP image here, or click to browse',
  emptySubtitle = 'WebP only (.webp)',
}: {
  inputRef?: (el: HTMLInputElement | null) => void;
  accept: string;
  stagedFileName?: string | null;
  isDragging: boolean;
  isDark: boolean;
  onDragStateChange: (dragging: boolean) => void;
  onSelectFile: (file: File) => void;
  emptyTitle?: string;
  emptySubtitle?: string;
}) {
  const localInputRef = React.useRef<HTMLInputElement | null>(null);

  return (
    <>
      <input
        ref={(el) => {
          localInputRef.current = el;
          inputRef?.(el);
        }}
        type="file"
        accept={accept}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onSelectFile(file);
        }}
        className="hidden"
      />

      <div
        onDragOver={(e) => {
          e.preventDefault();
          onDragStateChange(true);
        }}
        onDragLeave={() => onDragStateChange(false)}
        onDrop={(e) => {
          e.preventDefault();
          onDragStateChange(false);
          const file = e.dataTransfer.files?.[0];
          if (file) onSelectFile(file);
        }}
        onClick={() => localInputRef.current?.click()}
        className={`border border-dashed rounded-xl px-4 py-5 text-center transition-all cursor-pointer ${
          isDragging
            ? 'border-[#5146E5] bg-[#5146E5]/10'
            : stagedFileName
              ? 'border-[#5146E5]/50 bg-[#5146E5]/[0.04]'
              : isDark
                ? 'border-[#332E29] hover:border-[#5146E5]/60 bg-[#141210]/60'
                : 'border-[#DCD6CC] hover:border-[#5146E5]/60 bg-[#FAF9F6]'
        }`}
      >
        <div className="flex flex-col items-center justify-center gap-1.5">
          <div
            className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
              stagedFileName
                ? 'bg-[#5146E5] text-white'
                : 'bg-[#EEF0FF] dark:bg-[#5146E5]/20 text-[#5146E5] dark:text-[#818CF8]'
            }`}
          >
            {stagedFileName ? <FileCheck className="w-4 h-4" /> : <Upload className="w-4 h-4" />}
          </div>

          {stagedFileName ? (
            <div>
              <span className="font-medium text-xs text-[#5146E5] dark:text-[#818CF8] block truncate max-w-[260px]">
                {stagedFileName}
              </span>
              <span className="text-[11px] block text-[#78716C] dark:text-[#A8A29E]">
                Ready to publish
              </span>
            </div>
          ) : (
            <div>
              <span className="font-medium text-xs block text-[#1C2434] dark:text-[#E8E1DA]">
                {emptyTitle}
              </span>
              <span className="text-[11px] block text-[#8C837A] dark:text-[#78716C]">
                {emptySubtitle}
              </span>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

export function VisualMediaActionBar({
  canPublish,
  isUploading,
  isResetting,
  showDiscard,
  onPublish,
  onDiscard,
  onReset,
}: {
  canPublish: boolean;
  isUploading: boolean;
  isResetting: boolean;
  showDiscard: boolean;
  onPublish: () => void;
  onDiscard: () => void;
  onReset: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={onPublish}
          disabled={isUploading || !canPublish}
          className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-all ${
            canPublish
              ? 'bg-[#5146E5] hover:bg-[#4338CA] text-white cursor-pointer shadow-xs'
              : 'bg-[#F0ECE4] dark:bg-[#25221F] text-[#A8A29E] dark:text-[#6E6760] cursor-not-allowed'
          }`}
        >
          {isUploading ? (
            <>
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              <span>Publishing...</span>
            </>
          ) : (
            <>
              <Upload className="w-3.5 h-3.5" />
              <span>Save &amp; Publish</span>
            </>
          )}
        </button>

        {showDiscard && (
          <button
            type="button"
            onClick={onDiscard}
            disabled={isUploading || isResetting}
            className="px-3 py-2 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/20 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Discard
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={onReset}
        disabled={isResetting || isUploading}
        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-[#78716C] dark:text-[#A8A29E] hover:text-[#1C2434] dark:hover:text-[#F5F5F4] hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <RotateCcw className={`w-3.5 h-3.5 ${isResetting ? 'animate-spin' : ''}`} />
        <span>Reset to Default</span>
      </button>
    </div>
  );
}

export interface AdvancedDetailEntry {
  label: string;
  value: string;
  mono?: boolean;
  breakAll?: boolean;
}

export function AdvancedDetailsAccordion({
  isOpen,
  onToggle,
  entries,
}: {
  isOpen: boolean;
  onToggle: () => void;
  entries: AdvancedDetailEntry[];
}) {
  return (
    <div className="pt-1">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8C837A] dark:text-[#78716C] hover:text-[#1C2434] dark:hover:text-[#E8E1DA] transition-colors cursor-pointer"
      >
        <ChevronRight
          className={`w-3.5 h-3.5 transition-transform duration-150 ${isOpen ? 'rotate-90' : ''}`}
        />
        <span>Advanced Details</span>
      </button>

      {isOpen && (
        <dl className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3 rounded-xl bg-[#FAF8F4] dark:bg-[#141210] p-4 text-xs">
          {entries.map((entry) => (
            <div key={entry.label}>
              <dt className="text-[#8C837A] dark:text-[#78716C]">{entry.label}</dt>
              <dd
                className={`mt-0.5 text-[#1C2434] dark:text-[#E8E1DA] ${
                  entry.mono ? 'font-mono text-[11px]' : ''
                } ${entry.breakAll ? 'break-all' : ''}`}
              >
                {entry.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

export function MediaLibraryPickerModal({
  isOpen,
  variantLabel,
  cardSurface,
  onClose,
  onSelect,
}: {
  isOpen: boolean;
  variantLabel: string;
  cardSurface: string;
  onClose: () => void;
  onSelect: (item: MediaItem) => void;
}) {
  const [items, setItems] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || items.length > 0) return;
    const controller = new AbortController();
    let cancelled = false;
    setLoading(true);
    setFetchError(null);
    apiFetch('/api/media?limit=60', { signal: controller.signal })
      .then((res) => (res.ok ? res.json().catch(() => null) : null))
      .then((data) => {
        if (cancelled) return;
        const list = Array.isArray(data?.items)
          ? data.items
          : Array.isArray(data?.media)
            ? data.media
            : null;
        if (!list) {
          setFetchError('Unable to load Media Library assets.');
          return;
        }
        setItems(list.filter((m: MediaItem) => (m.mimeType || '').startsWith('image/')));
      })
      .catch((err) => {
        if (cancelled || err?.name === 'AbortError') return;
        setFetchError('Unable to load Media Library assets.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [isOpen, items.length]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className={`w-full max-w-3xl rounded-2xl border overflow-hidden ${cardSurface}`}>
        <div className="px-5 py-4 border-b border-[#EAE5DC] dark:border-[#2B2723] flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-[#1C2434] dark:text-[#F5F5F4]">
              Choose from Media Library ({variantLabel})
            </h3>
            <p className="text-xs text-[#78716C] dark:text-[#A8A29E]">
              Select an existing asset stored via Cloudinary &amp; served via /media/.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 max-h-[65vh] overflow-y-auto">
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-[#78716C]">
              <Loader2 className="w-4 h-4 animate-spin text-[#5146E5]" />
              <span>Loading Media Library...</span>
            </div>
          ) : fetchError ? (
            <p className="py-10 text-center text-xs text-rose-600 dark:text-rose-400">
              {fetchError}
            </p>
          ) : items.length === 0 ? (
            <p className="py-10 text-center text-xs text-[#78716C]">
              No registered image assets found in Media Library yet.
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {items.map((item) => {
                const thumbUrl = toPublicMediaUrl(item.url, { width: 400, fallback: item.url });
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelect(item)}
                    className="group rounded-xl border border-[#EAE5DC] dark:border-[#2B2723] overflow-hidden text-left hover:border-[#5146E5] transition-all cursor-pointer"
                  >
                    <div className="aspect-square bg-[#141210] relative overflow-hidden">
                      <img
                        src={thumbUrl}
                        alt={item.alt || item.originalName || item.filename}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                    </div>
                    <div className="p-2">
                      <p className="text-[11px] font-medium truncate text-[#1C2434] dark:text-[#F5F5F4]">
                        {item.originalName || item.filename}
                      </p>
                      <p className="text-[10px] text-[#78716C] truncate">
                        {item.width && item.height ? `${item.width}×${item.height}` : item.folder}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
