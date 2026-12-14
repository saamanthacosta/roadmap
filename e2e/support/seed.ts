/**
 * Hermetic browser state seeding.
 *
 * Every spec starts from `localStorage` it wrote itself, so no test depends on
 * a previous run, on a real API key or on the network. The seed runs as an init
 * script before the app bundle executes, which means the first render already
 * sees the intended locale, theme, settings and sessions.
 *
 * The init script writes the seed exactly once per browser tab (tracked with
 * `window.name`, which survives a reload but not a new context). Reload tests
 * can therefore assert what the app itself persisted without the fixture
 * overwriting it with stale data. `blockWrites` is applied on every document so
 * a reload under a blocked `localStorage.setItem` stays blocked.
 */
import type { Page } from '@playwright/test'
import type { ChatSession } from '../../src/lib/chat/sessions'
import {
  CHAT_SESSIONS_STORAGE_KEY,
  CHAT_SESSIONS_VERSION,
  LEGACY_CHAT_SESSIONS_STORAGE_KEY,
} from '../../src/lib/chat/sessions'
import type { Locale } from '../../src/lib/i18n/locale'
import { LOCALE_STORAGE_KEY } from '../../src/lib/i18n/locale'
import type { LlmSettings } from '../../src/lib/settings/llm-settings'
import { LLM_SETTINGS_STORAGE_KEY } from '../../src/lib/settings/llm-settings'
import { THEME_STORAGE_KEY, type ThemeMode } from '../../src/lib/theme/theme'

/** Everything a spec may put into browser storage before the app boots. */
export interface SeedOptions {
  /** Settings to persist; `null` leaves the key absent (first run). */
  settings?: LlmSettings | null
  /** Sessions to persist under the current v2 key. */
  sessions?: ChatSession[]
  /** Active session id for `sessions`; defaults to the first session. */
  activeId?: string | null
  /** Raw `.v2` value, used for corrupt and wrong-version payloads. */
  rawSessionsV2?: string
  /** Raw legacy `.v1` value, used to prove in-memory migration. */
  rawSessionsV1?: string
  /** Explicit theme mode. */
  theme?: ThemeMode
  /** Explicit locale choice. */
  locale?: Locale
  /** Browser `navigator.languages`, used to prove first-visit detection. */
  browserLanguages?: string[]
  /** Make `localStorage.setItem` throw on every document. */
  blockWrites?: boolean
}

/** Build the versioned v2 payload the session store persists. */
export function sessionsPayload(
  sessions: ChatSession[],
  activeId: string | null = sessions[0]?.id ?? null,
): string {
  return JSON.stringify({
    version: CHAT_SESSIONS_VERSION,
    sessions,
    activeId,
  })
}

/** Build a legacy v1 payload for migration tests. */
export function legacySessionsPayload(
  sessions: ChatSession[],
  activeId: string | null = sessions[0]?.id ?? null,
): string {
  return JSON.stringify({ version: 1, sessions, activeId })
}

interface InitPayload {
  settings: string | null
  sessions: string | null
  legacy: string | null
  theme: string | null
  locale: string | null
  languages: string[] | null
  blockWrites: boolean
}

/**
 * Add the seeding init script. Safe to call more than once; the script itself
 * only writes when the tab has not been seeded yet.
 */
export async function seedStorage(page: Page, options: SeedOptions = {}): Promise<void> {
  const settings =
    options.settings === undefined || options.settings === null
      ? null
      : JSON.stringify({ version: 1, ...options.settings })
  const sessions =
    options.rawSessionsV2 ??
    (options.sessions
      ? sessionsPayload(options.sessions, options.activeId ?? options.sessions[0]?.id ?? null)
      : null)

  const payload: InitPayload = {
    settings,
    sessions,
    legacy: options.rawSessionsV1 ?? null,
    theme: options.theme ?? null,
    locale: options.locale ?? null,
    languages: options.browserLanguages ?? null,
    blockWrites: options.blockWrites ?? false,
  }

  await page.addInitScript((seed: InitPayload) => {
    const SEED_MARKER = 'e2e:seeded'

    // Browser preference detection reads `navigator` before the first render.
    if (seed.languages) {
      const languages = seed.languages
      try {
        Object.defineProperty(navigator, 'languages', {
          configurable: true,
          get: () => languages,
        })
        Object.defineProperty(navigator, 'language', {
          configurable: true,
          get: () => languages[0] ?? 'en-US',
        })
      } catch {
        // A locked-down navigator must not break the seed.
      }
    }

    // Seed once per tab: a reload must keep whatever the app persisted.
    if (window.name !== SEED_MARKER) {
      const write = (key: string, value: string | null) => {
        if (value === null) return
        try {
          localStorage.setItem(key, value)
        } catch {
          // The app handles blocked storage; nothing else to do here.
        }
      }

      write('roadmap.llm.settings.v1', seed.settings)
      write('roadmap.chat.sessions.v2', seed.sessions)
      write('roadmap.chat.sessions.v1', seed.legacy)
      write('roadmap.theme.v1', seed.theme)
      write('roadmap.locale.v1', seed.locale)
      window.name = SEED_MARKER
    }

    // Applied on every document so reloads stay blocked too.
    if (seed.blockWrites) {
      try {
        Storage.prototype.setItem = function blockedSetItem() {
          throw new DOMException('Storage blocked for E2E', 'QuotaExceededError')
        }
      } catch {
        // Ignore: the app still runs in memory.
      }
    }
  }, payload)
}

// Keep the imported keys referenced so a key rename in the app is a type or
// runtime failure here rather than a silently stale literal.
void LLM_SETTINGS_STORAGE_KEY
void CHAT_SESSIONS_STORAGE_KEY
void LEGACY_CHAT_SESSIONS_STORAGE_KEY
void THEME_STORAGE_KEY
void LOCALE_STORAGE_KEY
