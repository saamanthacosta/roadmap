/**
 * Approximate-size control for the next roadmap request.
 *
 * The choice is session-only state owned by `App`: it changes the node-count
 * band interpolated into the system prompt of the next send and never rewrites
 * an existing graph. Segmented native buttons keep the control keyboard
 * operable with `aria-pressed` instead of introducing a custom widget.
 */
import type { MessageKey } from '../lib/i18n/dictionaries/en-US'
import { useI18n } from '../lib/i18n/i18n-context'
import { STEP_RANGES, type RoadmapStepSize } from '../lib/roadmap/prompt'

/** Render order and labels of the available sizes. */
const OPTIONS: readonly RoadmapStepSize[] = ['auto', 'compact', 'standard', 'detailed']

const LABEL_KEYS: Record<RoadmapStepSize, MessageKey> = {
  auto: 'composer.stepSize.auto',
  compact: 'composer.stepSize.compact',
  standard: 'composer.stepSize.standard',
  detailed: 'composer.stepSize.detailed',
}

export interface StepSizeControlProps {
  /** Currently selected band. */
  value: RoadmapStepSize
  /** Called with the newly selected band. */
  onChange: (size: RoadmapStepSize) => void
  /** Disables every option; the composer never needs this today. */
  disabled?: boolean
}

export default function StepSizeControl({ value, onChange, disabled }: StepSizeControlProps) {
  const { t } = useI18n()
  const current = STEP_RANGES[value]

  return (
    <div
      role="group"
      aria-label={t('composer.stepSizeAria', { min: current.min, max: current.max })}
      data-testid="composer-step-size"
      className="flex flex-wrap items-center gap-x-2 gap-y-1"
    >
      <span className="text-xs font-medium text-fg-muted">{t('composer.stepSize')}</span>
      <div className="flex flex-wrap gap-1">
        {OPTIONS.map((size) => {
          const range = STEP_RANGES[size]
          const selected = size === value
          return (
            <button
              key={size}
              type="button"
              data-testid="composer-step-size-option"
              data-size={size}
              aria-pressed={selected}
              disabled={disabled}
              onClick={() => onChange(size)}
              className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                selected
                  ? 'border-accent bg-accent text-surface-raised'
                  : 'border-border bg-surface-raised text-fg-body hover:bg-surface-muted'
              } disabled:cursor-not-allowed disabled:opacity-60`}
            >
              {t(LABEL_KEYS[size], { min: range.min, max: range.max })}
            </button>
          )
        })}
      </div>
    </div>
  )
}
