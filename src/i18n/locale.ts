/**
 * Locale detection and persistence.
 *
 * The app ships exactly two locales. A first visit follows the browser
 * preference (`navigator.languages`, then `navigator.language`); any Portuguese
 * tag maps to PT-BR, any English tag to EN-US, and anything else falls back to
 * EN-US. An explicit choice is stored under one versioned key so it wins over
 * detection on the next load. Every browser access is guarded so the module is
 * safe to import in node tests and restricted runtimes.
 */

/** The one versioned key the locale preference owns. */
export const LOCALE_STORAGE_KEY = 'roadmap.locale.v1'

/** Locales the app can render, in menu order. */
export const SUPPORTED_LOCALES = ['pt-BR', 'en-US'] as const

/** A supported locale tag. */
export type Locale = (typeof SUPPORTED_LOCALES)[number]

/**
 * Flag per locale: locale metadata, not dictionary copy (a flag has no
 * translatable key). Windows may render the pair as "BR"/"US" instead.
 */
export const LOCALE_FLAGS: Record<Locale, string> = {
  'pt-BR': '🇧🇷',
  'en-US': '🇺🇸',
}

/** Fallback used whenever nothing else can be resolved. */
export const DEFAULT_LOCALE: Locale = 'en-US'

/** The minimal `navigator` surface detection needs. */
export interface NavigatorLanguage {
  languages?: readonly string[]
  language?: string
}

/**
 * Normalize an arbitrary tag onto a supported locale.
 *
 * `pt`, `pt-BR`, `pt-PT` and any other `pt-*` become PT-BR; `en` and any
 * `en-*` become EN-US. Unknown or non-string values return `undefined` so the
 * caller can keep looking.
 */
export function normalizeLocale(value: unknown): Locale | undefined {
  if (typeof value !== 'string') return undefined
  const tag = value.trim().toLowerCase()
  if (!tag) return undefined
  if (tag === 'pt' || tag.startsWith('pt-')) return 'pt-BR'
  if (tag === 'en' || tag.startsWith('en-')) return 'en-US'
  return undefined
}

/** Read the global `navigator` without throwing when it is absent or blocked. */
function currentNavigator(): NavigatorLanguage | undefined {
  try {
    return typeof navigator === 'undefined' ? undefined : navigator
  } catch {
    return undefined
  }
}

/**
 * Detect the best locale for the current browser.
 *
 * Pass `null` to model a missing `navigator` (the default argument is only used
 * when the argument is omitted, so tests can be explicit). The first supported
 * entry wins; an empty/unsupported list falls back to EN-US.
 */
export function detectLocale(
  nav: NavigatorLanguage | null | undefined = currentNavigator(),
): Locale {
  if (!nav) return DEFAULT_LOCALE

  const candidates: unknown[] = Array.isArray(nav.languages) ? [...nav.languages] : []
  if (nav.language) candidates.push(nav.language)

  for (const candidate of candidates) {
    const match = normalizeLocale(candidate)
    if (match) return match
  }
  return DEFAULT_LOCALE
}

/**
 * Access `localStorage` defensively: absent under node tests/SSR and can throw
 * in private-mode sandboxes.
 */
function getStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage
  } catch {
    return undefined
  }
}

/** Read the persisted explicit choice, ignoring corrupt or blocked storage. */
export function loadStoredLocale(): Locale | undefined {
  const storage = getStorage()
  if (!storage) return undefined

  try {
    return normalizeLocale(storage.getItem(LOCALE_STORAGE_KEY))
  } catch {
    return undefined
  }
}

/**
 * Persist an explicit choice. Returns false when storage is absent, blocked or
 * full; the caller keeps the in-memory value either way.
 */
export function saveLocale(locale: Locale): boolean {
  const storage = getStorage()
  if (!storage) return false

  try {
    storage.setItem(LOCALE_STORAGE_KEY, locale)
    return true
  } catch {
    return false
  }
}

/**
 * Resolve the locale for the first render: a valid stored choice wins, then
 * browser detection, then EN-US.
 */
export function resolveInitialLocale(): Locale {
  return loadStoredLocale() ?? detectLocale()
}
