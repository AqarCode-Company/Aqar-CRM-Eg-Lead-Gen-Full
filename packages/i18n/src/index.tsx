import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import arMessages from './ar.json';
import enMessages from './en.json';

export type Locale = 'ar' | 'en';
type Messages = typeof arMessages;

const MESSAGES: Record<Locale, Messages> = {
  ar: arMessages,
  en: enMessages,
};

interface I18nContextValue {
  locale: Locale;
  dir: 'rtl' | 'ltr';
  setLocale: (locale: Locale) => void;
  t: (path: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

const STORAGE_KEY = 'aqarcode_crm_locale';

function resolvePath(obj: unknown, path: string): string {
  const parts = path.split('.');
  let cur: unknown = obj;
  for (const part of parts) {
    if (cur && typeof cur === 'object' && part in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return path;
    }
  }
  return typeof cur === 'string' ? cur : path;
}

function readSavedLocale(): Locale | null {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === 'en' || saved === 'ar' ? saved : null;
  } catch {
    return null;
  }
}

export function I18nProvider({
  children,
  initialLocale,
  onLocaleApplied,
}: {
  children: React.ReactNode;
  /** Server-provided cookie locale; it wins over localStorage during App Router hydration. */
  initialLocale?: Locale;
  /**
   * Called once the locale a person picked has been written to the cookie, so the host can render
   * the route again. Server-rendered metadata (title, description, `lang`) is read from that cookie,
   * so without this the page changes language and its title does not.
   */
  onLocaleApplied?: () => void;
}) {
  // The first render has to be the one the server produced, or React throws the server's HTML away
  // and re-renders the tree. The server cannot read localStorage, so reading it here made the server
  // paint Arabic and the browser's first paint English for anyone who had saved English. The
  // server's locale wins that first paint; the saved preference is applied once, after hydration,
  // and only when the server had no locale of its own to give.
  const [locale, setLocaleState] = useState<Locale>(initialLocale ?? 'ar');
  const savedLocaleApplied = useRef(false);
  // Set by `setLocale` and cleared by the effect that persists the choice, so a first paint, or the
  // one pass that adopts a saved preference, never asks the host to render again.
  const localeSelectedByUser = useRef(false);
  const onLocaleAppliedRef = useRef(onLocaleApplied);
  onLocaleAppliedRef.current = onLocaleApplied;

  const dir: 'rtl' | 'ltr' = locale === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    if (!savedLocaleApplied.current) {
      savedLocaleApplied.current = true;
      if (!initialLocale) {
        const saved = readSavedLocale();
        if (saved && saved !== locale) {
          // The pass that applies the preference publishes it, not this one: persisting the
          // pre-adoption locale would overwrite the very preference being applied.
          setLocaleState(saved);
          return;
        }
      }
    }
    document.documentElement.lang = locale;
    document.documentElement.dir = dir;
    try {
      localStorage.setItem(STORAGE_KEY, locale);
    } catch {
      // ignore storage errors
    }
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `locale=${locale}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
    if (localeSelectedByUser.current) {
      localeSelectedByUser.current = false;
      onLocaleAppliedRef.current?.();
    }
  }, [locale, dir, initialLocale]);

  const setLocale = useCallback((next: Locale) => {
    localeSelectedByUser.current = true;
    setLocaleState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const t = useCallback(
    (path: string) => resolvePath(MESSAGES[locale], path),
    [locale],
  );

  return (
    <I18nContext.Provider value={{ locale, dir, setLocale, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within I18nProvider');
  }
  return ctx;
}

/**
 * The same context, for a primitive that may render outside the provider (a test, a
 * story, a piece of the login screen). It falls back to Arabic rather than throwing, so a
 * shared control never has to hardcode a label to stay usable.
 */
export function useOptionalI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (ctx) return ctx;
  return {
    locale: 'ar',
    dir: 'rtl',
    setLocale: () => {},
    t: (path: string) => resolvePath(MESSAGES.ar, path),
  };
}
