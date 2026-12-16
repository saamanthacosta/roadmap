/**
 * Provider-aware render helper for component tests.
 *
 * Components call `useI18n()`, so every tree mounts inside the real
 * `I18nProvider`. The provider reads `roadmap.locale.v1` on mount and there is
 * no theme provider at all, so locale and theme are selected by seeding storage
 * (plus the `matchMedia` stub for `system`) before render.
 *
 * @example
 * renderWithProviders(<AppHeader onOpenSettings={vi.fn()} … />, {
 *   locale: 'pt-BR',
 *   theme: 'dark',
 * })
 */
import type { ReactElement, ReactNode } from 'react'
import {
  render as rtlRender,
  type RenderOptions,
  type RenderResult,
} from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { I18nProvider } from '../lib/i18n/i18n-context'
import { LOCALE_STORAGE_KEY, type Locale } from '../lib/i18n/locale'
import { THEME_STORAGE_KEY, type ThemeMode } from '../lib/theme/theme'
import { setSystemDark } from './browser-stubs'

export interface RenderWithProvidersOptions extends Omit<RenderOptions, 'wrapper'> {
  /** Locale selected by seeding `roadmap.locale.v1`. Defaults to EN-US. */
  locale?: Locale
  /** Theme selected by seeding `roadmap.theme.v1`. Defaults to light. */
  theme?: ThemeMode
  /** OS preference used when `theme` is `system` (or by the theme hook directly). */
  systemDark?: boolean
  /** Additional `localStorage` entries, keyed exactly as the app stores them. */
  storage?: Record<string, string>
}

export interface RenderWithProvidersResult extends RenderResult {
  /** Pre-configured `user-event` instance for the rendered tree. */
  user: UserEvent
}

export function renderWithProviders(
  ui: ReactElement,
  options: RenderWithProvidersOptions = {},
): RenderWithProvidersResult {
  const { locale = 'en-US', theme = 'light', systemDark = false, storage = {}, ...rtlOptions } = options

  for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, value)
  localStorage.setItem(LOCALE_STORAGE_KEY, locale)
  localStorage.setItem(THEME_STORAGE_KEY, theme)
  setSystemDark(systemDark)

  const user = userEvent.setup()
  const result = rtlRender(ui, {
    wrapper: ({ children }: { children: ReactNode }) => <I18nProvider>{children}</I18nProvider>,
    ...rtlOptions,
  })

  return { ...result, user }
}

export { setSystemDark, setViewportWidth } from './browser-stubs'
export * from '@testing-library/react'
export { userEvent }
