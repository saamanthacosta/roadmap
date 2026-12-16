import { createRef } from 'react'
import { describe, expect, it } from 'vitest'
import { renderWithProviders, screen } from '@tests/unit/render'
import { BaseTextarea } from '@/components/ui/BaseTextarea'

describe('BaseTextarea', () => {
  it('forwards the ref, class and style overrides for composer auto-grow', () => {
    const ref = createRef<HTMLTextAreaElement>()
    renderWithProviders(
      <BaseTextarea
        ref={ref}
        variant="composer"
        aria-label="Message"
        rows={1}
        className="max-h-40"
        style={{ height: '36px' }}
      />,
    )

    const textarea = screen.getByLabelText('Message')
    expect(textarea.tagName).toBe('TEXTAREA')
    expect(textarea.className).toContain('max-h-40')
    expect(textarea.className).toContain('resize-none')
    expect(textarea.style.height).toBe('36px')
    expect(ref.current).toBe(textarea)
  })

  it('renders the bare textarea when no label/helper/error wrapper is needed', () => {
    const { container } = renderWithProviders(
      <BaseTextarea variant="composer" aria-label="Composer" />,
    )

    expect(container.firstElementChild?.tagName).toBe('TEXTAREA')
  })

  it('wires label, helper and error text', () => {
    renderWithProviders(
      <BaseTextarea
        label="Notes"
        helperText="Optional"
        error="Too long"
        errorTestId="notes-error"
        helperTestId="notes-help"
      />,
    )

    const textarea = screen.getByLabelText('Notes')
    expect(textarea).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByTestId('notes-help')).toHaveTextContent('Optional')
    expect(screen.getByTestId('notes-error')).toHaveTextContent('Too long')
    expect(textarea.getAttribute('aria-describedby')).toContain(screen.getByTestId('notes-error').id)
  })

  it('supports disabled state', () => {
    renderWithProviders(<BaseTextarea variant="composer" aria-label="Composer" disabled />)
    expect(screen.getByLabelText('Composer')).toBeDisabled()
  })
})
