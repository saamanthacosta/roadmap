import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders, screen } from '@tests/unit/render'
import { BaseButton } from '@/components/ui/BaseButton'

describe('BaseButton', () => {
  it('renders a token-styled primary button and handles clicks', async () => {
    const onClick = vi.fn()
    const { user } = renderWithProviders(
      <BaseButton variant="primary" onClick={onClick}>
        Save
      </BaseButton>,
    )

    const button = screen.getByRole('button', { name: 'Save' })
    expect(button).toHaveAttribute('type', 'button')
    expect(button.className).toContain('bg-accent')
    expect(button.className).toContain('focus-visible:outline-accent')

    await user.click(button)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('supports secondary, ghost and danger variants with sizes', () => {
    renderWithProviders(
      <>
        <BaseButton variant="secondary" size="sm">
          Secondary
        </BaseButton>
        <BaseButton variant="ghost" size="lg">
          Ghost
        </BaseButton>
        <BaseButton variant="danger" size="xs">
          Danger
        </BaseButton>
      </>,
    )

    expect(screen.getByRole('button', { name: 'Secondary' }).className).toContain(
      'border-border',
    )
    expect(screen.getByRole('button', { name: 'Ghost' }).className).toContain('px-3')
    expect(screen.getByRole('button', { name: 'Danger' }).className).toContain(
      'bg-status-danger',
    )
  })

  it('disables itself while loading and announces the busy state', () => {
    const onClick = vi.fn()
    renderWithProviders(
      <BaseButton loading onClick={onClick}>
        Saving
      </BaseButton>,
    )

    const button = screen.getByRole('button', { name: /Saving/ })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')
    expect(button).toHaveAttribute('data-loading', 'true')
    expect(screen.getByTestId('button-loading-spinner')).toHaveAttribute('aria-hidden', 'true')
  })

  it('forwards refs and respects an explicit disabled flag', () => {
    const ref = createRef<HTMLButtonElement>()
    renderWithProviders(
      <BaseButton ref={ref} disabled>
        Disabled
      </BaseButton>,
    )

    expect(ref.current).toBeInstanceOf(HTMLButtonElement)
    expect(ref.current).toBeDisabled()
  })
})
