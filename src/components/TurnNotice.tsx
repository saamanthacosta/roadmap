/**
 * In-chat notice attached to the assistant turn that produced it.
 *
 * Three variants share one structure:
 * - `error` — a red card for a transport/provider failure, with a cause-specific
 *   hint, the HTTP status when known, the provider body behind a disclosure and
 *   an optional shortcut to the AI settings that would fix it;
 * - `warning` — an amber card for a settled reply that is not a roadmap;
 * - `off-topic` — the same amber card for an intentional refusal, announced
 *   politely and showing the model's sentence plus a study-topic hint.
 *
 * The raw `ProviderError.message` is passed for classification only and is never
 * rendered. No new colors are introduced: the cards reuse `--status-danger`,
 * `--status-warning`, `--surface-raised` and `--border`.
 */
import type { ProviderErrorCode } from '../lib/llm/types'
import { describeProviderFailure } from '../lib/llm/error-hints'
import { PROVIDER_FAILURE_HINT_KEYS } from '../lib/llm/hint-keys'
import { useI18n } from '../lib/i18n/i18n-context'

/** Warning/error glyph shared with the settings validation card. */
export function NoticeIcon({ className }: { className: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="currentColor"
      className={className}
    >
      <path
        fillRule="evenodd"
        d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495ZM10 6a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 10 6Zm0 9a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"
        clipRule="evenodd"
      />
    </svg>
  )
}

export interface TurnNoticeProps {
  variant: 'error' | 'warning' | 'off-topic'
  /** Machine-readable failure category (error variant). */
  code?: ProviderErrorCode
  /** HTTP status, shown as `HTTP N` when known. */
  status?: number
  /** Provider body, shown in the collapsed disclosure. */
  detail?: string
  /** Raw `ProviderError.message`; classification only, never rendered. */
  message?: string
  /** Model refusal sentence (off-topic variant); blank uses the fallback copy. */
  sentence?: string
  /** Opens the existing AI settings modal when the fix lives there. */
  onOpenSettings?: () => void
}

export default function TurnNotice({
  variant,
  code,
  status,
  detail,
  message,
  sentence,
  onOpenSettings,
}: TurnNoticeProps) {
  const { t } = useI18n()

  if (variant === 'warning') {
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="turn-warning"
        className="rounded-md border border-status-warning/40 bg-status-warning/10 p-3 text-sm text-status-warning"
      >
        <p className="flex items-start gap-2 font-medium">
          <NoticeIcon className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{t('chat.warningTitle')}</span>
        </p>
        <p className="mt-1 pl-6 text-fg-body">{t('chat.warningHint')}</p>
      </div>
    )
  }

  if (variant === 'off-topic') {
    const shown = sentence?.trim() ? sentence.trim() : t('chat.offTopicFallback')
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="turn-off-topic"
        className="rounded-md border border-status-warning/40 bg-status-warning/10 p-3 text-sm text-status-warning"
      >
        <p className="flex items-start gap-2 font-medium">
          <NoticeIcon className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{t('chat.offTopicTitle')}</span>
        </p>
        <p className="mt-1 pl-6 text-fg-body">{shown}</p>
        <p className="mt-1 pl-6 text-fg-muted">{t('chat.offTopicHint')}</p>
      </div>
    )
  }

  const hint = describeProviderFailure({ code, status, detail, message })
  const showSettings = hint.showSettingsAction && onOpenSettings !== undefined

  return (
    <div
      role="alert"
      data-testid="turn-error"
      data-hint={hint.kind}
      className="rounded-md border border-status-danger/40 bg-status-danger/10 p-3 text-sm text-status-danger"
    >
      <p className="flex items-start gap-2 font-medium">
        <NoticeIcon className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{t('chat.errorTitle')}</span>
      </p>
      <p className="mt-1 pl-6 text-fg-body">{t(PROVIDER_FAILURE_HINT_KEYS[hint.kind])}</p>
      {status !== undefined && (
        <p className="mt-1 pl-6 text-xs text-fg-muted">
          {t('chat.errorStatus', { status })}
        </p>
      )}
      {detail && (
        <details className="mt-2 pl-6">
          <summary className="cursor-pointer select-none text-xs font-medium underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-status-danger">
            {t('chat.errorDetailSummary')}
          </summary>
          <pre data-testid="turn-error-detail" className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded bg-surface-raised p-2 text-xs text-fg-body">
            {detail}
          </pre>
        </details>
      )}
      {showSettings && (
        <button
          type="button"
          data-testid="turn-settings-button"
          onClick={onOpenSettings}
          className="mt-2 ml-6 inline-flex items-center rounded-md border border-status-danger/40 bg-surface-raised px-2.5 py-1 text-xs font-medium text-status-danger transition-colors hover:bg-status-danger/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-status-danger focus-visible:ring-offset-2 focus-visible:ring-offset-surface-raised"
        >
          {t('chat.openSettings')}
        </button>
      )}
    </div>
  )
}
