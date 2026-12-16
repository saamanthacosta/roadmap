/**
 * Approximate-size control for the next roadmap request.
 *
 * The choice is session-only state owned by `App`: it changes the node-count
 * band interpolated into the system prompt of the next send and never rewrites
 * an existing graph. Segmented native buttons keep the control keyboard
 * operable with `aria-pressed` instead of introducing a custom widget.
 */
import type { MessageKey } from '@/i18n/dictionaries/en-US'
import { useI18n } from '@/i18n/i18n-context'
import { STEP_RANGES, type RoadmapStepSize } from '@/utils/roadmap/prompt'
import { BaseButton, BaseTypography } from '@/components/ui'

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
      className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1"
    >
      <BaseTypography as="span" variant="caption" className="font-medium">
        {t('composer.stepSize')}
      </BaseTypography>
      <div className="flex flex-wrap gap-1">
        {OPTIONS.map((size) => {
          const range = STEP_RANGES[size]
          const selected = size === value
          return (
            <BaseButton
              key={size}
              type="button"
              variant={selected ? 'primary' : 'secondary'}
              size="none"
              data-testid="composer-step-size-option"
              data-size={size}
              aria-pressed={selected}
              disabled={disabled}
              onClick={() => onChange(size)}
              className="touch-target rounded-full px-2.5 py-1 text-center text-xs"
            >
              {t(LABEL_KEYS[size], { min: range.min, max: range.max })}
            </BaseButton>
          )
        })}
      </div>
    </div>
  )
}
