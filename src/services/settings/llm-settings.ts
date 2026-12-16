/**
 * LLM settings store — the single place that reads/writes the user's provider
 * choice, API key, base URL and model.
 *
 * Everything is derived from the provider registry (`listProviders()` /
 * `getProvider()`): defaults, labels and the "does this provider need a key"
 * rule all come from there, so adding a provider needs no change here. The
 * whole settings object is persisted to one versioned `localStorage` key and is
 * never logged, committed or sent anywhere except the chosen provider at call
 * time (ROADMAP-6).
 */
import { getProvider, listProviders } from '@/services/llm/registry'
import type { LLMProvider } from '@/services/llm/types'

/** The one versioned key the settings panel owns. */
export const LLM_SETTINGS_STORAGE_KEY = 'roadmap.llm.settings.v1'

/** Schema version stored alongside the settings so old payloads can be discarded. */
export const LLM_SETTINGS_VERSION = 1

/** Throwaway key used by the availability probe; always removed afterwards. */
const STORAGE_PROBE_KEY = 'roadmap.llm.settings.probe'

/** The typed settings object the UI edits and the store persists. */
export interface LlmSettings {
  /** Registry id of the chosen provider, e.g. `openai`. */
  providerId: string
  /** API key for the chosen provider, or the proxy token when using the proxy. */
  apiKey: string
  /**
   * Base URL override. Exposed for every provider so OpenAI and Anthropic can
   * point at the optional Lambda proxy; empty values fall back to the registry
   * default on save.
   */
  baseUrl: string
  /** Model override; prefilled from the provider's `defaultModel`. */
  model: string
}

/** Fall back to the first registered provider when an id is unknown. */
function fallbackProvider(): LLMProvider {
  const provider = listProviders()[0]
  if (!provider) throw new Error('No LLM providers are registered')
  return provider
}

/**
 * Resolve a provider id, never throwing for an unknown/stale id: an id that is
 * no longer registered falls back to a valid registry provider.
 */
export function resolveProvider(id: string): LLMProvider {
  try {
    return getProvider(id)
  } catch {
    return fallbackProvider()
  }
}

/** Registry defaults for a provider, with no key set. */
export function defaultSettingsFor(providerId: string): LlmSettings {
  const provider = resolveProvider(providerId)
  return {
    providerId: provider.id,
    apiKey: '',
    baseUrl: provider.defaultBaseUrl,
    model: provider.defaultModel,
  }
}

/** Registry defaults for the default (first registered) provider. */
export function defaultSettings(): LlmSettings {
  return defaultSettingsFor(fallbackProvider().id)
}

/**
 * True when the current provider can actually be called: keyless providers
 * (OpenAI-compatible, e.g. Ollama/LM Studio) are always configured, while a
 * key-required provider (OpenAI/Anthropic) needs a non-empty key.
 */
export function isConfigured(settings: LlmSettings): boolean {
  const provider = resolveProvider(settings.providerId)
  if (!provider.requiresApiKey) return true
  return settings.apiKey.trim().length > 0
}

/** Return a copy of the settings with the key removed. */
export function clearKey(settings: LlmSettings): LlmSettings {
  return { ...settings, apiKey: '' }
}

/**
 * Show only the last four characters of a stored key behind a bounded mask,
 * e.g. `••••abc1234` for a short key or `••••••••1234` for a long one.
 *
 * The bullet count is clamped to 4–8 so the mask width is constant (8–12
 * characters) regardless of the secret's length; this keeps the saved-key row
 * inside the settings dialog.
 */
export function maskKey(apiKey: string): string {
  const trimmed = apiKey.trim()
  if (!trimmed) return ''
  const dots = '•'.repeat(Math.min(Math.max(4, trimmed.length - 4), 8))
  return `${dots}${trimmed.slice(-4)}`
}

/** Result of a save: the normalized value plus whether it reached storage. */
export interface SaveSettingsResult {
  settings: LlmSettings
  /** False when storage is absent, blocked or full; the value stays in memory. */
  persisted: boolean
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value : undefined
}

/**
 * Coerce arbitrary parsed JSON into valid settings. Unparseable shapes, a
 * missing/unknown version and an unknown provider id all fall back to registry
 * defaults instead of throwing.
 */
function normalizeSettings(value: unknown): LlmSettings {
  if (typeof value !== 'object' || value === null) return defaultSettings()
  const record = value as Record<string, unknown>
  if (record['version'] !== LLM_SETTINGS_VERSION) return defaultSettings()

  const provider = resolveProvider(typeof record['providerId'] === 'string' ? record['providerId'] : '')
  return {
    providerId: provider.id,
    apiKey: typeof record['apiKey'] === 'string' ? record['apiKey'].trim() : '',
    baseUrl: nonEmptyString(record['baseUrl']) ?? provider.defaultBaseUrl,
    model: nonEmptyString(record['model']) ?? provider.defaultModel,
  }
}

/**
 * Access `localStorage` defensively: it is absent under SSR/tests and can throw
 * in private-mode sandboxes. When unavailable the panel still works in memory.
 */
function getStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage
  } catch {
    return undefined
  }
}

/**
 * Probe storage with a throwaway key to detect private-mode blocks and full
 * quota before the UI offers to save. The probe key is always cleaned up.
 */
export function isStorageAvailable(): boolean {
  const storage = getStorage()
  if (!storage) return false

  try {
    storage.setItem(STORAGE_PROBE_KEY, '1')
    const readable = storage.getItem(STORAGE_PROBE_KEY) === '1'
    storage.removeItem(STORAGE_PROBE_KEY)
    return readable
  } catch {
    try {
      storage.removeItem(STORAGE_PROBE_KEY)
    } catch {
      // Nothing else we can safely do when storage itself is blocked.
    }
    return false
  }
}

/**
 * Read the persisted settings, falling back to registry defaults for missing,
 * corrupt, unknown-version or unknown-provider content. Never throws.
 */
export function loadSettings(): LlmSettings {
  const storage = getStorage()
  if (!storage) return defaultSettings()

  let raw: string | null
  try {
    raw = storage.getItem(LLM_SETTINGS_STORAGE_KEY)
  } catch {
    return defaultSettings()
  }
  if (!raw) return defaultSettings()

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return defaultSettings()
  }
  return normalizeSettings(parsed)
}

/**
 * Normalize and persist the settings to the versioned key, returning the value
 * that was written (or would have been) plus whether storage accepted it.
 * Never logs the key.
 */
export function saveSettings(settings: LlmSettings): SaveSettingsResult {
  const normalized = normalizeSettings({
    version: LLM_SETTINGS_VERSION,
    providerId: settings.providerId,
    apiKey: settings.apiKey,
    baseUrl: settings.baseUrl,
    model: settings.model,
  })

  const storage = getStorage()
  if (!storage) return { settings: normalized, persisted: false }

  try {
    storage.setItem(
      LLM_SETTINGS_STORAGE_KEY,
      JSON.stringify({ version: LLM_SETTINGS_VERSION, ...normalized }),
    )
    return { settings: normalized, persisted: true }
  } catch {
    // Storage may be full or blocked; the caller keeps the in-memory value.
    return { settings: normalized, persisted: false }
  }
}

/** The minimal event-target surface needed for cross-tab subscription. */
export interface SettingsStorageTarget {
  addEventListener: (type: 'storage', listener: EventListener) => void
  removeEventListener: (type: 'storage', listener: EventListener) => void
}

/**
 * Subscribe to `storage` events for the settings key only. Fires `onChange`
 * with the freshly loaded settings so a second tab can adopt them. Returns an
 * unsubscribe function, safe to call from an effect cleanup.
 */
export function subscribeToSettingsStorage(
  target: SettingsStorageTarget,
  onChange: (settings: LlmSettings) => void,
): () => void {
  const listener: EventListener = (event) => {
    if ((event as StorageEvent).key !== LLM_SETTINGS_STORAGE_KEY) return
    onChange(loadSettings())
  }

  target.addEventListener('storage', listener)
  return () => target.removeEventListener('storage', listener)
}
