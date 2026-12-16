import { describe, expect, it, vi } from 'vitest'
import TurnNotice from '@/components/chat/TurnNotice'
import { renderWithProviders, screen } from '@tests/unit/render'
import { expectNoA11yViolations } from '@tests/unit/a11y'

describe('TurnNotice', () => {
  it('renders a transport error with a settings shortcut and provider body', async () => {
    const onOpenSettings = vi.fn()
    const { user, container } = renderWithProviders(
      <TurnNotice
        variant="error"
        code="auth"
        status={401}
        detail="invalid api key"
        onOpenSettings={onOpenSettings}
      />,
    )

    expect(screen.getByTestId('turn-error')).toHaveAttribute('data-hint', 'auth')
    expect(screen.getByTestId('turn-error')).toHaveTextContent('401')
    expect(screen.getByTestId('turn-error-detail')).toHaveTextContent('invalid api key')
    await expectNoA11yViolations(container, { name: 'chat/turn-error' })

    await user.click(screen.getByTestId('turn-settings-button'))
    expect(onOpenSettings).toHaveBeenCalledTimes(1)
  })

  it('renders the warning and off-topic variants without an error card', () => {
    const { rerender } = renderWithProviders(<TurnNotice variant="warning" />)
    expect(screen.getByTestId('turn-warning')).toBeInTheDocument()
    expect(screen.queryByTestId('turn-error')).not.toBeInTheDocument()

    rerender(<TurnNotice variant="off-topic" sentence="Only study topics, please." />)
    expect(screen.getByTestId('turn-off-topic')).toHaveTextContent('Only study topics, please.')
  })
})
