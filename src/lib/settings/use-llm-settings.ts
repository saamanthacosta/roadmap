/**
 * React binding for the LLM settings store.
 *
 * `useLlmSettings()` loads the persisted settings once, exposes a `save` that
 * persists, and a `clearKey` that drops the key and persists immediately. The
 * `isConfigured` flag respects `requiresApiKey`, so keyless local endpoints are
 * not blocked.
 */
import { useCallback, useState } from 'react'
import {
  clearKey,
  isConfigured as isSettingsConfigured,
  loadSettings,
  saveSettings,
  type LlmSettings,
} from './llm-settings'

export interface UseLlmSettings {
  settings: LlmSettings
  /** Normalize and persist the given settings. */
  save: (settings: LlmSettings) => void
  /** Remove the stored API key and persist. */
  clearKey: () => void
  /** Whether Send may proceed for the current provider. */
  isConfigured: boolean
}

export function useLlmSettings(): UseLlmSettings {
  const [settings, setSettings] = useState<LlmSettings>(loadSettings)

  const save = useCallback((next: LlmSettings) => {
    setSettings(saveSettings(next))
  }, [])

  const clearKeyAction = useCallback(() => {
    setSettings((current) => saveSettings(clearKey(current)))
  }, [])

  return {
    settings,
    save,
    clearKey: clearKeyAction,
    isConfigured: isSettingsConfigured(settings),
  }
}

export { isConfigured, type LlmSettings } from './llm-settings'
