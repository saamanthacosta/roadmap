import { describe, expect, it } from 'vitest'
import StreamingStatus from './StreamingStatus'
import { renderWithProviders, screen } from '../test/render'

describe('StreamingStatus', () => {
  it('announces the active stream phase through its data attribute', () => {
    const { rerender } = renderWithProviders(<StreamingStatus phase="thinking" />)

    const status = screen.getByRole('status')
    expect(status).toHaveAttribute('data-phase', 'thinking')
    expect(status).toHaveAttribute('aria-live', 'polite')

    rerender(<StreamingStatus phase="drafting" />)
    expect(screen.getByTestId('stream-status')).toHaveAttribute('data-phase', 'drafting')

    rerender(<StreamingStatus phase="stopped" />)
    expect(screen.getByTestId('stream-status')).toHaveAttribute('data-phase', 'stopped')
  })

  it('accepts a caller-supplied label for the node chat', () => {
    renderWithProviders(<StreamingStatus phase="stopped" label="Answer stopped" />)

    expect(screen.getByRole('status')).toHaveTextContent('Answer stopped')
  })
})
