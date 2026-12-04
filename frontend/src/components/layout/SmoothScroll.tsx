'use client';

import React, { createContext, useContext, useEffect, useRef, useCallback, useMemo } from 'react';
import { usePathname } from 'next/navigation';
import type Lenis from 'lenis';

interface SmoothScrollContextType {
  lenis: Lenis | null;
  scrollTo: (
    target: string | number | HTMLElement,
    options?: { offset?: number; duration?: number; immediate?: boolean }
  ) => void;
}

const SmoothScrollContext = createContext<SmoothScrollContextType>({
  lenis: null,
  scrollTo: () => {},
});

export const useLenisScroll = () => useContext(SmoothScrollContext);

interface SmoothScrollProps {
  children: React.ReactNode;
}

function scrollElementNatively(target: string | number | HTMLElement, offset = 0, immediate = false) {
  if (typeof window === 'undefined') return;
  if (typeof target === 'number') {
    window.scrollTo({ top: target + offset, behavior: immediate ? 'auto' : 'smooth' });
    return;
  }
  const el =
    typeof target === 'string'
      ? document.getElementById(target.replace(/^#/, '')) || document.querySelector(target)
      : target;
  if (el instanceof HTMLElement) {
    const top = el.getBoundingClientRect().top + window.scrollY + offset;
    window.scrollTo({ top, behavior: immediate ? 'auto' : 'smooth' });
  }
}

export function SmoothScroll({ children }: SmoothScrollProps) {
  const lenisRef = useRef<Lenis | null>(null);
  const wakeRafRef = useRef<() => void>(() => {});
  const pathname = usePathname();

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const isFinePointer = window.matchMedia('(pointer: fine)').matches;
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const useLenisDesktop = isFinePointer && !prefersReducedMotion;

    let lenis: Lenis | null = null;
    let rafId: number | null = null;
    let idleTimeout: ReturnType<typeof setTimeout> | null = null;
    let isCancelled = false;

    const stopRaf = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (idleTimeout !== null) {
        clearTimeout(idleTimeout);
        idleTimeout = null;
      }
    };

    const scheduleIdleStop = () => {
      if (idleTimeout !== null) clearTimeout(idleTimeout);
      idleTimeout = setTimeout(() => {
        if (!lenis?.isScrolling) {
          stopRaf();
        } else {
          scheduleIdleStop();
        }
      }, 1000);
    };

    const startRaf = () => {
      if (!lenis || isCancelled) return;
      if (rafId === null) {
        const raf = (time: number) => {
          if (isCancelled || !lenis) {
            rafId = null;
            return;
          }
          lenis.raf(time);
          rafId = requestAnimationFrame(raf);
        };
        rafId = requestAnimationFrame(raf);
      }
      scheduleIdleStop();
    };

    wakeRafRef.current = startRaf;

    if (useLenisDesktop) {
      // Defer Lenis initialization cleanly until after first paint so hydration/LCP remain instant
      const initLenis = () => {
        import('lenis')
          .then((mod) => {
            if (isCancelled) return;
            const LenisConstructor = mod.default || mod;
            if (typeof LenisConstructor === 'function') {
              lenis = new (LenisConstructor as any)({
                lerp: 0.08,
                smoothWheel: true,
                wheelMultiplier: 0.84,
                touchMultiplier: 1.0,
                syncTouch: false,
                infinite: false,
                autoResize: true,
              });
              lenisRef.current = lenis;
            }
          })
          .catch(() => {});
      };

      const onInputWake = () => {
        if (!lenisRef.current) return;
        startRaf();
      };

      window.addEventListener('wheel', onInputWake, { passive: true });
      window.addEventListener('scroll', onInputWake, { passive: true });
      window.addEventListener('keydown', onInputWake, { passive: true });

      const idleId =
        typeof (window as any).requestIdleCallback === 'function'
          ? (window as any).requestIdleCallback(initLenis, { timeout: 1200 })
          : setTimeout(initLenis, 250);

      // Intercept in-page hash links for smooth anchor gliding
      const handleAnchorClick = (e: MouseEvent) => {
        const target = (e.target as HTMLElement).closest('a');
        if (!target) return;
        const href = target.getAttribute('href');
        if (!href) return;

        if (href.startsWith('#') && href.length > 1) {
          const el = document.getElementById(href.slice(1)) || document.querySelector(href);
          if (el instanceof HTMLElement) {
            e.preventDefault();
            const header = document.querySelector('header');
            const headerOffset = header ? -header.offsetHeight : -80;
            if (lenisRef.current) {
              startRaf();
              lenisRef.current.scrollTo(el, { offset: headerOffset, duration: 0.9 });
            } else {
              scrollElementNatively(el, headerOffset);
            }
            window.history.pushState(null, '', href);
            window.dispatchEvent(new HashChangeEvent('hashchange'));
          }
        } else if (href.includes('#')) {
          const [targetPathWithQuery, hash] = href.split('#');
          const targetPath = targetPathWithQuery.split('?')[0];
          const currentPath = window.location.pathname;
          if (hash && (targetPath === currentPath || targetPath === '')) {
            const el = document.getElementById(hash);
            if (el instanceof HTMLElement) {
              e.preventDefault();
              const header = document.querySelector('header');
              const headerOffset = header ? -header.offsetHeight : -80;
              if (lenisRef.current) {
                startRaf();
                lenisRef.current.scrollTo(el, { offset: headerOffset, duration: 0.9 });
              } else {
                scrollElementNatively(el, headerOffset);
              }
              window.history.pushState(null, '', href);
              window.dispatchEvent(new HashChangeEvent('hashchange'));
            }
          }
        }
      };

      document.addEventListener('click', handleAnchorClick, { capture: true });

      return () => {
        isCancelled = true;
        if (typeof (window as any).cancelIdleCallback === 'function' && typeof idleId === 'number') {
          (window as any).cancelIdleCallback(idleId);
        } else {
          clearTimeout(idleId as ReturnType<typeof setTimeout>);
        }
        window.removeEventListener('wheel', onInputWake);
        window.removeEventListener('scroll', onInputWake);
        window.removeEventListener('keydown', onInputWake);
        document.removeEventListener('click', handleAnchorClick, { capture: true });
        stopRaf();
        lenis?.destroy();
        lenisRef.current = null;
      };
    }

    // Touch / Mobile / Reduced-motion fast native anchor handling (zero Lenis bundle or RAF overhead)
    const handleNativeAnchorClick = (e: MouseEvent) => {
      const target = (e.target as HTMLElement).closest('a');
      if (!target) return;
      const href = target.getAttribute('href');
      if (!href) return;

      if (href.startsWith('#') && href.length > 1) {
        const el = document.getElementById(href.slice(1)) || document.querySelector(href);
        if (el instanceof HTMLElement) {
          e.preventDefault();
          const header = document.querySelector('header');
          const headerOffset = header ? -header.offsetHeight : -72;
          scrollElementNatively(el, headerOffset, prefersReducedMotion);
          window.history.pushState(null, '', href);
          window.dispatchEvent(new HashChangeEvent('hashchange'));
        }
      } else if (href.includes('#')) {
        const [targetPathWithQuery, hash] = href.split('#');
        const targetPath = targetPathWithQuery.split('?')[0];
        if (hash && (targetPath === window.location.pathname || targetPath === '')) {
          const el = document.getElementById(hash);
          if (el instanceof HTMLElement) {
            e.preventDefault();
            const header = document.querySelector('header');
            const headerOffset = header ? -header.offsetHeight : -72;
            scrollElementNatively(el, headerOffset, prefersReducedMotion);
            window.history.pushState(null, '', href);
            window.dispatchEvent(new HashChangeEvent('hashchange'));
          }
        }
      }
    };

    document.addEventListener('click', handleNativeAnchorClick, { capture: true });
    return () => {
      isCancelled = true;
      document.removeEventListener('click', handleNativeAnchorClick, { capture: true });
    };
  }, []);

  // Route-change hash scrolling & scroll reset
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const timers: ReturnType<typeof setTimeout>[] = [];
    let cancelled = false;

    let storedSection: string | null = null;
    try {
      storedSection =
        sessionStorage.getItem('scroll_to_section') || sessionStorage.getItem('scroll_to_profession');
    } catch {
      // Ignore storage access errors
    }

    const isTargeted =
      window.location.hash.includes('everyday') ||
      window.location.hash.includes('work') ||
      window.location.hash.includes('travel') ||
      window.location.hash.includes('lifestyle') ||
      window.location.hash.includes('profession') ||
      window.location.hash.includes('corporate') ||
      window.location.hash.includes('tech-transit') ||
      window.location.hash.includes('creative') ||
      window.location.search.includes('section=') ||
      storedSection !== null;

    if (isTargeted) {
      try {
        sessionStorage.removeItem('scroll_to_section');
        sessionStorage.removeItem('scroll_to_profession');
      } catch {
        // Ignore
      }
      let attempts = 0;
      let targetId = window.location.hash ? window.location.hash.slice(1) : '';
      if (!targetId && storedSection) targetId = storedSection;
      if (!targetId && window.location.search.includes('section=')) {
        const match = window.location.search.match(/section=([a-zA-Z0-9_-]+)/);
        if (match) targetId = match[1];
      }
      if (!targetId) targetId = 'lifestyle';

      if (targetId === 'corporate-executive') targetId = 'everyday';
      if (targetId === 'tech-transit') targetId = 'work';
      if (targetId === 'creative-studio') targetId = 'travel';
      if (targetId === 'profession') targetId = 'lifestyle';

      const pollAndScroll = () => {
        if (cancelled) return;
        const el =
          document.getElementById(targetId) ||
          document.getElementById('lifestyle') ||
          document.getElementById('profession');
        if (el) {
          const header = document.querySelector('header');
          const headerOffset = header ? -header.offsetHeight : -80;
          if (lenisRef.current) {
            wakeRafRef.current();
            lenisRef.current.scrollTo(el, { offset: headerOffset, duration: 0.9 });
          } else {
            scrollElementNatively(el, headerOffset);
          }
        } else if (attempts < 25) {
          attempts++;
          timers.push(setTimeout(pollAndScroll, 50));
        }
      };
      timers.push(setTimeout(pollAndScroll, 60));
      return () => {
        cancelled = true;
        timers.forEach(clearTimeout);
      };
    }

    if (window.location.hash) {
      const hashId = window.location.hash.slice(1);
      let attempts = 0;
      const pollAndScroll = () => {
        if (cancelled) return;
        const el = document.getElementById(hashId);
        if (el) {
          const header = document.querySelector('header');
          const headerOffset = header ? -header.offsetHeight : -80;
          if (lenisRef.current) {
            wakeRafRef.current();
            lenisRef.current.scrollTo(el, { offset: headerOffset, duration: 0.9 });
          } else {
            scrollElementNatively(el, headerOffset);
          }
        } else if (attempts < 25) {
          attempts++;
          timers.push(setTimeout(pollAndScroll, 50));
        }
      };
      timers.push(setTimeout(pollAndScroll, 60));
      return () => {
        cancelled = true;
        timers.forEach(clearTimeout);
      };
    }

    if (lenisRef.current) {
      lenisRef.current.scrollTo(0, { immediate: true });
    } else {
      window.scrollTo(0, 0);
    }
  }, [pathname]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleHashChange = () => {
      const hash = window.location.hash ? window.location.hash.slice(1) : '';
      if (!hash) return;
      let targetId = hash;
      if (targetId === 'corporate-executive') targetId = 'everyday';
      if (targetId === 'tech-transit') targetId = 'work';
      if (targetId === 'creative-studio') targetId = 'travel';
      if (targetId === 'profession') targetId = 'lifestyle';

      const el =
        document.getElementById(targetId) ||
        document.getElementById('lifestyle') ||
        document.getElementById('profession');
      if (el) {
        const header = document.querySelector('header');
        const headerOffset = header ? -header.offsetHeight : -80;
        if (lenisRef.current) {
          wakeRafRef.current();
          lenisRef.current.scrollTo(el, { offset: headerOffset, duration: 0.9 });
        } else {
          scrollElementNatively(el, headerOffset);
        }
      }
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const scrollTo = useCallback(
    (
      target: string | number | HTMLElement,
      options?: { offset?: number; duration?: number; immediate?: boolean }
    ) => {
      if (lenisRef.current) {
        wakeRafRef.current();
        lenisRef.current.scrollTo(target, options);
      } else {
        scrollElementNatively(target, options?.offset || 0, Boolean(options?.immediate));
      }
    },
    []
  );

  const value = useMemo(() => ({ lenis: lenisRef.current, scrollTo }), [scrollTo]);

  return <SmoothScrollContext.Provider value={value}>{children}</SmoothScrollContext.Provider>;
}
