'use client';

import React from 'react';
import { Info } from 'lucide-react';
import type { AdminUploadSpec } from '@/lib/adminMediaSpecs';

export function AdminUploadGuidelines({
  spec,
  compact = false,
  className = '',
}: {
  spec: AdminUploadSpec;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl border border-[#EAE5DC] dark:border-[#2B2723] bg-[#FAF9F6] dark:bg-[#141210] ${
        compact ? 'px-3 py-2 text-[11px]' : 'px-3.5 py-2.5 text-xs'
      } space-y-1.5 ${className}`}
    >
      <div className="flex items-center gap-1.5 font-medium text-[#1C2434] dark:text-[#E8E1DA]">
        <Info className="w-3.5 h-3.5 text-[#5146E5] dark:text-[#818CF8] shrink-0" />
        <span>Upload Guidelines — {spec.label}</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-[#5A534E] dark:text-[#B4B4B4]">
        <div>
          <span className="text-[#8C837A] dark:text-[#78716C]">Dimensions: </span>
          <strong className="font-medium text-[#1C2434] dark:text-[#E8E1DA]">
            {spec.recommendedDimensions}
          </strong>
        </div>
        <div>
          <span className="text-[#8C837A] dark:text-[#78716C]">Aspect Ratio: </span>
          <strong className="font-medium text-[#1C2434] dark:text-[#E8E1DA]">
            {spec.aspectRatio}
          </strong>
        </div>
        <div>
          <span className="text-[#8C837A] dark:text-[#78716C]">Formats: </span>
          <strong className="font-medium text-[#1C2434] dark:text-[#E8E1DA]">
            {spec.supportedFormats}
          </strong>
        </div>
        <div>
          <span className="text-[#8C837A] dark:text-[#78716C]">Max File Size: </span>
          <strong className="font-medium text-[#1C2434] dark:text-[#E8E1DA]">
            {spec.maxFileSizeLabel}
          </strong>
        </div>
      </div>

      <p className="text-[11px] text-[#78716C] dark:text-[#A8A29E] leading-relaxed">
        {spec.responsiveNote}
      </p>
    </div>
  );
}
