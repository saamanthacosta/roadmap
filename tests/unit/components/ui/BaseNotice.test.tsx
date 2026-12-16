import { describe, expect, it } from 'vitest'
import { renderWithProviders, screen } from '@tests/unit/render'
import { BaseNotice, NoticeIcon } from '@/components/ui/BaseNotice'

describe('BaseNotice', () => {
  it('renders each variant with token-based styling and status semantics', () => {
    const { rerender } = renderWithProviders(
      <BaseNotice variant="warning" data-testid="notice">
        Watch out
      </BaseNotice>,
    )

    let notice = screen.getByTestId('notice')
    expect(notice).toHaveAttribute('role', 'status')
    expect(notice.className).toContain('bg-status-warning/10')
    expect(notice.className).toContain('border')

    rerender(
      <BaseNotice variant="error" data-testid="notice">
        Failed
      </BaseNotice>,
    )

    notice = screen.getByTestId('notice')
    expect(notice).toHaveAttribute('role', 'alert')
    expect(notice.className).toContain('bg-status-danger/10')
  })

  it('supports borderless inline and paragraph notices', () => {
    renderWithProviders(
      <BaseNotice
        as="p"
        variant="warning"
        size="xs"
        bordered={false}
        data-testid="inline"
      >
        Inline warning
      </BaseNotice>,
    )

    const notice = screen.getByTestId('inline')
    expect(notice.tagName).toBe('P')
    expect(notice.className).toContain('bg-status-warning/10')
    expect(notice.className).not.toContain('border ')
    expect(notice.className).toContain('p-2')
  })

  it('renders the shared notice icon as decorative', () => {
    renderWithProviders(<NoticeIcon className="h-4 w-4" />)
    expect(document.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })
})
