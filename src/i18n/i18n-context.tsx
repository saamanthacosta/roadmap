/**
 * React binding for the dependency-free i18n layer.
 *
 * The provider owns the active locale: it starts from the persisted choice or
 * browser detection, persists explicit changes, and keeps the document `lang`
 * and title in sync. Components consume `{ locale, setLocale, t }` through
 * `useI18n()`; `t` falls back to EN-US for a missing key so the UI never shows
 * a blank or raw key.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { enUS } from '@/i18n/dictionaries/en-US'
import { ptBR } from '@/i18n/dictionaries/pt-BR'
import {
  detectLocale,
  loadStoredLocale,
  saveLocale,
  type Locale,
} from './locale'
import {
  translate,
  type Dictionary,
  type TranslationKey,
  type TranslationParams,
} from './translate'

const DICTIONARIES: Record<Locale, Dictionary> = {
  'en-US': enUS,
  'pt-BR': ptBR,
}

export interface I18nValue {
  /** Active locale. */
  locale: Locale
  /** Switch locale and persist the explicit choice (in memory if storage fails). */
  setLocale: (locale: Locale) => void
  /** Translate a message key, interpolating `{placeholders}`. */
  t: (key: TranslationKey, params?: TranslationParams) => string
}

const I18nContext = createContext<I18nValue | undefined>(undefined)

/** Stored choice wins, then browser detection, then EN-US. */
function initialLocale(): Locale {
  return loadStoredLocale() ?? detectLocale()
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale)

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next)
    // Persistence is best-effort: blocked storage still switches this session.
    saveLocale(next)
  }, [])

  const t = useCallback(
    (key: TranslationKey, params?: TranslationParams) =>
      translate(DICTIONARIES[locale], key, params),
    [locale],
  )

  useEffect(() => {
    if (typeof document === 'undefined') return
    document.documentElement.lang = locale
    document.title = t('app.title')
  }, [locale, t])

  const value = useMemo<I18nValue>(
    () => ({ locale, setLocale, t }),
    [locale, setLocale, t],
  )

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

/** Read the active locale and translator. Throws outside `I18nProvider`. */
export function useI18n(): I18nValue {
  const value = useContext(I18nContext)
  if (!value) throw new Error('useI18n must be used within an I18nProvider')
  return value
}
