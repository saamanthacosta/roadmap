/**
 * AI settings modal.
 *
 * Composes `BaseDialog`: centered modal on desktop and a bottom sheet below
 * `md`. Native `showModal()` gives an inert backdrop, Escape-to-close and focus
 * restoration to the gear button for free. The panel content only renders while
 * the dialog is open, so unsaved draft edits are discarded on close and
 * reopening shows persisted settings. The dialog itself stays mounted so `App`
 * (and the chat stream) is never remounted.
 */
import { useI18n } from '@/i18n/i18n-context'
import type { LlmSettings } from '@/services/settings/llm-settings'
import SettingsPanel from './SettingsPanel'
import { BaseDialog } from '@/components/ui'

export interface SettingsModalProps {
  /** Whether the dialog is open. */
  open: boolean
  /** Called after the dialog closes, however it was dismissed. */
  onClose: () => void
  settings: LlmSettings
  /** Persist the given settings; true when they reached storage. */
  onSave: (settings: LlmSettings) => boolean
  onClearKey: () => void
  /** False when the browser blocks storage (e.g. private mode) or is full. */
  storageAvailable: boolean
  /** Whether the most recent save reached storage; null before the first save. */
  lastSavePersisted: boolean | null
  /** True when another tab changed the settings since the last local save. */
  externalUpdate: boolean
  onDismissExternalUpdate: () => void
}

export default function SettingsModal({
  open,
  onClose,
  settings,
  onSave,
  onClearKey,
  storageAvailable,
  lastSavePersisted,
  externalUpdate,
  onDismissExternalUpdate,
}: SettingsModalProps) {
  const { t } = useI18n()

  return (
    <BaseDialog
      open={open}
      onClose={onClose}
      side="bottom"
      size="sm"
      data-testid="settings-dialog"
      title={t('settings.title')}
      showCloseButton
      closeLabel={t('settings.close')}
      closeButtonTestId="settings-close-button"
      bodyClassName="min-h-0 overflow-y-auto overscroll-contain p-4"
    >
      <SettingsPanel
        settings={settings}
        onSave={onSave}
        onClearKey={onClearKey}
        storageAvailable={storageAvailable}
        lastSavePersisted={lastSavePersisted}
        externalUpdate={externalUpdate}
        onDismissExternalUpdate={onDismissExternalUpdate}
      />
    </BaseDialog>
  )
}
