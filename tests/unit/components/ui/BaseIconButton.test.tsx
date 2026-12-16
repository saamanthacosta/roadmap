import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders, screen } from '@tests/unit/render'
import { BaseIconButton } from '@/components/ui/BaseIconButton'

describe('BaseIconButton', () => {
  it('exposes the required aria-label and token focus ring', async () => {
    const onClick = vi.fn()
    const { user } = renderWithProviders(
      <BaseIconButton aria-label="Close dialog" onClick={onClick}>
        <span aria-hidden="true">×</span>
      </BaseIconButton>,
    )

    const button = screen.getByRole('button', { name: 'Close dialog' })
    expect(button.className).toContain('focus-visible:ring-accent')
    expect(button.className).toContain('h-9')
    expect(button).toHaveAttribute('type', 'button')

    await user.click(button)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('supports primary circle and large touch sizes', () => {
    const ref = createRef<HTMLButtonElement>()
    renderWithProviders(
      <BaseIconButton
        ref={ref}
        variant="primary"
        shape="circle"
        size="lg"
        aria-label="Send"
      >
        <span aria-hidden="true">→</span>
      </BaseIconButton>,
    )

    const button = screen.getByRole('button', { name: 'Send' })
    expect(button.className).toContain('bg-accent')
    expect(button.className).toContain('rounded-full')
    expect(button.className).toContain('h-11')
    expect(button.className).toContain('w-11')
    expect(ref.current).toBe(button)
  })

  it('respects disabled and loading states', () => {
    renderWithProviders(
      <BaseIconButton aria-label="Stop" loading>
        <span aria-hidden="true">■</span>
      </BaseIconButton>,
    )

    const button = screen.getByRole('button', { name: 'Stop' })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')
  })
})
