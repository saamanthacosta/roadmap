/**
 * Settings panel — lets the user pick a provider and paste a key in the UI.
 *
 * Every option, label and default comes from the registry (`listProviders()`),
 * so a new provider shows up with its own label and defaults without editing
 * this component. The key input is `type="password"` while typing; once saved,
 * only the last four characters are rendered (the full value never reaches the
 * DOM). The base URL field is exposed for every provider, so OpenAI and
 * Anthropic can be pointed at the optional Lambda proxy; an empty value falls
 * back to the registry default when saved.
 *
 * Rendered as the body of `SettingsModal`, so it has no page-level card styling;
 * the modal unmounts it on close so draft edits never survive reopening. While
 * the draft is dirty a cross-tab update is announced but never overwrites the
 * user's edits.
 */
import { useEffect, useMemo, useState } from 'react'
import { getProvider, listProviders } from '../lib/llm/registry'
import {
  clearKey,
  defaultSettingsFor,
  maskKey,
  type LlmSettings,
} from '../lib/settings/llm-settings'

export interface SettingsPanelProps {
  settings: LlmSettings
  onSave: (settings: LlmSettings) => void
  onClearKey: () => void
  /** False when the browser blocks storage (e.g. private mode) or is full. */
  storageAvailable: boolean
  /** Whether the most recent save reached storage; null before the first save. */
  lastSavePersisted: boolean | null
  /** True when another tab changed the settings since the last local save. */
  externalUpdate: boolean
  onDismissExternalUpdate: () => void
}

export default function SettingsPanel({
  settings,
  onSave,
  onClearKey,
  storageAvailable,
  lastSavePersisted,
  externalUpdate,
  onDismissExternalUpdate,
}: SettingsPanelProps) {
  const providers = useMemo(() => listProviders(), [])
  const [draft, setDraft] = useState<LlmSettings>(settings)
  const [dirty, setDirty] = useState(false)

  // Adopt persisted values only while the draft is clean, so an update from
  // another tab can never silently replace unsaved edits.
  useEffect(() => {
    if (!dirty) setDraft(settings)
  }, [settings, dirty])

  const provider = getProvider(draft.providerId)
  const hasSavedKey = settings.apiKey.trim().length > 0
  const inputClass = 'w-full rounded border border-gray-300 px-3 py-2 text-sm'
  const persistenceFailing = !storageAvailable || lastSavePersisted === false

  const updateDraft = (next: LlmSettings) => {
    setDraft(next)
    setDirty(true)
  }

  const handleProviderChange = (providerId: string) => {
    // Keys are per-provider: switching resets the key and loads the new
    // provider's registry defaults for model and base URL.
    updateDraft(defaultSettingsFor(providerId))
  }

  const handleSave = () => {
    setDirty(false)
    onSave(draft)
  }

  const handleClearKey = () => {
    // Persist immediately, but keep any other unsaved edits in the draft.
    setDraft((current) => clearKey(current))
    onClearKey()
  }

  return (
    <div className="space-y-3">
      {persistenceFailing && (
        <p
          data-testid="storage-notice"
          role="status"
          className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800"
        >
          Settings won&apos;t persist in this browser — storage is blocked or full. Your changes
          still apply to this tab for now.
        </p>
      )}

      {externalUpdate && (
        <div
          data-testid="external-update-notice"
          role="status"
          className="rounded border border-blue-300 bg-blue-50 px-3 py-2 text-xs text-blue-800"
        >
          <p>
            {dirty
              ? 'Settings changed in another tab. Your unsaved edits were kept — save to overwrite them, or close and reopen settings to use the new values.'
              : 'Settings were updated from another tab.'}
          </p>
          <button
            type="button"
            onClick={onDismissExternalUpdate}
            className="mt-1 font-medium underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <label className="block">
        <span className="mb-1 block text-sm font-medium text-gray-700">Provider</span>
        <select
          value={draft.providerId}
          onChange={(e) => handleProviderChange(e.target.value)}
          className={inputClass}
        >
          {providers.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      <div>
        <span className="mb-1 block text-sm font-medium text-gray-700">
          API key or proxy token
        </span>
        {hasSavedKey ? (
          <div className="flex items-center gap-2">
            <code
              data-testid="masked-key"
              className="rounded bg-gray-100 px-2 py-1 text-sm text-gray-700"
            >
              {maskKey(settings.apiKey)}
            </code>
            <button
              type="button"
              onClick={handleClearKey}
              className="text-sm font-medium text-red-600 underline"
            >
              Clear key
            </button>
          </div>
        ) : (
          <input
            type="password"
            value={draft.apiKey}
            onChange={(e) => updateDraft({ ...draft, apiKey: e.target.value })}
            placeholder={
              provider.requiresApiKey
                ? 'Paste your API key or proxy token'
                : 'Proxy token (optional for direct local endpoints)'
            }
            autoComplete="off"
            className={inputClass}
          />
        )}
      </div>

      <label className="block">
        <span className="mb-1 block text-sm font-medium text-gray-700">Model</span>
        <input
          type="text"
          value={draft.model}
          onChange={(e) => updateDraft({ ...draft, model: e.target.value })}
          className={inputClass}
        />
      </label>

      <label className="block">
        <span className="mb-1 block text-sm font-medium text-gray-700">Base URL</span>
        <input
          type="text"
          value={draft.baseUrl}
          onChange={(e) => updateDraft({ ...draft, baseUrl: e.target.value })}
          placeholder={provider.defaultBaseUrl}
          className={inputClass}
        />
        <span className="mt-1 block text-xs text-gray-500">
          Defaults to {provider.defaultBaseUrl}. To use the proxy, paste the function URL plus the
          provider prefix — <code>/openai/v1</code>, <code>/anthropic/v1</code> or{' '}
          <code>/compat/v1</code> — and paste the proxy token in the field above.
        </span>
      </label>

      <p className="text-xs text-gray-500">
        Saved keys live in this browser only — they are stored in localStorage and sent only to
        the Base URL above. With the proxy, that URL is yours and the provider key stays on the
        server.
      </p>

      <button
        type="button"
        onClick={handleSave}
        className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white"
      >
        Save
      </button>
    </div>
  )
}
