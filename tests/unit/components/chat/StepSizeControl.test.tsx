import { describe, expect, it, vi } from 'vitest'
import StepSizeControl from '@/components/chat/StepSizeControl'
import { renderWithProviders, screen } from '@tests/unit/render'
import type { RoadmapStepSize } from '@/utils/roadmap/prompt'
import { expectNoA11yViolations } from '@tests/unit/a11y'

describe('StepSizeControl', () => {
  it('marks the current size and reports the selected option', async () => {
    const onChange = vi.fn<(size: RoadmapStepSize) => void>()
    const { user, container } = renderWithProviders(<StepSizeControl value="auto" onChange={onChange} />)

    const options = screen.getAllByTestId('composer-step-size-option')
    expect(options).toHaveLength(4)
    expect(options.find((option) => option.dataset.size === 'auto')).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expectNoA11yViolations(container, { name: 'composer/step-size' })

    const compact = options.find((option) => option.dataset.size === 'compact')
    if (!compact) throw new Error('compact option not rendered')
    await user.click(compact)
    expect(onChange).toHaveBeenCalledWith('compact')
  })

  it('disables every option when requested', () => {
    renderWithProviders(<StepSizeControl value="standard" onChange={vi.fn()} disabled />)

    for (const option of screen.getAllByTestId('composer-step-size-option')) {
      expect(option).toBeDisabled()
    }
  })
})
