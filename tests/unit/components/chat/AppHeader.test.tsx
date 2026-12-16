import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import AppHeader from '@/components/chat/AppHeader'
import { renderWithProviders, screen, waitFor, within } from '@tests/unit/render'
import { expectNoA11yViolations } from '@tests/unit/a11y'

type HeaderProps = ComponentProps<typeof AppHeader>

function header(overrides: Partial<HeaderProps> = {}) {
  return (
    <AppHeader
      onOpenSettings={vi.fn()}
      onToggleSidebar={vi.fn()}
      onToggleStudyTools={vi.fn()}
      {...overrides}
    />
  )
}

describe('AppHeader', () => {
  it('opens the language listbox and switches to PT-BR', async () => {
    const { user, container } = renderWithProviders(header(), { locale: 'en-US' })

    await expectNoA11yViolations(container, { name: 'header/default' })

    const trigger = screen.getByTestId('header-language-trigger')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')

    await user.click(trigger)
    const menu = screen.getByTestId('header-language-menu')
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(within(menu).getAllByTestId('header-language-option')).toHaveLength(2)

    await expectNoA11yViolations(container, { name: 'header/language-menu-open' })

    await user.click(
      within(menu)
        .getAllByTestId('header-language-option')
        .find((option) => option.dataset.locale === 'pt-BR')!,
    )

    expect(screen.queryByTestId('header-language-menu')).not.toBeInTheDocument()
    expect(localStorage.getItem('roadmap.locale.v1')).toBe('pt-BR')
    await waitFor(() => expect(document.documentElement.lang).toBe('pt-BR'))
  })

  it('switches the theme and applies the dark class to <html>', async () => {
    const { user, container } = renderWithProviders(header(), { theme: 'light' })

    await user.click(screen.getByTestId('header-theme-trigger'))
    const menu = screen.getByTestId('header-theme-menu')
    await expectNoA11yViolations(container, { name: 'header/theme-menu-open', theme: 'light' })
    await user.click(
      within(menu)
        .getAllByTestId('header-theme-option')
        .find((option) => option.dataset.theme === 'dark')!,
    )

    expect(localStorage.getItem('roadmap.theme.v1')).toBe('dark')
    await waitFor(() => expect(document.documentElement).toHaveClass('dark'))
  })

  it('follows the OS preference when the mode is system', async () => {
    const { container } = renderWithProviders(header(), { theme: 'system', systemDark: true })

    expect(document.documentElement).toHaveClass('dark')
    await expectNoA11yViolations(container, { name: 'header/dark', theme: 'dark' })
  })

  it('moves through language options with the arrow keys', async () => {
    const { user } = renderWithProviders(header(), { locale: 'en-US' })

    await user.click(screen.getByTestId('header-language-trigger'))
    const options = screen.getAllByTestId('header-language-option')
    expect(options[1]).toHaveFocus()

    await user.keyboard('{ArrowDown}')
    expect(options[0]).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(screen.queryByTestId('header-language-menu')).not.toBeInTheDocument()
    expect(screen.getByTestId('header-language-trigger')).toHaveFocus()
  })

  it('opens settings from the gear button', async () => {
    const onOpenSettings = vi.fn()
    const { user } = renderWithProviders(header({ onOpenSettings }))

    await user.click(screen.getByTestId('header-settings-button'))
    expect(onOpenSettings).toHaveBeenCalledTimes(1)
  })
})
