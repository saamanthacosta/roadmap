/**
 * In-chat notice attached to the assistant turn that produced it.
 *
 * Three variants share one structure built on `BaseNotice`:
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
import type { ProviderErrorCode } from '@/services/llm/types'
import { describeProviderFailure } from '@/services/llm/error-hints'
import { PROVIDER_FAILURE_HINT_KEYS } from '@/services/llm/hint-keys'
import { useI18n } from '@/i18n/i18n-context'
import { BaseButton, BaseNotice, BaseTypography, NoticeIcon } from '@/components/ui'

export { NoticeIcon }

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
      <BaseNotice
        variant="warning"
        size="md"
        role="status"
        aria-live="polite"
        data-testid="turn-warning"
      >
        <BaseTypography as="p" variant="plain" className="flex items-start gap-2 font-medium">
          <NoticeIcon className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{t('chat.warningTitle')}</span>
        </BaseTypography>
        <BaseTypography as="p" variant="plain" className="mt-1 pl-6 text-fg-body">
          {t('chat.warningHint')}
        </BaseTypography>
      </BaseNotice>
    )
  }

  if (variant === 'off-topic') {
    const shown = sentence?.trim() ? sentence.trim() : t('chat.offTopicFallback')
    return (
      <BaseNotice
        variant="warning"
        size="md"
        role="status"
        aria-live="polite"
        data-testid="turn-off-topic"
      >
        <BaseTypography as="p" variant="plain" className="flex items-start gap-2 font-medium">
          <NoticeIcon className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{t('chat.offTopicTitle')}</span>
        </BaseTypography>
        <BaseTypography as="p" variant="plain" className="mt-1 break-words pl-6 text-fg-body">
          {shown}
        </BaseTypography>
        <BaseTypography as="p" variant="plain" className="mt-1 break-words pl-6 text-fg-muted">
          {t('chat.offTopicHint')}
        </BaseTypography>
      </BaseNotice>
    )
  }

  const hint = describeProviderFailure({ code, status, detail, message })
  const showSettings = hint.showSettingsAction && onOpenSettings !== undefined

  return (
    <BaseNotice
      variant="error"
      size="md"
      role="alert"
      data-testid="turn-error"
      data-hint={hint.kind}
    >
      <BaseTypography as="p" variant="plain" className="flex items-start gap-2 font-medium">
        <NoticeIcon className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{t('chat.errorTitle')}</span>
      </BaseTypography>
      <BaseTypography as="p" variant="plain" className="mt-1 break-words pl-6 text-fg-body">
        {t(PROVIDER_FAILURE_HINT_KEYS[hint.kind])}
      </BaseTypography>
      {status !== undefined && (
        <BaseTypography as="p" variant="plain" className="mt-1 break-words pl-6 text-xs text-fg-muted">
          {t('chat.errorStatus', { status })}
        </BaseTypography>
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
        <BaseButton
          type="button"
          variant="danger-outline"
          size="xs"
          data-testid="turn-settings-button"
          onClick={onOpenSettings}
          className="ml-6 mt-2 inline-flex"
        >
          {t('chat.openSettings')}
        </BaseButton>
      )}
    </BaseNotice>
  )
}
