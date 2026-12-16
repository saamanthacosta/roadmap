import { describe, expect, it } from 'vitest'
import { renderWithProviders, screen } from '@tests/unit/render'
import { BaseBadge } from '@/components/ui/BaseBadge'

describe('BaseBadge', () => {
  it('renders a token-toned pill', () => {
    renderWithProviders(<BaseBadge tone="success">Beginner</BaseBadge>)

    const badge = screen.getByText('Beginner')
    expect(badge.tagName).toBe('SPAN')
    expect(badge.className).toContain('rounded-full')
    expect(badge.className).toContain('bg-status-success/10')
    expect(badge.className).toContain('text-status-success')
  })

  it('defaults to neutral and merges classes', () => {
    renderWithProviders(
      <BaseBadge data-testid="badge" className="extra">
        Tag
      </BaseBadge>,
    )

    const badge = screen.getByTestId('badge')
    expect(badge.className).toContain('bg-surface-muted')
    expect(badge.className).toContain('extra')
  })
})
