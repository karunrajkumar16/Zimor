'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';

interface UseCheckoutNavigationOptions {
  hasItems: boolean;
  shouldPrefetch?: boolean;
  onBeforeNavigate?: () => void;
  onArrivedAtCheckout?: () => void;
}

/**
 * Shared first-click-safe checkout navigation hook for CartDrawer, /cart, and Quick Buy Now.
 * - Proactively prefetches /checkout while items are present.
 * - Deduplicates rapid double clicks without losing the first valid click.
 * - Falls back to hard location navigation if Next.js soft RSC transition stalls on slow networks.
 * - Automatically resets locks on route arrival or browser bfcache pageshow restore.
 */
export function useCheckoutNavigation({
  hasItems,
  shouldPrefetch = true,
  onBeforeNavigate,
  onArrivedAtCheckout,
}: UseCheckoutNavigationOptions) {
  const router = useRouter();
  const pathname = usePathname();
  const [isProceeding, setIsProceeding] = useState(false);
  const [navigationError, setNavigationError] = useState<string | null>(null);

  const inFlightRef = useRef(false);
  const fallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prefetchedRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (fallbackTimerRef.current !== null) {
      clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
  }, []);

  const resetNavigation = useCallback(() => {
    clearTimer();
    inFlightRef.current = false;
    setIsProceeding(false);
  }, [clearTimer]);

  // Proactively warm up /checkout route bundle
  useEffect(() => {
    if (!hasItems || !shouldPrefetch || prefetchedRef.current) return;
    prefetchedRef.current = true;
    try {
      router.prefetch('/checkout');
    } catch {
      // Best-effort prefetch
    }
  }, [hasItems, shouldPrefetch, router]);

  // Reset and run post-arrival callback cleanly once /checkout route activates
  useEffect(() => {
    if (pathname === '/checkout') {
      resetNavigation();
      onArrivedAtCheckout?.();
    }
  }, [pathname, resetNavigation, onArrivedAtCheckout]);

  // Always restore interactive state when returning via browser Back/Forward cache
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePageShow = () => {
      resetNavigation();
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => {
      window.removeEventListener('pageshow', handlePageShow);
      clearTimer();
    };
  }, [resetNavigation, clearTimer]);

  const goToCheckout = useCallback(
    (e?: React.SyntheticEvent) => {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      if (inFlightRef.current) return;

      if (!hasItems) {
        setNavigationError('Your shopping bag is currently empty.');
        return;
      }

      setNavigationError(null);
      inFlightRef.current = true;
      setIsProceeding(true);

      try {
        onBeforeNavigate?.();
      } catch {
        // Non-fatal pre-navigation hook
      }

      if (pathname === '/checkout') {
        resetNavigation();
        onArrivedAtCheckout?.();
        return;
      }

      try {
        router.push('/checkout');
      } catch {
        // Fallback immediately below if router.push throws synchronously
        if (typeof window !== 'undefined') {
          window.location.assign('/checkout');
          return;
        }
      }

      // Guard against hung client-side RSC chunk fetches on slow networks
      clearTimer();
      fallbackTimerRef.current = setTimeout(() => {
        if (typeof window !== 'undefined' && window.location.pathname !== '/checkout') {
          window.location.assign('/checkout');
        } else {
          resetNavigation();
        }
      }, 2800);
    },
    [hasItems, onArrivedAtCheckout, onBeforeNavigate, pathname, router, resetNavigation, clearTimer]
  );

  return {
    isProceeding,
    navigationError,
    setNavigationError,
    goToCheckout,
    resetNavigation,
  };
}
