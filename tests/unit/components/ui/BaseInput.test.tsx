import { createRef } from 'react'
import { describe, expect, it } from 'vitest'
import { renderWithProviders, screen } from '@tests/unit/render'
import { BaseInput } from '@/components/ui/BaseInput'

describe('BaseInput', () => {
  it('associates a label with the input', () => {
    renderWithProviders(<BaseInput label="Model" defaultValue="gpt-4o-mini" />)

    const input = screen.getByLabelText('Model')
    expect(input).toHaveValue('gpt-4o-mini')
    expect(input.id).toBeTruthy()
  })

  it('wires error state, aria-invalid and aria-describedby together', () => {
    renderWithProviders(
      <BaseInput
        label="Base URL"
        defaultValue="not-a-url"
        error="Use a valid URL"
        errorTestId="url-error"
        helperText="Leave empty for the default"
        helperTestId="url-help"
      />,
    )

    const input = screen.getByLabelText('Base URL')
    const error = screen.getByTestId('url-error')
    const help = screen.getByTestId('url-help')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(error).toHaveAttribute('role', 'alert')
    expect(error).toHaveTextContent('Use a valid URL')
    expect(help).toHaveTextContent('Leave empty for the default')
    expect(input.getAttribute('aria-describedby')).toContain(error.id)
    expect(input.getAttribute('aria-describedby')).toContain(help.id)
    expect(input.className).toContain('border-status-danger')
  })

  it('supports password type, placeholder, disabled and ref forwarding', async () => {
    const ref = createRef<HTMLInputElement>()
    const { user } = renderWithProviders(
      <BaseInput
        ref={ref}
        type="password"
        placeholder="Paste key"
        aria-label="API key"
        autoComplete="off"
      />,
    )

    const input = screen.getByLabelText('API key')
    expect(input).toHaveAttribute('type', 'password')
    expect(input).toHaveAttribute('placeholder', 'Paste key')
    await user.type(input, 'secret')
    expect(input).toHaveValue('secret')
    expect(ref.current).toBe(input)
  })

  it('renders a plain radio input without field chrome', () => {
    renderWithProviders(
      <BaseInput variant="plain" type="radio" aria-label="Choice" className="mt-1 accent-accent" />,
    )

    const radio = screen.getByRole('radio', { name: 'Choice' })
    expect(radio.className).toContain('accent-accent')
    expect(radio.className).not.toContain('border-border')
  })
})
