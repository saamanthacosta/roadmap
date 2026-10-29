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
 */
import { useEffect, useMemo, useState } from 'react'
import { getProvider, listProviders } from '../lib/llm/registry'
import { defaultSettingsFor, type LlmSettings } from '../lib/settings/llm-settings'

export interface SettingsPanelProps {
  settings: LlmSettings
  onSave: (settings: LlmSettings) => void
  onClearKey: () => void
}

/** Show only the last four characters of a stored key, e.g. `••••••••1234`. */
export function maskKey(apiKey: string): string {
  const trimmed = apiKey.trim()
  if (!trimmed) return ''
  const dots = '•'.repeat(Math.max(4, trimmed.length - 4))
  return `${dots}${trimmed.slice(-4)}`
}

export default function SettingsPanel({ settings, onSave, onClearKey }: SettingsPanelProps) {
  const providers = useMemo(() => listProviders(), [])
  const [draft, setDraft] = useState<LlmSettings>(settings)

  // Re-sync the editable draft whenever the persisted settings change (e.g. after
  // Save or Clear key), so the form never drifts from what is stored.
  useEffect(() => {
    setDraft(settings)
  }, [settings])

  const provider = getProvider(draft.providerId)
  const hasSavedKey = settings.apiKey.trim().length > 0
  const inputClass = 'w-full rounded border border-gray-300 px-3 py-2 text-sm'

  const handleProviderChange = (providerId: string) => {
    // Keys are per-provider: switching resets the key and loads the new
    // provider's registry defaults for model and base URL.
    setDraft(defaultSettingsFor(providerId))
  }

  return (
    <section className="mb-6 rounded-lg bg-white p-4 shadow">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500">Settings</h2>

      <div className="space-y-3">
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
                onClick={onClearKey}
                className="text-sm font-medium text-red-600 underline"
              >
                Clear key
              </button>
            </div>
          ) : (
            <input
              type="password"
              value={draft.apiKey}
              onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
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
            onChange={(e) => setDraft({ ...draft, model: e.target.value })}
            className={inputClass}
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-700">Base URL</span>
          <input
            type="text"
            value={draft.baseUrl}
            onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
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
          onClick={() => onSave(draft)}
          className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white"
        >
          Save
        </button>
      </div>
    </section>
  )
}
