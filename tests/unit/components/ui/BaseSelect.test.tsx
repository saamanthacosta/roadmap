import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders, screen } from '@tests/unit/render'
import { BaseSelect } from '@/components/ui/BaseSelect'

const options = [
  { value: 'openai', label: 'OpenAI' },
  { value: 'anthropic', label: 'Anthropic' },
]

describe('BaseSelect', () => {
  it('renders a labelled native select with padded 44px styling', async () => {
    const onChange = vi.fn()
    const { user } = renderWithProviders(
      <BaseSelect
        label="Provider"
        options={options}
        defaultValue="openai"
        onChange={onChange}
      />,
    )

    const select = screen.getByLabelText('Provider')
    expect(select.tagName).toBe('SELECT')
    expect(select.className).toContain('min-h-11')
    expect(select.className).toContain('px-4')
    expect(select.className).toContain('pr-11')
    expect(select.className).toContain('appearance-none')
    expect(select.className).toContain('py-3')
    expect(screen.getByTestId('select-chevron')).toHaveClass('right-4')
    expect(screen.getByRole('option', { name: 'Anthropic' })).toBeInTheDocument()

    await user.selectOptions(select, 'anthropic')
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('supports children options and validation wiring', () => {
    renderWithProviders(
      <BaseSelect
        label="Provider"
        error="Pick one"
        errorTestId="provider-error"
        helperText="Used for new chats"
        helperTestId="provider-help"
        defaultValue="openai"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </BaseSelect>,
    )

    const select = screen.getByLabelText('Provider')
    expect(select).toHaveAttribute('aria-invalid', 'true')
    expect(select.getAttribute('aria-describedby')).toContain(screen.getByTestId('provider-error').id)
    expect(select.getAttribute('aria-describedby')).toContain(screen.getByTestId('provider-help').id)
  })

  it('respects disabled state', () => {
    renderWithProviders(<BaseSelect label="Provider" options={options} disabled />)
    expect(screen.getByLabelText('Provider')).toBeDisabled()
  })
})
