'use client';

import React, { Suspense, useEffect } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { bootstrapAndInitMetaPixel, trackMetaPageView } from '@/lib/metaPixel';
import { useMetaTrackingConsent } from '@/lib/metaConsent';

function MetaPixelRouteTracker({ pixelId }: { pixelId: string }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchStr = searchParams?.toString() || '';
  const hasConsent = useMetaTrackingConsent();

  useEffect(() => {
    if (!pathname || pathname.startsWith('/admin')) return;
    if (!hasConsent) {
      if (typeof window !== 'undefined') {
        window.__zimorMetaLastPageViewUrl = undefined;
      }
      return;
    }

    bootstrapAndInitMetaPixel(pixelId);
    const fullRoute = searchStr ? `${pathname}?${searchStr}` : pathname;
    trackMetaPageView(fullRoute);
  }, [pixelId, pathname, searchStr, hasConsent]);

  return null;
}

export function MetaPixel({ pixelId }: { pixelId: string }) {
  const cleanPixelId = (pixelId || '1565867585601395').trim();
  if (!cleanPixelId) return null;

  return (
    <Suspense fallback={null}>
      <MetaPixelRouteTracker pixelId={cleanPixelId} />
    </Suspense>
  );
}
