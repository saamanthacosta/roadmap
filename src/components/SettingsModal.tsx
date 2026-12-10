/**
 * AI settings modal.
 *
 * Uses the native `<dialog>` element, mirroring `RoadmapNodeDialog`: `showModal()`
 * gives an inert backdrop, Escape-to-close and focus restoration to the gear
 * button for free. The panel content only renders while the dialog is open, so
 * unsaved draft edits are discarded on close and reopening shows persisted
 * settings. The dialog itself stays mounted so `App` (and the chat stream) is
 * never remounted.
 */
import { useEffect, useId, useRef } from 'react'
import { useI18n } from '../lib/i18n/i18n-context'
import type { LlmSettings } from '../lib/settings/llm-settings'
import SettingsPanel from './SettingsPanel'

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
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = `settings-title-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (open && !dialog.open) dialog.showModal()
    else if (!open && dialog.open) dialog.close()
  }, [open])

  const close = () => dialogRef.current?.close()

  return (
    <dialog
      ref={dialogRef}
      data-testid="settings-dialog"
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        // A click on the dialog itself (not its content) is a backdrop click.
        if (event.target === event.currentTarget) close()
      }}
      className="max-h-[calc(100dvh-2rem)] w-[min(32rem,calc(100vw-2rem))] rounded-lg bg-surface-raised p-0 text-fg shadow-xl backdrop:bg-black/40 dark:backdrop:bg-black/70"
    >
      {open && (
        <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border p-4">
            <h2 id={titleId} className="text-lg font-semibold">
              {t('settings.title')}
            </h2>
            <button
              type="button"
              data-testid="settings-close-button"
              onClick={close}
              aria-label={t('settings.close')}
              className="shrink-0 rounded p-1 text-xl leading-none text-fg-muted hover:bg-gray-100 hover:text-gray-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:hover:bg-gray-800 dark:hover:text-gray-100 dark:focus-visible:outline-blue-400"
            >
              ×
            </button>
          </div>
          <div className="min-h-0 overflow-y-auto p-4">
            <SettingsPanel
              settings={settings}
              onSave={onSave}
              onClearKey={onClearKey}
              storageAvailable={storageAvailable}
              lastSavePersisted={lastSavePersisted}
              externalUpdate={externalUpdate}
              onDismissExternalUpdate={onDismissExternalUpdate}
            />
          </div>
        </div>
      )}
    </dialog>
  )
}
