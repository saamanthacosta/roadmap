/**
 * Details + per-step chat dialog for one roadmap node.
 *
 * Uses the native `<dialog>` element: `showModal()` gives an inert backdrop,
 * Escape-to-close and focus restoration to the card that opened it for free.
 * The graph owns a single instance and drives it with the selected node, so
 * opening another card reuses the same element.
 *
 * On >= 768px the step details and its scoped chat sit side by side, each in its
 * own scroll container. Below that the same panels become Details/Chat tabs so
 * the dialog stays usable at phone widths without leaving the viewport.
 */
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { useI18n } from '../lib/i18n/i18n-context'
import { DIFFICULTY_MESSAGE_KEYS } from '../lib/i18n/translate'
import type { Roadmap, RoadmapNode } from '../lib/roadmap/types'
import type { LlmSettings } from '../lib/settings/llm-settings'
import type { RoadmapChatMessage } from '../lib/streaming/use-chat-stream'
import RoadmapNodeChat from './RoadmapNodeChat'

/** Narrow-layout panes; ignored once both panes fit side by side. */
type NodeTab = 'details' | 'chat'

export interface RoadmapNodeDialogProps {
  roadmap: Roadmap
  /** The node to show; `undefined` closes the dialog. */
  node?: RoadmapNode
  settings: LlmSettings
  /** Whether the current provider can send in the node chat. */
  isConfigured: boolean
  /** This node's conversation, owned by the graph. */
  nodeMessages: RoadmapChatMessage[]
  onNodeMessagesChange: (messages: RoadmapChatMessage[]) => void
  /** Opens AI settings; the dialog closes itself first. */
  onOpenSettings: () => void
  /** Called after the dialog has closed, however it was dismissed. */
  onClose: () => void
}

/** Shared tab-button styling; the selected tab is accent-underlined. */
function tabClass(selected: boolean): string {
  return `-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
    selected
      ? 'border-accent text-fg'
      : 'border-transparent text-fg-muted hover:text-fg'
  }`
}

export default function RoadmapNodeDialog({
  roadmap,
  node,
  settings,
  isConfigured,
  nodeMessages,
  onNodeMessagesChange,
  onOpenSettings,
  onClose,
}: RoadmapNodeDialogProps) {
  const { t } = useI18n()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const detailsTabRef = useRef<HTMLButtonElement>(null)
  const chatTabRef = useRef<HTMLButtonElement>(null)
  const baseId = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const titleId = `roadmap-node-title-${baseId}`
  const detailsTabId = `roadmap-node-details-tab-${baseId}`
  const chatTabId = `roadmap-node-chat-tab-${baseId}`
  const detailsPanelId = `roadmap-node-details-panel-${baseId}`
  const chatPanelId = `roadmap-node-chat-panel-${baseId}`
  const [tab, setTab] = useState<NodeTab>('details')

  // Open in a layout effect so the dialog is no longer display:none before the
  // chat child's passive effects measure the composer (children run their
  // effects before parents, so a plain useEffect here would be too late).
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (node && !dialog.open) dialog.showModal()
    else if (!node && dialog.open) dialog.close()
  }, [node])

  // Reopening a card starts on Details on small screens; the conversation is
  // restored, the pane choice is not.
  useEffect(() => {
    setTab('details')
  }, [node?.id])

  const prerequisites = useMemo(() => {
    if (!node) return []
    const titles = new Map(roadmap.nodes.map((entry) => [entry.id, entry.title]))
    // Unknown ids can only come from a bug; show the raw id rather than nothing.
    return node.prerequisites.map((id) => ({ id, title: titles.get(id) ?? id }))
  }, [node, roadmap])

  const close = () => dialogRef.current?.close()

  // Roving tabindex: only the selected tab is in the Tab order, and the arrow
  // keys move selection + focus between the two tabs (WAI-ARIA tabs pattern).
  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, current: NodeTab) => {
    const order: NodeTab[] = ['details', 'chat']
    const index = order.indexOf(current)
    let next: NodeTab | undefined
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        next = order[(index + 1) % order.length]
        break
      case 'ArrowLeft':
      case 'ArrowUp':
        next = order[(index - 1 + order.length) % order.length]
        break
      case 'Home':
        next = order[0]
        break
      case 'End':
        next = order[order.length - 1]
        break
      default:
        return
    }
    event.preventDefault()
    setTab(next)
    const ref = next === 'details' ? detailsTabRef : chatTabRef
    ref.current?.focus()
  }

  // Close the node dialog before opening AI settings so two native modals never
  // stack. Closing also fires `onClose`, which clears the selected node.
  const openSettings = () => {
    const dialog = dialogRef.current
    if (dialog?.open) dialog.close()
    onOpenSettings()
  }

  return (
    <dialog
      ref={dialogRef}
      data-testid="node-dialog"
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        // A click on the dialog itself (not its content) is a backdrop click.
        if (event.target === event.currentTarget) close()
      }}
      className="max-h-[90dvh] w-[min(64rem,calc(100vw-2rem))] overflow-hidden rounded-lg bg-surface-raised p-0 text-fg shadow-xl backdrop:bg-black/40 dark:backdrop:bg-black/70"
    >
      {node && (
        <div className="flex max-h-[90dvh] flex-col">
          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border p-4">
            <div className="min-w-0">
              <h2 id={titleId} className="text-lg font-semibold">
                {node.title}
              </h2>
              <p className="mt-1 text-sm text-fg-muted">
                <span className="capitalize">{t(DIFFICULTY_MESSAGE_KEYS[node.difficulty])}</span> ·{' '}
                {node.duration}
              </p>
            </div>
            <button
              type="button"
              data-testid="node-close-button"
              onClick={close}
              aria-label={t('dialog.close')}
              className="shrink-0 rounded p-1 text-xl leading-none text-fg-muted hover:bg-gray-100 hover:text-gray-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:hover:bg-gray-800 dark:hover:text-gray-100 dark:focus-visible:outline-blue-400"
            >
              ×
            </button>
          </div>

          {/* Narrow layout only: Details/Chat tabs with proper tab semantics. */}
          <div
            role="tablist"
            aria-label={t('nodeChat.tabsLabel')}
            className="flex shrink-0 gap-1 border-b border-border px-4 md:hidden"
          >
            <button
              type="button"
              role="tab"
              data-testid="node-details-tab"
              ref={detailsTabRef}
              id={detailsTabId}
              aria-selected={tab === 'details'}
              aria-controls={detailsPanelId}
              tabIndex={tab === 'details' ? 0 : -1}
              onClick={() => setTab('details')}
              onKeyDown={(event) => handleTabKeyDown(event, 'details')}
              className={tabClass(tab === 'details')}
            >
              {t('nodeChat.tabDetails')}
            </button>
            <button
              type="button"
              role="tab"
              data-testid="node-chat-tab"
              ref={chatTabRef}
              id={chatTabId}
              aria-selected={tab === 'chat'}
              aria-controls={chatPanelId}
              tabIndex={tab === 'chat' ? 0 : -1}
              onClick={() => setTab('chat')}
              onKeyDown={(event) => handleTabKeyDown(event, 'chat')}
              className={tabClass(tab === 'chat')}
            >
              {t('nodeChat.tabChat')}
            </button>
          </div>

          <div className="grid min-h-0 flex-1 grid-rows-1 md:grid-cols-2">
            <section
              role="tabpanel"
              data-testid="node-details-panel"
              id={detailsPanelId}
              aria-labelledby={detailsTabId}
              className={`${
                tab === 'details' ? 'flex' : 'hidden'
              } min-h-0 min-w-0 flex-col overflow-y-auto md:flex`}
            >
              <div className="p-5">
                <p className="whitespace-pre-wrap text-sm text-fg-body">{node.summary}</p>

                <section className="mt-5">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-fg-muted">
                    {t('dialog.resources')}
                  </h3>
                  {node.resources.length === 0 ? (
                    <p className="mt-1 text-sm text-fg-muted">{t('dialog.none')}</p>
                  ) : (
                    <ul className="mt-1 space-y-1 text-sm">
                      {node.resources.map((resource, index) => (
                        <li key={`${resource.title}-${index}`}>
                          {resource.url ? (
                            <a
                              href={resource.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-700 underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:text-blue-400 dark:focus-visible:outline-blue-400"
                            >
                              {resource.title}
                              <span aria-hidden="true"> ↗</span>
                            </a>
                          ) : (
                            <span className="text-fg-body">{resource.title}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="mt-5">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-fg-muted">
                    {t('dialog.prerequisites')}
                  </h3>
                  {prerequisites.length === 0 ? (
                    <p data-testid="node-no-prerequisites" className="mt-1 text-sm text-fg-muted">{t('dialog.noPrerequisites')}</p>
                  ) : (
                    <ul data-testid="node-prerequisite-list" className="mt-1 list-inside list-disc space-y-1 text-sm text-fg-body">
                      {prerequisites.map((prerequisite) => (
                        <li
                          key={prerequisite.id}
                          data-testid="node-prerequisite-item"
                          data-node-id={prerequisite.id}
                        >
                          {prerequisite.title}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </section>

            <section
              role="tabpanel"
              data-testid="node-chat-tab-panel"
              id={chatPanelId}
              aria-labelledby={chatTabId}
              className={`${
                tab === 'chat' ? 'flex' : 'hidden'
              } min-h-0 min-w-0 flex-col overflow-hidden border-border md:flex md:border-l`}
            >
              <RoadmapNodeChat
                key={node.id}
                roadmap={roadmap}
                node={node}
                settings={settings}
                isConfigured={isConfigured}
                messages={nodeMessages}
                onMessagesChange={onNodeMessagesChange}
                onOpenSettings={openSettings}
                visible={tab === 'chat'}
              />
            </section>
          </div>
        </div>
      )}
    </dialog>
  )
}
