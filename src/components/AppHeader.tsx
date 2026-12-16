/**
 * Application header — product title on the left, action buttons on the right.
 *
 * The language control is a real PT-BR / EN-US dropdown backed by `useI18n()`,
 * and the theme control is a three-way System / Light / Dark dropdown backed by
 * `useTheme()`. Both expose `listbox`/`option` roles, an active-item state,
 * arrow-key navigation, Escape-to-close with focus return, and outside-click
 * dismissal. Opening one closes the other; the gear opens the settings modal.
 */
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { useI18n } from '../lib/i18n/i18n-context'
import { LOCALE_FLAGS, SUPPORTED_LOCALES, type Locale } from '../lib/i18n/locale'
import type { MessageKey } from '../lib/i18n/dictionaries/en-US'
import { THEME_MODES, type ThemeMode } from '../lib/theme/theme'
import { useTheme } from '../lib/theme/use-theme'

export interface AppHeaderProps {
  /** Product name shown on the left. Defaults to the localized app title. */
  title?: string
  /** Opens the AI settings modal. */
  onOpenSettings: () => void
  /** Opens the chat session drawer below the `md` breakpoint. */
  onToggleSidebar: () => void
  /** Opens the study-tools drawer below the `lg` breakpoint. */
  onToggleStudyTools: () => void
}

const buttonClass =
  'inline-flex h-9 w-9 items-center justify-center rounded-lg text-gray-600 transition hover:bg-white hover:text-gray-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-gray-50 dark:focus-visible:outline-blue-400'

const languageButtonClass =
  'inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-3 text-gray-600 transition hover:bg-white hover:text-gray-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-gray-50 dark:focus-visible:outline-blue-400'

const themeButtonClass =
  'inline-flex h-11 w-11 items-center justify-center rounded-lg text-gray-600 transition hover:bg-white hover:text-gray-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-gray-50 dark:focus-visible:outline-blue-400'

const menuClass =
  'absolute right-0 top-full z-20 mt-1 min-w-[10rem] max-w-[calc(100vw-1rem)] overflow-hidden rounded-lg border border-gray-200 bg-white py-1.5 shadow-lg dark:border-gray-800 dark:bg-gray-900'

const itemClass = (selected: boolean) =>
  `flex min-h-11 cursor-pointer items-center gap-2 px-4 py-3 text-sm outline-none focus-visible:bg-gray-100 dark:focus-visible:bg-gray-800 ${
    selected
      ? 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-200'
      : 'text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800'
  }`

const LOCALE_LABEL_KEYS: Record<Locale, MessageKey> = {
  'en-US': 'locale.en-US',
  'pt-BR': 'locale.pt-BR',
}

const THEME_LABEL_KEYS: Record<ThemeMode, MessageKey> = {
  system: 'theme.system',
  light: 'theme.light',
  dark: 'theme.dark',
}

function LocaleFlag({ locale }: { locale: Locale }) {
  return (
    <span aria-hidden="true" className="shrink-0 text-base leading-none">
      {LOCALE_FLAGS[locale]}
    </span>
  )
}

function CheckIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4 shrink-0"
    >
      <path d="m5 12 4 4L19 6" />
    </svg>
  )
}

function MonitorIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5"
    >
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </svg>
  )
}

function SunIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </svg>
  )
}

function MoonIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5"
    >
      <path d="M20.985 12.486a9 9 0 1 1-9.473-9.473 7 7 0 0 0 9.473 9.473Z" />
    </svg>
  )
}

/** Trigger icon mirrors the selected mode, so System is identifiable too. */
function ThemeIcon({ mode }: { mode: ThemeMode }) {
  if (mode === 'light') return <SunIcon />
  if (mode === 'dark') return <MoonIcon />
  return <MonitorIcon />
}

type OpenMenu = 'language' | 'theme'

type ItemRefs = { current: Array<HTMLLIElement | null> }

export default function AppHeader({
  title,
  onOpenSettings,
  onToggleSidebar,
  onToggleStudyTools,
}: AppHeaderProps) {
  const { locale, setLocale, t } = useI18n()
  const { mode, setMode } = useTheme()
  const [openMenu, setOpenMenu] = useState<OpenMenu | null>(null)

  const languageTriggerRef = useRef<HTMLButtonElement>(null)
  const languageMenuRef = useRef<HTMLUListElement>(null)
  const languageItemRefs = useRef<Array<HTMLLIElement | null>>([])

  const themeTriggerRef = useRef<HTMLButtonElement>(null)
  const themeMenuRef = useRef<HTMLUListElement>(null)
  const themeItemRefs = useRef<Array<HTMLLIElement | null>>([])

  const suffix = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const languageMenuId = `language-menu-${suffix}`
  const themeMenuId = `theme-menu-${suffix}`

  const activeLocaleIndex = SUPPORTED_LOCALES.indexOf(locale)
  const activeThemeIndex = THEME_MODES.indexOf(mode)
  const resolvedTitle = title ?? t('app.title')

  const focusItem = useCallback((refs: ItemRefs, count: number, index: number) => {
    const next = ((index % count) + count) % count
    refs.current[next]?.focus()
  }, [])

  const closeMenu = useCallback((menu: OpenMenu, returnFocus = true) => {
    setOpenMenu((current) => (current === menu ? null : current))
    if (!returnFocus) return
    const trigger = menu === 'language' ? languageTriggerRef : themeTriggerRef
    trigger.current?.focus()
  }, [])

  // Focus the active option whenever a menu opens or the selection changes.
  useEffect(() => {
    if (openMenu === 'language') languageItemRefs.current[activeLocaleIndex]?.focus()
    else if (openMenu === 'theme') themeItemRefs.current[activeThemeIndex]?.focus()
  }, [openMenu, activeLocaleIndex, activeThemeIndex])

  // Outside click closes without stealing focus back to the trigger.
  useEffect(() => {
    if (!openMenu) return

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (languageTriggerRef.current?.contains(target)) return
      if (languageMenuRef.current?.contains(target)) return
      if (themeTriggerRef.current?.contains(target)) return
      if (themeMenuRef.current?.contains(target)) return
      setOpenMenu(null)
    }

    document.addEventListener('mousedown', handlePointerDown)
    return () => document.removeEventListener('mousedown', handlePointerDown)
  }, [openMenu])

  const selectLocale = (next: Locale) => {
    setLocale(next)
    closeMenu('language', true)
  }

  const selectTheme = (next: ThemeMode) => {
    setMode(next)
    closeMenu('theme', true)
  }

  const toggleMenu = (menu: OpenMenu) => {
    setOpenMenu((current) => (current === menu ? null : menu))
  }

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>, menu: OpenMenu) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setOpenMenu(menu)
    } else if (event.key === 'Escape' && openMenu === menu) {
      event.preventDefault()
      closeMenu(menu, true)
    }
  }

  const handleItemKeyDown = (
    event: KeyboardEvent<HTMLLIElement>,
    options: {
      index: number
      count: number
      refs: ItemRefs
      menu: OpenMenu
      onSelect: (index: number) => void
    },
  ) => {
    const { index, count, refs, menu, onSelect } = options
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        focusItem(refs, count, index + 1)
        break
      case 'ArrowUp':
        event.preventDefault()
        focusItem(refs, count, index - 1)
        break
      case 'Home':
        event.preventDefault()
        focusItem(refs, count, 0)
        break
      case 'End':
        event.preventDefault()
        focusItem(refs, count, count - 1)
        break
      case 'Enter':
      case ' ':
        event.preventDefault()
        onSelect(index)
        break
      case 'Escape':
        event.preventDefault()
        closeMenu(menu, true)
        break
      case 'Tab':
        setOpenMenu(null)
        break
      default:
        break
    }
  }

  return (
    <header className="shrink-0 px-4 pb-2 pt-4 sm:px-6">
      <div className="flex w-full flex-nowrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1">
          <button
            type="button"
            data-testid="header-sidebar-toggle-button"
            onClick={onToggleSidebar}
            aria-label={t('sidebar.open')}
            title={t('sidebar.open')}
            className={`${buttonClass} md:hidden`}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5"
            >
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          <h1
            data-testid="header-app-title"
            className="min-w-0 truncate text-lg font-bold text-gray-900 sm:text-2xl dark:text-gray-100"
          >
            {resolvedTitle}
          </h1>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <div className="relative">
            <button
              ref={languageTriggerRef}
              type="button"
              data-testid="header-language-trigger"
              onClick={() => toggleMenu('language')}
              onKeyDown={(event) => handleTriggerKeyDown(event, 'language')}
              aria-haspopup="listbox"
              aria-expanded={openMenu === 'language'}
              aria-controls={openMenu === 'language' ? languageMenuId : undefined}
              aria-label={t('header.languageTrigger', {
                language: t(LOCALE_LABEL_KEYS[locale]),
              })}
              title={t('header.changeLanguage')}
              className={languageButtonClass}
            >
              <LocaleFlag locale={locale} />
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-3.5 w-3.5"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>

            {openMenu === 'language' && (
              <ul
                ref={languageMenuRef}
                id={languageMenuId}
                data-testid="header-language-menu"
                role="listbox"
                aria-label={t('header.languageMenu')}
                className={menuClass}
              >
                {SUPPORTED_LOCALES.map((option, index) => {
                  const selected = option === locale
                  return (
                    <li
                      key={option}
                      data-testid="header-language-option"
                      data-locale={option}
                      ref={(element) => {
                        languageItemRefs.current[index] = element
                      }}
                      role="option"
                      aria-selected={selected}
                      tabIndex={-1}
                      onClick={() => selectLocale(option)}
                      onKeyDown={(event) =>
                        handleItemKeyDown(event, {
                          index,
                          count: SUPPORTED_LOCALES.length,
                          refs: languageItemRefs,
                          menu: 'language',
                          onSelect: (selectedIndex) =>
                            selectLocale(SUPPORTED_LOCALES[selectedIndex]),
                        })
                      }
                      className={itemClass(selected)}
                    >
                      <LocaleFlag locale={option} />
                      <span className="min-w-0 flex-1 break-words">{option}</span>
                      {selected && <CheckIcon />}
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          <div className="relative">
            <button
              ref={themeTriggerRef}
              type="button"
              data-testid="header-theme-trigger"
              onClick={() => toggleMenu('theme')}
              onKeyDown={(event) => handleTriggerKeyDown(event, 'theme')}
              aria-haspopup="listbox"
              aria-expanded={openMenu === 'theme'}
              aria-controls={openMenu === 'theme' ? themeMenuId : undefined}
              aria-label={t('header.themeTrigger', { theme: t(THEME_LABEL_KEYS[mode]) })}
              title={t('header.theme')}
              className={themeButtonClass}
            >
              <ThemeIcon mode={mode} />
            </button>

            {openMenu === 'theme' && (
              <ul
                ref={themeMenuRef}
                id={themeMenuId}
                data-testid="header-theme-menu"
                role="listbox"
                aria-label={t('header.themeMenu')}
                className={menuClass}
              >
                {THEME_MODES.map((option, index) => {
                  const selected = option === mode
                  return (
                    <li
                      key={option}
                      data-testid="header-theme-option"
                      data-theme={option}
                      ref={(element) => {
                        themeItemRefs.current[index] = element
                      }}
                      role="option"
                      aria-selected={selected}
                      tabIndex={-1}
                      onClick={() => selectTheme(option)}
                      onKeyDown={(event) =>
                        handleItemKeyDown(event, {
                          index,
                          count: THEME_MODES.length,
                          refs: themeItemRefs,
                          menu: 'theme',
                          onSelect: (selectedIndex) => selectTheme(THEME_MODES[selectedIndex]),
                        })
                      }
                      className={itemClass(selected)}
                    >
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center">
                        <ThemeIcon mode={option} />
                      </span>
                      <span className="min-w-0 flex-1 break-words">{t(THEME_LABEL_KEYS[option])}</span>
                      {selected && <CheckIcon />}
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          <button
            type="button"
            data-testid="header-study-tools-toggle-button"
            onClick={onToggleStudyTools}
            aria-label={t('study.open')}
            title={t('study.open')}
            className={`${buttonClass} lg:hidden`}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5"
            >
              <path d="m12 3 9 5-9 5-9-5 9-5Z" />
              <path d="m3 12 9 5 9-5" />
              <path d="m3 16 9 5 9-5" />
            </svg>
          </button>

          <button
            type="button"
            data-testid="header-settings-button"
            onClick={onOpenSettings}
            aria-label={t('header.openSettings')}
            title={t('header.settingsTooltip')}
            className={buttonClass}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5"
            >
              <circle cx="12" cy="12" r="3.5" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1.08-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
            </svg>
          </button>
        </div>
      </div>
    </header>
  )
}
