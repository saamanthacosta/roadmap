import { describe, expect, it, vi } from 'vitest'
import SettingsModal from '@/components/settings/SettingsModal'
import { renderWithProviders, screen } from '@tests/unit/render'
import { sampleSettings } from '@tests/unit/fixtures'
import { expectNoA11yViolations } from '@tests/unit/a11y'

function modal(open: boolean, onClose = vi.fn()) {
  return (
    <SettingsModal
      open={open}
      onClose={onClose}
      settings={sampleSettings}
      onSave={vi.fn(() => true)}
      onClearKey={vi.fn()}
      storageAvailable
      lastSavePersisted={null}
      externalUpdate={false}
      onDismissExternalUpdate={vi.fn()}
    />
  )
}

describe('SettingsModal', () => {
  it('opens the native dialog and renders the panel', async () => {
    const { container } = renderWithProviders(modal(true))

    const dialog = screen.getByTestId('settings-dialog')
    expect(dialog).toHaveAttribute('open')
    expect(screen.getByTestId('settings-panel')).toBeInTheDocument()
    await expectNoA11yViolations(container, { name: 'settings/modal-open' })
  })

  it('closes the dialog from the close button', async () => {
    const { user } = renderWithProviders(modal(true))
    const dialog = screen.getByTestId('settings-dialog') as HTMLDialogElement

    await user.click(screen.getByTestId('settings-close-button'))
    expect(dialog.open).toBe(false)
    expect(dialog).not.toHaveAttribute('open')
  })

  it('does not render panel content while closed', () => {
    renderWithProviders(modal(false))

    expect(screen.queryByTestId('settings-panel')).not.toBeInTheDocument()
  })
})
