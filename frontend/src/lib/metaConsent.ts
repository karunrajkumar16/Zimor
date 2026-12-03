'use client';

import { useEffect, useState } from 'react';

export type MetaTrackingConsentState = 'granted' | 'denied';
export type CookieConsentDecision = 'undecided' | 'granted' | 'denied';

export interface ZimorCookiePreferences {
  essential: true;
  analyticsAndMarketing: boolean;
  decision: CookieConsentDecision;
  updatedAt?: string;
}

const PREFS_STORAGE_KEY = 'zimor_cookie_consent_v2';
const LEGACY_CONSENT_STORAGE_KEY = 'zimor_tracking_consent_v1';
const CONSENT_COOKIE_NAME = 'zimor_tracking_consent';
export const META_CONSENT_CHANGED_EVENT = 'zimor:meta-consent-changed';
export const OPEN_COOKIE_PREFERENCES_EVENT = 'zimor:open-cookie-preferences';

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

function writeConsentCookie(value: MetaTrackingConsentState) {
  if (typeof document === 'undefined') return;
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${CONSENT_COOKIE_NAME}=${encodeURIComponent(value)}; path=/; max-age=31536000; SameSite=Lax${secure}`;
}

export function isGlobalPrivacyControlEnabled(): boolean {
  if (typeof navigator === 'undefined') return false;
  return Boolean((navigator as any).globalPrivacyControl === true);
}

export function getCookiePreferences(): ZimorCookiePreferences {
  const defaultPrefs: ZimorCookiePreferences = {
    essential: true,
    analyticsAndMarketing: false,
    decision: 'undecided',
  };

  if (typeof window === 'undefined') return defaultPrefs;

  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && (parsed.decision === 'granted' || parsed.decision === 'denied')) {
        const granted = parsed.decision === 'granted' && parsed.analyticsAndMarketing === true;
        return {
          essential: true,
          analyticsAndMarketing: granted,
          decision: granted ? 'granted' : 'denied',
          updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : undefined,
        };
      }
    }
  } catch {
    // Ignore storage read failures
  }

  const cookieVal = readCookie(CONSENT_COOKIE_NAME);
  if (cookieVal === 'granted' || cookieVal === 'denied') {
    return {
      essential: true,
      analyticsAndMarketing: cookieVal === 'granted',
      decision: cookieVal,
    };
  }

  if (isGlobalPrivacyControlEnabled()) {
    return {
      essential: true,
      analyticsAndMarketing: false,
      decision: 'denied',
    };
  }

  return defaultPrefs;
}

export function getCookieConsentDecision(): CookieConsentDecision {
  return getCookiePreferences().decision;
}

export function hasSavedMetaConsentChoice(): boolean {
  const decision = getCookieConsentDecision();
  return decision === 'granted' || decision === 'denied';
}

/**
 * Prior-consent model: non-essential Meta tracking stays DISABLED until
 * the visitor explicitly consents (`decision === 'granted'`).
 */
export function hasMetaTrackingConsent(): boolean {
  if (typeof window === 'undefined') return false;
  const prefs = getCookiePreferences();
  return prefs.decision === 'granted' && prefs.analyticsAndMarketing === true;
}

export function getMetaTrackingConsent(): MetaTrackingConsentState {
  return hasMetaTrackingConsent() ? 'granted' : 'denied';
}

export function saveCookiePreferences(analyticsAndMarketing: boolean): ZimorCookiePreferences {
  const choice: MetaTrackingConsentState = analyticsAndMarketing ? 'granted' : 'denied';
  const prefs: ZimorCookiePreferences = {
    essential: true,
    analyticsAndMarketing,
    decision: choice,
    updatedAt: new Date().toISOString(),
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
      window.localStorage.setItem(LEGACY_CONSENT_STORAGE_KEY, choice);
    } catch {
      // Ignore storage write failures
    }
    writeConsentCookie(choice);

    if (typeof (window as any).fbq === 'function') {
      try {
        (window as any).fbq('consent', choice === 'granted' ? 'grant' : 'revoke');
      } catch {
        // Ignore Meta Pixel consent API errors
      }
    }

    window.dispatchEvent(
      new CustomEvent(META_CONSENT_CHANGED_EVENT, { detail: { consent: choice, prefs } })
    );
  }

  return prefs;
}

export function setMetaTrackingConsent(choice: MetaTrackingConsentState): void {
  saveCookiePreferences(choice === 'granted');
}

export function acceptAllCookies(): ZimorCookiePreferences {
  return saveCookiePreferences(true);
}

export function rejectNonEssentialCookies(): ZimorCookiePreferences {
  return saveCookiePreferences(false);
}

export function openMetaCookiePreferences(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OPEN_COOKIE_PREFERENCES_EVENT));
}

export function useMetaTrackingConsent(): boolean {
  const [granted, setGranted] = useState<boolean>(false);

  useEffect(() => {
    setGranted(hasMetaTrackingConsent());
    const sync = () => setGranted(hasMetaTrackingConsent());
    window.addEventListener(META_CONSENT_CHANGED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(META_CONSENT_CHANGED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return granted;
}
