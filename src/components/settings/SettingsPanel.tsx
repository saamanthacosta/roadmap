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
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useI18n } from '@/i18n/i18n-context'
import { describeProviderFailure } from '@/services/llm/error-hints'
import { PROVIDER_FAILURE_HINT_KEYS } from '@/services/llm/hint-keys'
import { getProvider, listProviders } from '@/services/llm/registry'
import {
  validateProviderConfig,
  type ValidateProviderConfigResult,
} from '@/services/llm/validate'
import { reconcileSettingsDraft } from '@/utils/settings/draft'
import {
  clearKey,
  defaultSettingsFor,
  maskKey,
  type LlmSettings,
} from '@/services/settings/llm-settings'
import {
  BaseButton,
  BaseInput,
  BaseNotice,
  BaseSelect,
  BaseTypography,
  NoticeIcon,
} from '@/components/ui'

/** Latency rendered with one decimal, matching the `{seconds}` copy. */
function formatSeconds(latencyMs: number): string {
  return (Math.max(0, latencyMs) / 1000).toFixed(1)
}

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
  const apiKeyLabelId = `settings-api-key-label-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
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
  // Validation feedback is deliberately separate from `saveState`/`dirty`: a
  // test never persists and Save is not a field edit, so it keeps the result.
  const [testState, setTestState] = useState<
    'idle' | 'testing' | 'success' | 'failure'
  >('idle')
  const [testResult, setTestResult] = useState<ValidateProviderConfigResult | null>(
    null,
  )
  const testAbortRef = useRef<AbortController | null>(null)
  // Monotonic token so a late result from a superseded test is ignored.
  const testGenerationRef = useRef(0)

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

  // Never leave a pending reset timer or validation request behind on unmount.
  useEffect(
    () => () => {
      if (resetTimerRef.current !== null) clearTimeout(resetTimerRef.current)
      testAbortRef.current?.abort()
      testAbortRef.current = null
      testGenerationRef.current += 1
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
  const persistenceFailing = !storageAvailable || lastSavePersisted === false

  // Abort an in-flight test and drop any finished result. Called only from
  // user edits/Clear key — not from a `draft` identity change — so Save's
  // normalization does not wipe a completed result.
  const resetTest = () => {
    testAbortRef.current?.abort()
    testAbortRef.current = null
    testGenerationRef.current += 1
    setTestState('idle')
    setTestResult(null)
  }

  const handleProviderChange = (providerId: string) => {
    // Keys are per-provider: switching resets the key and loads the new
    // provider's registry defaults for model and base URL.
    resetTest()
    setDraft(defaultSettingsFor(providerId))
  }

  const handleTest = async () => {
    if (testState === 'testing') return
    testAbortRef.current?.abort()
    const controller = new AbortController()
    testAbortRef.current = controller
    const generation = ++testGenerationRef.current
    setTestState('testing')
    setTestResult(null)

    // Test exactly what the chat would send: the draft, including unsaved
    // edits. Never call onSave from here.
    const result = await validateProviderConfig({
      providerId: draft.providerId,
      config: {
        apiKey: draft.apiKey,
        baseUrl: draft.baseUrl,
        model: draft.model,
      },
      signal: controller.signal,
    })

    // A newer edit/test superseded this run: ignore the late result.
    if (generation !== testGenerationRef.current) return
    if (testAbortRef.current === controller) testAbortRef.current = null
    // A caller abort (close/edit/clear) is not a failure to report.
    if (!result.ok && result.aborted) {
      setTestState('idle')
      setTestResult(null)
      return
    }
    setTestResult(result)
    setTestState(result.ok ? 'success' : 'failure')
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
    resetTest()
    setDraft((current) => clearKey(current))
    onClearKey()
  }

  const saveVariant =
    saveState === 'saved'
      ? 'success'
      : saveState === 'error'
        ? 'danger-soft'
        : 'primary'
  const saveAnimationClass =
    saveState === 'saved'
      ? 'motion-safe:animate-save-pop'
      : saveState === 'error' && shaking
        ? 'motion-safe:animate-save-shake'
        : ''
  // The draft becomes clean a tick after a successful save; hide the cue from
  // the confirmation render onward instead of flashing it away.
  const showDirtyCue = dirty && saveState !== 'saved'

  // Same classifier as the in-chat error card; the table only supplies keys.
  const failureHint =
    testResult !== null && !testResult.ok
      ? describeProviderFailure(testResult)
      : null

  return (
    <div data-testid="settings-panel" className="space-y-3">
      {persistenceFailing && (
        <BaseNotice
          as="p"
          variant="warning"
          size="sm"
          role="status"
          data-testid="settings-storage-notice"
        >
          {t('settings.storageBlocked')}
        </BaseNotice>
      )}

      {externalUpdate && (
        <BaseNotice
          variant="info"
          size="sm"
          role="status"
          data-testid="settings-external-update-notice"
        >
          <p className="break-words">
            {dirty ? t('settings.externalUpdateDirty') : t('settings.externalUpdate')}
          </p>
          <BaseButton
            type="button"
            variant="unstyled"
            size="none"
            data-testid="settings-dismiss-update-button"
            onClick={onDismissExternalUpdate}
            className="touch-target mt-1 inline-flex items-center font-medium underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {t('settings.dismiss')}
          </BaseButton>
        </BaseNotice>
      )}

      <BaseSelect
        data-testid="settings-provider-select"
        label={t('settings.provider')}
        value={draft.providerId}
        onChange={(e) => handleProviderChange(e.target.value)}
      >
        {providers.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </BaseSelect>

      <div role="group" aria-labelledby={apiKeyLabelId}>
        <BaseTypography
          as="span"
          variant="label"
          id={apiKeyLabelId}
          className="mb-1 block break-words"
        >
          {t('settings.apiKey')}
        </BaseTypography>
        {hasSavedKey ? (
          <div className="flex flex-wrap items-center gap-2">
            <code
              data-testid="settings-masked-key"
              className="min-w-0 break-all rounded bg-surface-muted px-2 py-1 text-sm text-fg-body"
            >
              {maskKey(settings.apiKey)}
            </code>
            <BaseButton
              type="button"
              variant="unstyled"
              size="none"
              data-testid="settings-clear-key-button"
              onClick={handleClearKey}
              className="touch-target inline-flex shrink-0 items-center whitespace-nowrap text-sm font-medium text-status-danger underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {t('settings.clearKey')}
            </BaseButton>
          </div>
        ) : (
          <BaseInput
            type="password"
            data-testid="settings-api-key-input"
            aria-labelledby={apiKeyLabelId}
            value={draft.apiKey}
            onChange={(e) => {
              resetTest()
              setDraft({ ...draft, apiKey: e.target.value })
            }}
            placeholder={
              provider.requiresApiKey
                ? t('settings.apiKeyPlaceholder')
                : t('settings.proxyTokenPlaceholder')
            }
            autoComplete="off"
          />
        )}
      </div>

      <BaseInput
        label={t('settings.model')}
        type="text"
        data-testid="settings-model-input"
        value={draft.model}
        onChange={(e) => {
          resetTest()
          setDraft({ ...draft, model: e.target.value })
        }}
      />

      <BaseInput
        label={t('settings.baseUrl')}
        type="text"
        data-testid="settings-base-url-input"
        aria-invalid={
          testState === 'failure' && testResult && !testResult.ok && testResult.code === 'network'
            ? true
            : undefined
        }
        value={draft.baseUrl}
        onChange={(e) => {
          resetTest()
          setDraft({ ...draft, baseUrl: e.target.value })
        }}
        placeholder={provider.defaultBaseUrl}
        helperText={
          <>
            {t('settings.baseUrlHelperPrefix', { baseUrl: provider.defaultBaseUrl })}
            <code>/openai/v1</code>, <code>/anthropic/v1</code>
            {t('settings.baseUrlHelperOr')}
            <code>/compat/v1</code>
            {t('settings.baseUrlHelperSuffix')}
          </>
        }
      />

      <BaseTypography as="p" variant="caption">
        {t('settings.storageNote')}
      </BaseTypography>

      <div className="mt-1 flex flex-wrap items-center justify-end gap-3">
        {showDirtyCue && (
          <BaseTypography
            as="span"
            variant="caption"
            data-testid="settings-unsaved-indicator"
            className="flex items-center gap-1.5 font-medium motion-safe:animate-fade-in"
          >
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-accent" />
            {t('settings.unsaved')}
          </BaseTypography>
        )}
        <BaseButton
          type="button"
          variant="secondary"
          size="md"
          onClick={() => void handleTest()}
          disabled={testState === 'testing'}
          loading={testState === 'testing'}
          data-testid="settings-test-button"
        >
          {testState === 'testing' ? t('settings.testing') : t('settings.test')}
        </BaseButton>
        <BaseButton
          type="button"
          variant={saveVariant}
          size="md"
          data-testid="settings-save-button"
          onClick={handleSave}
          disabled={!canSave || saveState === 'saved'}
          onAnimationEnd={() => setShaking(false)}
          className={`${saveAnimationClass} ${
            saveState === 'idle' && !canSave
              ? 'disabled:bg-surface-muted disabled:text-fg-muted disabled:opacity-100'
              : ''
          }`}
        >
          {saveState === 'saved' ? (
            <>
              <span aria-hidden="true">✓ </span>
              {t('settings.saved')}
            </>
          ) : (
            t('settings.save')
          )}
        </BaseButton>
      </div>

      {testState === 'testing' && (
        <BaseNotice
          as="p"
          variant="neutral"
          size="md"
          role="status"
          aria-live="polite"
          data-testid="settings-test-pending"
        >
          {t('settings.testing')}
        </BaseNotice>
      )}

      {testState === 'success' && testResult?.ok && (
        <BaseNotice
          as="p"
          variant="success"
          size="md"
          role="status"
          aria-live="polite"
          data-testid="settings-test-success"
        >
          <span aria-hidden="true">✓ </span>
          {t('settings.testSuccess', {
            model: testResult.model,
            seconds: formatSeconds(testResult.latencyMs),
          })}
        </BaseNotice>
      )}

      {testState === 'failure' && testResult && !testResult.ok && failureHint && (
        <BaseNotice
          variant="error"
          size="md"
          role="alert"
          data-testid="settings-test-failure"
        >
          <p className="flex items-start gap-2 font-medium">
            <NoticeIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{t('settings.testFailed')}</span>
          </p>
          <p className="mt-1 pl-6 text-fg-body">
            {t(PROVIDER_FAILURE_HINT_KEYS[failureHint.kind])}
          </p>
          {testResult.status !== undefined && (
            <p className="mt-1 pl-6 text-xs text-fg-muted">
              {t('chat.errorStatus', { status: testResult.status })}
            </p>
          )}
          {testResult.detail && (
            <details className="mt-2 pl-6">
              <summary className="cursor-pointer select-none text-xs font-medium underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-status-danger">
                {t('chat.errorDetailSummary')}
              </summary>
              <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded bg-surface-raised p-2 text-xs text-fg-body">
                {testResult.detail}
              </pre>
            </details>
          )}
        </BaseNotice>
      )}

      <BaseTypography
        as="p"
        variant="plain"
        role="status"
        aria-live="polite"
        data-testid="settings-save-status"
        className="sr-only"
      >
        {saveState === 'saved'
          ? t('settings.saved')
          : saveState === 'error'
            ? t('settings.saveFailed')
            : ''}
      </BaseTypography>
    </div>
  )
}
