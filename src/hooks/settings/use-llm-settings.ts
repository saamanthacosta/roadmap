/**
 * React binding for the LLM settings store.
 *
 * `useLlmSettings()` loads the persisted settings once, exposes a `save` that
 * persists, and a `clearKey` that drops the key and persists immediately. The
 * `isConfigured` flag respects `requiresApiKey`, so keyless local endpoints are
 * not blocked.
 *
 * Cross-tab: a `storage` event for the settings key adopts the other tab's
 * value and raises `externalUpdate` so the UI can tell the user. A save in this
 * tab clears that flag. `storageAvailable` is the proactive private-mode probe
 * and `lastSavePersisted` reports whether the most recent save reached storage.
 */
import { useCallback, useEffect, useState } from 'react'
import {
  clearKey,
  isConfigured as isSettingsConfigured,
  isStorageAvailable,
  loadSettings,
  saveSettings,
  subscribeToSettingsStorage,
  type LlmSettings,
} from '@/services/settings/llm-settings'

export interface UseLlmSettings {
  settings: LlmSettings
  /** Normalize and persist the given settings; true when they reached storage. */
  save: (settings: LlmSettings) => boolean
  /** Remove the stored API key and persist. */
  clearKey: () => void
  /** Whether Send may proceed for the current provider. */
  isConfigured: boolean
  /** False when the browser blocks storage (e.g. private mode) or is full. */
  storageAvailable: boolean
  /** Whether the most recent save reached storage; null before the first save. */
  lastSavePersisted: boolean | null
  /** True when another tab changed the settings since the last local save. */
  externalUpdate: boolean
  /** Clear the cross-tab notice without changing the adopted settings. */
  dismissExternalUpdate: () => void
}

export function useLlmSettings(): UseLlmSettings {
  const [settings, setSettings] = useState<LlmSettings>(loadSettings)
  const [storageAvailable, setStorageAvailable] = useState<boolean>(() => isStorageAvailable())
  const [lastSavePersisted, setLastSavePersisted] = useState<boolean | null>(null)
  const [externalUpdate, setExternalUpdate] = useState(false)

  useEffect(() => {
    // Re-probe after mount so hydration/SSR never freezes a stale answer.
    setStorageAvailable(isStorageAvailable())
    if (typeof window === 'undefined') return

    return subscribeToSettingsStorage(window, (next) => {
      setSettings(next)
      setExternalUpdate(true)
    })
  }, [])

  const applySave = useCallback((next: LlmSettings): boolean => {
    const result = saveSettings(next)
    setSettings(result.settings)
    setLastSavePersisted(result.persisted)
    setStorageAvailable(isStorageAvailable())
    // Saving here supersedes any pending "changed elsewhere" notice.
    setExternalUpdate(false)
    return result.persisted
  }, [])

  const save = useCallback(
    (next: LlmSettings): boolean => applySave(next),
    [applySave],
  )

  const clearKeyAction = useCallback(() => {
    applySave(clearKey(settings))
  }, [applySave, settings])

  const dismissExternalUpdate = useCallback(() => setExternalUpdate(false), [])

  return {
    settings,
    save,
    clearKey: clearKeyAction,
    isConfigured: isSettingsConfigured(settings),
    storageAvailable,
    lastSavePersisted,
    externalUpdate,
    dismissExternalUpdate,
  }
}

export { isConfigured, type LlmSettings } from '@/services/settings/llm-settings'
