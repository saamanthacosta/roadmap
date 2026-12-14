import { describe, expect, it, vi } from 'vitest'
import SettingsModal from './SettingsModal'
import { renderWithProviders, screen } from '../test/render'
import { sampleSettings } from '../test/fixtures'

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
  it('opens the native dialog and renders the panel', () => {
    renderWithProviders(modal(true))

    const dialog = screen.getByTestId('settings-dialog')
    expect(dialog).toHaveAttribute('open')
    expect(screen.getByTestId('settings-panel')).toBeInTheDocument()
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
