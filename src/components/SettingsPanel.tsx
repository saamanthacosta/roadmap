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
 * the modal unmounts it on close so draft edits never survive reopening. A
 * cross-tab update is reconciled field-by-field: the draft keeps the fields the
 * user edited and adopts the untouched ones.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '../lib/i18n/i18n-context'
import { getProvider, listProviders } from '../lib/llm/registry'
import { reconcileSettingsDraft } from '../lib/settings/draft'
import {
  clearKey,
  defaultSettingsFor,
  maskKey,
  type LlmSettings,
} from '../lib/settings/llm-settings'

export interface SettingsPanelProps {
  settings: LlmSettings
  /** Persist the given settings; true when they reached storage. */
  onSave: (settings: LlmSettings) => boolean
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
  const { t } = useI18n()
  const providers = useMemo(() => listProviders(), [])
  const [draft, setDraft] = useState<LlmSettings>(settings)
  // Last `settings` prop seen: a draft field still equal to it was not edited.
  const baselineRef = useRef<LlmSettings>(settings)
  // Set by Save so the normalized settings replace the draft wholesale.
  const adoptNextRef = useRef(false)
  // Save feedback: `saved` auto-clears after ~1.8s, `error` persists until a
  // save actually reaches storage (retry stays available without an edit).
  const [saveState, setSaveState] = useState<'idle' | 'saved' | 'error'>('idle')
  // Re-armed on every failed attempt: the tint is already visible, so the
  // shake needs its class re-applied to replay.
  const [shaking, setShaking] = useState(false)
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Reconcile every persisted update field-by-field. A clean draft adopts it in
  // full; a dirty draft keeps its edited fields and follows the untouched ones,
  // so Clear key or a cross-tab save never reverts unrelated edits.
  useEffect(() => {
    const previous = baselineRef.current
    baselineRef.current = settings
    if (adoptNextRef.current) {
      adoptNextRef.current = false
      setDraft(settings)
      return
    }
    setDraft((current) => reconcileSettingsDraft(current, previous, settings))
  }, [settings])

  const dirty =
    draft.providerId !== baselineRef.current.providerId ||
    draft.apiKey !== baselineRef.current.apiKey ||
    draft.baseUrl !== baselineRef.current.baseUrl ||
    draft.model !== baselineRef.current.model

  // A clean form after a failed save stays actionable so the user can retry.
  const canSave = dirty || lastSavePersisted === false

  // Never leave a pending reset timer behind on unmount.
  useEffect(
    () => () => {
      if (resetTimerRef.current !== null) clearTimeout(resetTimerRef.current)
    },
    [],
  )

  // Editing during the success window cancels it immediately: the draft is no
  // longer saved, so the cue returns and Save becomes actionable again.
  useEffect(() => {
    if (!dirty) return
    if (resetTimerRef.current !== null) {
      clearTimeout(resetTimerRef.current)
      resetTimerRef.current = null
    }
    setSaveState((current) => (current === 'saved' ? 'idle' : current))
  }, [dirty])

  const provider = getProvider(draft.providerId)
  const hasSavedKey = settings.apiKey.trim().length > 0
  const inputClass =
    'w-full rounded border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 placeholder:text-gray-500 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100 dark:placeholder:text-gray-400'
  const persistenceFailing = !storageAvailable || lastSavePersisted === false

  const handleProviderChange = (providerId: string) => {
    // Keys are per-provider: switching resets the key and loads the new
    // provider's registry defaults for model and base URL.
    setDraft(defaultSettingsFor(providerId))
  }

  const handleSave = () => {
    if (!canSave) return
    if (resetTimerRef.current !== null) {
      clearTimeout(resetTimerRef.current)
      resetTimerRef.current = null
    }
    // Adopt the normalized settings the store persists, not the raw draft: an
    // empty base URL/model falls back to registry defaults on save.
    adoptNextRef.current = true
    const persisted = onSave(draft)
    if (!persisted) {
      setSaveState('error')
      setShaking(true)
      return
    }
    setSaveState('saved')
    setShaking(false)
    resetTimerRef.current = setTimeout(() => {
      resetTimerRef.current = null
      setSaveState('idle')
    }, 1800)
  }

  const handleClearKey = () => {
    // Persist immediately, but keep any other unsaved edits in the draft.
    setDraft((current) => clearKey(current))
    onClearKey()
  }

  const saveButtonClass =
    saveState === 'saved'
      ? 'bg-status-success text-surface-raised motion-safe:animate-save-pop'
      : saveState === 'error'
        ? `border-status-danger bg-status-danger/10 text-status-danger${
            shaking ? ' motion-safe:animate-save-shake' : ''
          }`
        : canSave
          ? 'bg-blue-600 text-white'
          : 'cursor-not-allowed bg-gray-200 text-gray-500 dark:bg-gray-800 dark:text-gray-400'
  // The draft becomes clean a tick after a successful save; hide the cue from
  // the confirmation render onward instead of flashing it away.
  const showDirtyCue = dirty && saveState !== 'saved'

  return (
    <div className="space-y-3">
      {persistenceFailing && (
        <p
          data-testid="storage-notice"
          role="status"
          className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
        >
          {t('settings.storageBlocked')}
        </p>
      )}

      {externalUpdate && (
        <div
          data-testid="external-update-notice"
          role="status"
          className="rounded border border-blue-300 bg-blue-50 px-3 py-2 text-xs text-blue-800 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-200"
        >
          <p>
            {dirty ? t('settings.externalUpdateDirty') : t('settings.externalUpdate')}
          </p>
          <button
            type="button"
            onClick={onDismissExternalUpdate}
            className="mt-1 font-medium underline"
          >
            {t('settings.dismiss')}
          </button>
        </div>
      )}

      <label className="block">
        <span className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">{t('settings.provider')}</span>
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
        <span className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">
          {t('settings.apiKey')}
        </span>
        {hasSavedKey ? (
          <div className="flex flex-wrap items-center gap-2">
            <code
              data-testid="masked-key"
              className="min-w-0 break-all rounded bg-gray-100 px-2 py-1 text-sm text-gray-700 dark:bg-gray-800 dark:text-gray-200"
            >
              {maskKey(settings.apiKey)}
            </code>
            <button
              type="button"
              onClick={handleClearKey}
              className="shrink-0 whitespace-nowrap text-sm font-medium text-red-600 underline dark:text-red-400"
            >
              {t('settings.clearKey')}
            </button>
          </div>
        ) : (
          <input
            type="password"
            value={draft.apiKey}
            onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
            placeholder={
              provider.requiresApiKey
                ? t('settings.apiKeyPlaceholder')
                : t('settings.proxyTokenPlaceholder')
            }
            autoComplete="off"
            className={inputClass}
          />
        )}
      </div>

      <label className="block">
        <span className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">{t('settings.model')}</span>
        <input
          type="text"
          value={draft.model}
          onChange={(e) => setDraft({ ...draft, model: e.target.value })}
          className={inputClass}
        />
      </label>

      <label className="block">
        <span className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">{t('settings.baseUrl')}</span>
        <input
          type="text"
          value={draft.baseUrl}
          onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
          placeholder={provider.defaultBaseUrl}
          className={inputClass}
        />
        <span className="mt-1 block text-xs text-fg-muted">
          {t('settings.baseUrlHelperPrefix', { baseUrl: provider.defaultBaseUrl })}
          <code>/openai/v1</code>, <code>/anthropic/v1</code>
          {t('settings.baseUrlHelperOr')}
          <code>/compat/v1</code>
          {t('settings.baseUrlHelperSuffix')}
        </span>
      </label>

      <p className="text-xs text-fg-muted">{t('settings.storageNote')}</p>

      <div className="mt-1 flex items-center justify-end gap-3">
        {showDirtyCue && (
          <span className="flex items-center gap-1.5 text-xs font-medium text-fg-muted motion-safe:animate-fade-in">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-accent" />
            {t('settings.unsaved')}
          </span>
        )}
        <button
          type="button"
          onClick={handleSave}
          disabled={!canSave || saveState === 'saved'}
          onAnimationEnd={() => setShaking(false)}
          className={`rounded border border-transparent px-4 py-2 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed ${saveButtonClass}`}
        >
          {saveState === 'saved' ? (
            <>
              <span aria-hidden="true">✓ </span>
              {t('settings.saved')}
            </>
          ) : (
            t('settings.save')
          )}
        </button>
      </div>

      <p role="status" aria-live="polite" className="sr-only">
        {saveState === 'saved'
          ? t('settings.saved')
          : saveState === 'error'
            ? t('settings.saveFailed')
            : ''}
      </p>
    </div>
  )
}
