'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';

export interface AnnouncementItem {
  id?: string;
  text: string;
  link?: string;
  href?: string;
  enabled?: boolean;
}

const DEFAULT_ANNOUNCEMENTS: AnnouncementItem[] = [
  {
    text: '10% Off Your First Order.',
    href: '/shop',
  },
  {
    text: 'Free Standard Shipping on orders ₹2,000 and above.',
    href: '/policy',
  },
  {
    text: 'Discover the Latest Collection.',
    href: '/shop',
  },
];

const ANNOUNCEMENTS_CACHE_KEY = 'zimor_announcements_cache_v1';
const ANNOUNCEMENTS_CACHE_TTL_MS = 120_000;

export const AnnouncementBar: React.FC = () => {
  const [items, setItems] = useState<AnnouncementItem[]>(DEFAULT_ANNOUNCEMENTS);
  const [barEnabled, setBarEnabled] = useState<boolean>(true);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFading, setIsFading] = useState(false);

  // Fetch dynamic announcements with a brief session cache to avoid redundant mount requests
  useEffect(() => {
    let isMounted = true;

    const applyContentData = (contentData: any) => {
      if (!isMounted || !contentData) return;
      if (typeof contentData.enabled === 'boolean') {
        setBarEnabled(contentData.enabled);
      }
      if (Array.isArray(contentData.items) && contentData.items.length > 0) {
        const activeItems = contentData.items.filter(
          (it: any) => it.enabled !== false && Boolean(it.text?.trim())
        );
        if (activeItems.length > 0) {
          setItems(
            activeItems.map((it: any) => ({
              id: it.id,
              text: it.text.trim(),
              href: it.link || it.href || '/shop',
              enabled: it.enabled !== false,
            }))
          );
        }
      }
    };

    try {
      const rawCached = sessionStorage.getItem(ANNOUNCEMENTS_CACHE_KEY);
      if (rawCached) {
        const parsed = JSON.parse(rawCached);
        if (
          parsed &&
          typeof parsed.expiresAt === 'number' &&
          parsed.expiresAt > Date.now() &&
          parsed.contentData
        ) {
          applyContentData(parsed.contentData);
          return;
        }
      }
    } catch {
      // Ignore storage read errors
    }

    async function loadLiveAnnouncements() {
      try {
        const res = await apiFetch('/api/content/announcements');
        if (!res.ok) return;
        const data = await res.json();
        const contentData = data.content?.data;
        if (contentData) {
          applyContentData(contentData);
          try {
            sessionStorage.setItem(
              ANNOUNCEMENTS_CACHE_KEY,
              JSON.stringify({
                contentData,
                expiresAt: Date.now() + ANNOUNCEMENTS_CACHE_TTL_MS,
              })
            );
          } catch {
            // Ignore storage write errors
          }
        }
      } catch (err) {
        console.warn('Using default announcements fallback', err);
      }
    }

    loadLiveAnnouncements();
    return () => {
      isMounted = false;
    };
  }, []);

  // Auto-rotate on mobile (< 768px) every 3.2 seconds and react dynamically to viewport resize
  useEffect(() => {
    if (!items || items.length <= 1 || typeof window === 'undefined') return;
    const mobileMq = window.matchMedia('(max-width: 767px)');
    const reducedMq = window.matchMedia('(prefers-reduced-motion: reduce)');

    let timer: ReturnType<typeof setInterval> | null = null;
    let fadeTimeout: ReturnType<typeof setTimeout> | null = null;

    const syncRotation = () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      if (fadeTimeout) {
        clearTimeout(fadeTimeout);
        fadeTimeout = null;
      }
      if (
        !mobileMq.matches ||
        reducedMq.matches ||
        document.visibilityState === 'hidden'
      ) {
        setIsFading(false);
        return;
      }
      timer = setInterval(() => {
        setIsFading(true);
        fadeTimeout = setTimeout(() => {
          setCurrentIndex((prev) => (prev + 1) % items.length);
          setIsFading(false);
        }, 250);
      }, 3200);
    };

    syncRotation();
    mobileMq.addEventListener('change', syncRotation);
    reducedMq.addEventListener('change', syncRotation);
    document.addEventListener('visibilitychange', syncRotation);
    return () => {
      if (timer) clearInterval(timer);
      if (fadeTimeout) clearTimeout(fadeTimeout);
      mobileMq.removeEventListener('change', syncRotation);
      reducedMq.removeEventListener('change', syncRotation);
      document.removeEventListener('visibilitychange', syncRotation);
      mobileMq.removeEventListener('change', syncRotation);
      reducedMq.removeEventListener('change', syncRotation);
    };
  }, [items]);

  if (!barEnabled || items.length === 0) {
    return null;
  }

  const currentAnnouncement = items[currentIndex % items.length] || items[0];

  return (
    <aside
      aria-label="Announcement Bar"
      className="bg-[#000000] text-white py-2.5 px-4 border-b border-[#b4b4b4]/20 select-none overflow-hidden"
    >
      <div className="max-w-7xl mx-auto">
        {/* DESKTOP & TABLET (md+): All points displayed simultaneously */}
        <div className="hidden md:flex items-center justify-center gap-6 lg:gap-10 xl:gap-12 text-[11px] lg:text-[12px] font-medium tracking-wide">
          {items.map((item, idx) => (
            <Link
              key={(item.text || '') + idx}
              href={item.href || item.link || '/shop'}
              className="group inline-flex items-center text-white/90 hover:text-white transition-colors"
            >
              <span className="font-primary tracking-wide">
                {item.text}
              </span>
            </Link>
          ))}
        </div>

        {/* MOBILE (< md): Clean rotating ticker with smooth fade */}
        <div className="flex md:hidden items-center justify-center min-h-[18px] text-center">
          <Link
            href={currentAnnouncement.href || currentAnnouncement.link || '/shop'}
            className={`inline-flex items-center justify-center text-[10.5px] leading-tight font-medium tracking-wide text-white/90 hover:text-white transition-opacity duration-250 max-w-full ${
              isFading ? 'opacity-0' : 'opacity-100'
            }`}
          >
            <span className="font-primary tracking-wide truncate">
              {currentAnnouncement.text}
            </span>
          </Link>
        </div>
      </div>
    </aside>
  );
};
