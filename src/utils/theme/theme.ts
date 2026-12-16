/**
 * Theme preference and OS-preference resolution.
 *
 * The app exposes three modes: `system` (default), `light` and `dark`. Only the
 * mode is persisted — never the resolved value — so `system` keeps following
 * the OS across reloads. Every browser access is guarded so the module is safe
 * to import in node tests and restricted runtimes.
 */

/** The one versioned key the theme preference owns. */
export const THEME_STORAGE_KEY = 'roadmap.theme.v1'

/** Theme modes in menu order. */
export const THEME_MODES = ['system', 'light', 'dark'] as const

/** A storage/selection mode. */
export type ThemeMode = (typeof THEME_MODES)[number]

/** The concrete theme actually applied to the document. */
export type ResolvedTheme = 'light' | 'dark'

/** Default used whenever nothing else can be resolved. */
export const DEFAULT_THEME_MODE: ThemeMode = 'system'

/** Media query the OS preference is read from. */
export const DARK_THEME_QUERY = '(prefers-color-scheme: dark)'

/**
 * Normalize an arbitrary value onto a theme mode.
 *
 * Matching is case-insensitive and trims surrounding whitespace. Anything else
 * returns `undefined` so the caller can fall back to `system`.
 */
export function normalizeThemeMode(value: unknown): ThemeMode | undefined {
  if (typeof value !== 'string') return undefined
  const mode = value.trim().toLowerCase()
  return (THEME_MODES as readonly string[]).includes(mode) ? (mode as ThemeMode) : undefined
}

/**
 * Resolve a mode plus the current OS preference to the theme to apply.
 * `system` follows `systemDark`; explicit modes ignore it.
 */
export function resolveTheme(mode: ThemeMode, systemDark: boolean): ResolvedTheme {
  if (mode === 'light') return 'light'
  if (mode === 'dark') return 'dark'
  return systemDark ? 'dark' : 'light'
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

/** Read the persisted explicit mode, ignoring corrupt or blocked storage. */
export function loadStoredThemeMode(): ThemeMode | undefined {
  const storage = getStorage()
  if (!storage) return undefined

  try {
    return normalizeThemeMode(storage.getItem(THEME_STORAGE_KEY))
  } catch {
    return undefined
  }
}

/**
 * Persist an explicit mode. Returns false when storage is absent, blocked or
 * full; the caller keeps the in-memory value either way.
 */
export function saveThemeMode(mode: ThemeMode): boolean {
  const storage = getStorage()
  if (!storage) return false

  try {
    storage.setItem(THEME_STORAGE_KEY, mode)
    return true
  } catch {
    return false
  }
}

/**
 * The slice of `MediaQueryList` the subscription needs, so tests can pass a
 * plain fake without a DOM.
 */
export interface MediaQueryListLike {
  readonly matches: boolean
  addEventListener?: (type: string, listener: (event: { matches: boolean }) => void) => void
  removeEventListener?: (type: string, listener: (event: { matches: boolean }) => void) => void
  addListener?: (listener: (event: { matches: boolean }) => void) => void
  removeListener?: (listener: (event: { matches: boolean }) => void) => void
}

/**
 * Create the OS dark-mode media query, or `undefined` when `matchMedia` is
 * missing or blocked. The caller resolves `system` to light in that case.
 */
export function getSystemThemeQuery(): MediaQueryListLike | undefined {
  try {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined
    return window.matchMedia(DARK_THEME_QUERY) as MediaQueryListLike
  } catch {
    return undefined
  }
}

/**
 * Subscribe to OS preference changes.
 *
 * Uses `addEventListener` with a legacy `addListener` fallback; a missing
 * `MediaQueryList` yields a no-op unsubscribe so callers never have to guard.
 * Returns the cleanup function.
 */
export function subscribeToSystemTheme(
  mediaQueryList: MediaQueryListLike | null | undefined,
  onChange: (systemDark: boolean) => void,
): () => void {
  if (!mediaQueryList) return () => {}

  const handleChange = (event: { matches: boolean }) => onChange(event.matches)

  if (typeof mediaQueryList.addEventListener === 'function') {
    mediaQueryList.addEventListener('change', handleChange)
    return () => mediaQueryList.removeEventListener?.('change', handleChange)
  }

  if (typeof mediaQueryList.addListener === 'function') {
    mediaQueryList.addListener(handleChange)
    return () => mediaQueryList.removeListener?.(handleChange)
  }

  return () => {}
}

/**
 * Apply the resolved theme to `<html>`: the `dark` class drives Tailwind and
 * `color-scheme` themes native controls, scrollbars and form widgets.
 */
export function applyResolvedTheme(resolved: ResolvedTheme): void {
  try {
    if (typeof document === 'undefined') return
    const root = document.documentElement
    root.classList.toggle('dark', resolved === 'dark')
    root.style.colorScheme = resolved
  } catch {
    // A locked-down document must not break rendering.
  }
}
