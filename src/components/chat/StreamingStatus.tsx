/**
 * Accessible progress label for one assistant turn.
 *
 * The bubble renders a single stable node per turn and only its text changes
 * when the phase advances, so a polite live region announces each phase once
 * instead of every streamed token. The dot animates only when the OS allows
 * motion (`motion-safe:`); reduced-motion users still get the live label.
 */
import { useI18n } from '@/i18n/i18n-context'
import type { MessageKey } from '@/i18n/dictionaries/en-US'
import type { StreamProgressPhase } from '@/utils/streaming/stream-phase'
import { BaseTypography } from '@/components/ui'

/** Progress phases. Terminal failures are rendered by `TurnNotice`, not here. */
export type StreamingStatusPhase = StreamProgressPhase

const LABEL_KEYS: Record<StreamingStatusPhase, MessageKey> = {
  thinking: 'chat.thinking',
  drafting: 'chat.drafting',
  refining: 'chat.refining',
  stopped: 'chat.stopped',
}

const ACTIVE_PHASES: Record<StreamingStatusPhase, boolean> = {
  thinking: true,
  drafting: true,
  refining: true,
  stopped: false,
}

export interface StreamingStatusProps {
  phase: StreamingStatusPhase
  /**
   * Optional copy override. The node chat uses it so its stopped state does not
   * read the roadmap-specific default; the main chat keeps its labels.
   */
  label?: string
}

export default function StreamingStatus({ phase, label }: StreamingStatusProps) {
  const { t } = useI18n()
  const active = ACTIVE_PHASES[phase]

  return (
    <BaseTypography
      as="p"
      variant="plain"
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-testid="stream-status"
      data-phase={phase}
      className="flex items-center gap-2 text-sm text-fg-muted"
    >
      <span
        aria-hidden="true"
        className={`inline-block h-2 w-2 shrink-0 rounded-full ${
          active
            ? 'bg-accent motion-safe:animate-pulse'
            : 'bg-fg-muted'
        }`}
      />
      <span className="min-w-0 break-words">{label ?? t(LABEL_KEYS[phase])}</span>
    </BaseTypography>
  )
}
