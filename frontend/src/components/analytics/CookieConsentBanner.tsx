'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { X, ShieldCheck, SlidersHorizontal, Check } from 'lucide-react';
import { useCart } from '@/context/CartContext';
import {
  OPEN_COOKIE_PREFERENCES_EVENT,
  acceptAllCookies,
  getCookieConsentDecision,
  getCookiePreferences,
  rejectNonEssentialCookies,
  saveCookiePreferences,
} from '@/lib/metaConsent';

const BANNER_DISMISSED_SESSION_KEY = 'zimor_cookie_banner_dismissed_v2';

export function CookieConsentBanner() {
  const pathname = usePathname();
  const { isCartDrawerOpen } = useCart();
  const [isVisible, setIsVisible] = useState(false);
  const [showPreferences, setShowPreferences] = useState(false);
  const [analyticsEnabled, setAnalyticsEnabled] = useState(false);

  useEffect(() => {
    const prefs = getCookiePreferences();
    setAnalyticsEnabled(prefs.analyticsAndMarketing);

    const decision = getCookieConsentDecision();
    let dismissedThisSession = false;
    try {
      dismissedThisSession = window.sessionStorage.getItem(BANNER_DISMISSED_SESSION_KEY) === '1';
    } catch {
      // Ignore storage access errors
    }

    if (decision === 'undecided' && !dismissedThisSession && !pathname?.startsWith('/admin')) {
      setIsVisible(true);
    }

    const handleOpenPreferences = () => {
      const latest = getCookiePreferences();
      setAnalyticsEnabled(latest.analyticsAndMarketing);
      setShowPreferences(true);
      setIsVisible(true);
    };

    window.addEventListener(OPEN_COOKIE_PREFERENCES_EVENT, handleOpenPreferences);
    return () => {
      window.removeEventListener(OPEN_COOKIE_PREFERENCES_EVENT, handleOpenPreferences);
    };
  }, [pathname]);

  if (!isVisible || isCartDrawerOpen || pathname?.startsWith('/admin')) return null;

  const markDismissedForSession = () => {
    try {
      window.sessionStorage.setItem(BANNER_DISMISSED_SESSION_KEY, '1');
    } catch {
      // Ignore storage access errors
    }
    setIsVisible(false);
    setShowPreferences(false);
  };

  const handleAcceptAll = () => {
    acceptAllCookies();
    setAnalyticsEnabled(true);
    markDismissedForSession();
  };

  const handleRejectNonEssential = () => {
    rejectNonEssentialCookies();
    setAnalyticsEnabled(false);
    markDismissedForSession();
  };

  const handleSavePreferences = () => {
    saveCookiePreferences(analyticsEnabled);
    markDismissedForSession();
  };

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label="Cookie Consent and Privacy Preferences"
      data-testid="cookie-consent-banner"
      className={`fixed left-3 right-3 sm:left-5 sm:right-auto sm:max-w-md z-40 bg-white border border-neutral-300 shadow-2xl p-4 sm:p-5 text-ink ${
        pathname?.startsWith('/product/') ? 'bottom-20 lg:bottom-5' : 'bottom-3 sm:bottom-5'
      }`}
    >
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="flex items-center gap-1.5 text-[11px] font-primary font-semibold uppercase tracking-wider text-black">
          <ShieldCheck className="w-4 h-4 text-black shrink-0" />
          <span>Cookie &amp; Privacy Settings</span>
        </div>
        <button
          type="button"
          onClick={markDismissedForSession}
          className="text-ink-muted hover:text-ink p-1 -mr-1 -mt-1 transition-colors cursor-pointer"
          aria-label="Close cookie banner (keeps non-essential cookies disabled)"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <p className="text-[11.5px] sm:text-xs font-secondary text-ink-secondary leading-relaxed mb-3">
        We use essential cookies to keep your shopping bag, login session, and Razorpay checkout working. With your permission, we also use Meta Pixel analytics to measure campaigns.{' '}
        <Link href="/privacy-policy" className="underline text-black hover:text-ink-muted">
          Privacy Policy
        </Link>
        .
      </p>

      {showPreferences && (
        <div className="mb-3 space-y-2 border-t border-b border-line py-3 text-xs">
          {/* Strictly Necessary Cookies */}
          <div className="flex items-start justify-between gap-3 p-2.5 bg-neutral-50 border border-line/70">
            <div>
              <p className="font-semibold text-ink text-[11.5px] flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span>Essential Cookies</span>
              </p>
              <p className="text-[11px] text-ink-muted mt-0.5">
                Required for shopping bag, account sign-in, security, and Razorpay checkout.
              </p>
            </div>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 shrink-0">
              Always Active
            </span>
          </div>

          {/* Analytics & Marketing Cookies */}
          <label className="flex items-start justify-between gap-3 p-2.5 bg-white border border-line cursor-pointer">
            <div>
              <p className="font-semibold text-ink text-[11.5px]">
                Analytics &amp; Marketing (Meta Pixel)
              </p>
              <p className="text-[11px] text-ink-muted mt-0.5">
                Helps us understand product interest and measure advertising performance. Loaded only if enabled.
              </p>
            </div>
            <input
              type="checkbox"
              checked={analyticsEnabled}
              onChange={(e) => setAnalyticsEnabled(e.target.checked)}
              aria-label="Enable Analytics and Marketing Cookies"
              className="mt-1 h-4 w-4 accent-black shrink-0 cursor-pointer"
            />
          </label>
        </div>
      )}

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <button
          type="button"
          onClick={handleAcceptAll}
          data-testid="cookie-accept-all"
          className="flex-1 py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider bg-black text-white hover:bg-neutral-800 transition-colors cursor-pointer"
        >
          Accept All
        </button>

        <button
          type="button"
          onClick={handleRejectNonEssential}
          data-testid="cookie-reject-non-essential"
          className="flex-1 py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider border border-neutral-400 text-ink hover:border-black transition-colors cursor-pointer bg-white"
        >
          Reject Non-Essential
        </button>

        {showPreferences ? (
          <button
            type="button"
            onClick={handleSavePreferences}
            data-testid="cookie-save-preferences"
            className="sm:w-auto py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider border border-black text-black hover:bg-neutral-100 transition-colors cursor-pointer bg-white"
          >
            Save Preferences
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowPreferences(true)}
            data-testid="cookie-manage-preferences"
            className="sm:w-auto py-2 px-2.5 text-[11px] font-medium text-ink-secondary hover:text-black underline underline-offset-2 inline-flex items-center justify-center gap-1 transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-3 h-3 shrink-0" />
            <span>Manage</span>
          </button>
        )}
      </div>
    </div>
  );
}
