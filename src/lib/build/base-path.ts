/**
 * Normalize a Vite `base` path for local builds and GitHub Pages.
 *
 * A valid base path is an absolute path such as `/` or `/roadmap/`: it starts
 * with a single `/`, contains no whitespace, query, hash, backslash or `..`
 * segments, and is normalized to one trailing slash. Empty or malformed values
 * fall back to the caller's default so a typo never silently breaks asset URLs.
 */
export function normalizeBasePath(raw: string | undefined, fallback = '/'): string {
  const trimmed = raw?.trim() ?? ''
  if (
    trimmed === '' ||
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    /[\s?#\\]/.test(trimmed) ||
    trimmed.split('/').includes('..')
  ) {
    return fallback
  }

  const collapsed = trimmed.replace(/\/{2,}/g, '/')
  return collapsed.endsWith('/') ? collapsed : `${collapsed}/`
}

export const DEFAULT_PAGES_BASE_PATH = '/roadmap/'

/** Resolve the Pages base path, falling back to the project-page subpath. */
export function resolvePagesBasePath(raw: string | undefined): string {
  return normalizeBasePath(raw, DEFAULT_PAGES_BASE_PATH)
}
