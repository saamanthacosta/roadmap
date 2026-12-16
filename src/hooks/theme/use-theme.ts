/**
 * React binding for the theme module.
 *
 * The hook owns the whole theme lifecycle: it starts from the persisted mode,
 * tracks the live OS preference, resolves the concrete theme, and mirrors it
 * onto `<html>`. No provider is required — `AppHeader` is the only consumer.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  DEFAULT_THEME_MODE,
  applyResolvedTheme,
  getSystemThemeQuery,
  loadStoredThemeMode,
  normalizeThemeMode,
  resolveTheme,
  saveThemeMode,
  subscribeToSystemTheme,
  type ResolvedTheme,
  type ThemeMode,
} from '@/utils/theme/theme'

export interface ThemeControls {
  /** Stored mode: `system`, `light` or `dark`. */
  mode: ThemeMode
  /** Theme currently applied to the document. */
  resolved: ResolvedTheme
  /** Whether the OS currently prefers dark. */
  systemDark: boolean
  /** Switch mode and persist the choice (in memory if storage fails). */
  setMode: (mode: ThemeMode) => void
}

/** Read the stored mode once, then keep the document in sync with the OS. */
export function useTheme(): ThemeControls {
  // The media query is stable for the lifetime of the component.
  const query = useMemo(getSystemThemeQuery, [])
  const [mode, setModeState] = useState<ThemeMode>(
    () => loadStoredThemeMode() ?? DEFAULT_THEME_MODE,
  )
  const [systemDark, setSystemDark] = useState(() => query?.matches ?? false)
  const resolved = resolveTheme(mode, systemDark)

  useEffect(() => {
    if (!query) return
    // Re-read on mount in case the preference changed before subscribing.
    setSystemDark(query.matches)
    return subscribeToSystemTheme(query, setSystemDark)
  }, [query])

  useEffect(() => {
    applyResolvedTheme(resolved)
  }, [resolved])

  const setMode = useCallback((next: ThemeMode) => {
    const normalized = normalizeThemeMode(next) ?? DEFAULT_THEME_MODE
    setModeState(normalized)
    // Persistence is best-effort: blocked storage still switches this session.
    saveThemeMode(normalized)
  }, [])

  return { mode, resolved, systemDark, setMode }
}
