import { useState, type ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import SettingsPanel from './SettingsPanel'
import { clearKey } from '../lib/settings/llm-settings'
import { renderWithProviders, screen } from '../test/render'
import { sampleSettings } from '../test/fixtures'

type PanelProps = ComponentProps<typeof SettingsPanel>

function panel(overrides: Partial<PanelProps> = {}) {
  return (
    <SettingsPanel
      settings={sampleSettings}
      onSave={vi.fn(() => true)}
      onClearKey={vi.fn()}
      storageAvailable
      lastSavePersisted={null}
      externalUpdate={false}
      onDismissExternalUpdate={vi.fn()}
      {...overrides}
    />
  )
}

describe('SettingsPanel', () => {
  it('saves an edited model and shows the unsaved cue', async () => {
    const onSave = vi.fn(() => true)
    const { user } = renderWithProviders(panel({ onSave }))

    expect(screen.getByTestId('settings-masked-key')).toHaveTextContent('1234')
    expect(screen.queryByTestId('settings-unsaved-indicator')).not.toBeInTheDocument()

    await user.clear(screen.getByTestId('settings-model-input'))
    await user.type(screen.getByTestId('settings-model-input'), 'gpt-4.1')

    expect(screen.getByTestId('settings-unsaved-indicator')).toBeInTheDocument()
    await user.click(screen.getByTestId('settings-save-button'))

    expect(onSave).toHaveBeenCalledWith({ ...sampleSettings, model: 'gpt-4.1' })
  })

  it('clears a saved key immediately', async () => {
    const onClearKey = vi.fn()

    function ClearKeyHarness() {
      const [settings, setSettings] = useState(sampleSettings)
      return (
        <SettingsPanel
          settings={settings}
          onSave={vi.fn(() => true)}
          onClearKey={() => {
            setSettings(clearKey(settings))
            onClearKey()
          }}
          storageAvailable
          lastSavePersisted={null}
          externalUpdate={false}
          onDismissExternalUpdate={vi.fn()}
        />
      )
    }

    const { user } = renderWithProviders(<ClearKeyHarness />)

    await user.click(screen.getByTestId('settings-clear-key-button'))
    expect(onClearKey).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('settings-api-key-input')).toHaveValue('')
  })

  it('adopts the registry defaults when the provider changes', async () => {
    const { user } = renderWithProviders(
      panel({ settings: { ...sampleSettings, apiKey: '' } }),
    )

    await user.selectOptions(screen.getByTestId('settings-provider-select'), 'anthropic')

    expect(screen.getByTestId('settings-provider-select')).toHaveValue('anthropic')
    expect(screen.getByTestId('settings-model-input')).not.toHaveValue('gpt-4o-mini')
    expect(screen.getByTestId('settings-api-key-input')).toHaveValue('')
  })

  it('shows the storage warning when persistence is unavailable', () => {
    renderWithProviders(panel({ storageAvailable: false }))

    expect(screen.getByTestId('settings-storage-notice')).toBeInTheDocument()
  })
})
