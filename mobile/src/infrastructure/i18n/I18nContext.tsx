import React, { createContext, useContext, useMemo, useState } from "react";

import { readPreference, writePreference } from "../storage/preferences";
import {
  parseLocale,
  translate,
  type Locale,
  type TranslationKey,
} from "./translations";

const LOCALE_STORAGE_KEY = "nanostreet.locale";

interface I18nContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    return parseLocale(readPreference(LOCALE_STORAGE_KEY)) ?? "en";
  });

  const value = useMemo<I18nContextValue>(() => {
    function setLocale(next: Locale) {
      setLocaleState(next);
      writePreference(LOCALE_STORAGE_KEY, next);
    }

    function t(
      key: TranslationKey,
      params?: Record<string, string | number>,
    ): string {
      return translate(locale, key, params);
    }

    return { locale, setLocale, t };
  }, [locale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used inside I18nProvider");
  }
  return ctx;
}
