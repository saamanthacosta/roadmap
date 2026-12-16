/**
 * Details + per-step chat dialog for one roadmap node.
 *
 * Composes `BaseDialog`: centered modal on desktop, bottom sheet below `md`.
 * Native `showModal()` gives an inert backdrop, Escape-to-close and focus
 * restoration to the card that opened it for free. The graph owns a single
 * instance and drives it with the selected node, so opening another card
 * reuses the same element.
 *
 * On >= 768px the step details and its scoped chat sit side by side, each in its
 * own scroll container. Below that the same panels become Details/Chat tabs so
 * the dialog stays usable at phone widths without leaving the viewport.
 */
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { useI18n } from '@/i18n/i18n-context'
import { DIFFICULTY_MESSAGE_KEYS } from '@/i18n/translate'
import type { Roadmap, RoadmapNode } from '@/types/roadmap'
import type { LlmSettings } from '@/services/settings/llm-settings'
import type { RoadmapChatMessage } from '@/hooks/streaming/use-chat-stream'
import RoadmapNodeChat from './RoadmapNodeChat'
import { BaseButton, BaseDialog, BaseTypography } from '@/components/ui'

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
  return `touch-target -mb-px inline-flex items-center justify-center border-b-2 px-3 py-2 text-center text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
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
  const detailsTabId = `roadmap-node-details-tab-${baseId}`
  const chatTabId = `roadmap-node-chat-tab-${baseId}`
  const detailsPanelId = `roadmap-node-details-panel-${baseId}`
  const chatPanelId = `roadmap-node-chat-panel-${baseId}`
  const [tab, setTab] = useState<NodeTab>('details')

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
    <BaseDialog
      ref={dialogRef}
      open={node !== undefined}
      onClose={onClose}
      side="bottom"
      size="lg"
      data-testid="node-dialog"
      title={node?.title}
      description={
        node ? (
          <>
            <span className="capitalize">{t(DIFFICULTY_MESSAGE_KEYS[node.difficulty])}</span>{' '}
            · {node.duration}
          </>
        ) : undefined
      }
      showCloseButton
      closeLabel={t('dialog.close')}
      closeButtonTestId="node-close-button"
      bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      {node && (
        <>
          {/* Narrow layout only: Details/Chat tabs with proper tab semantics. */}
          <div
            role="tablist"
            aria-label={t('nodeChat.tabsLabel')}
            className="flex shrink-0 gap-1 border-b border-border px-4 md:hidden"
          >
            <BaseButton
              type="button"
              variant="unstyled"
              size="none"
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
            </BaseButton>
            <BaseButton
              type="button"
              variant="unstyled"
              size="none"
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
            </BaseButton>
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
                <BaseTypography
                  as="p"
                  variant="body"
                  className="whitespace-pre-wrap break-words"
                >
                  {node.summary}
                </BaseTypography>

                <section className="mt-5">
                  <BaseTypography as="h3" variant="overline">
                    {t('dialog.resources')}
                  </BaseTypography>
                  {node.resources.length === 0 ? (
                    <BaseTypography as="p" variant="muted" className="mt-1">
                      {t('dialog.none')}
                    </BaseTypography>
                  ) : (
                    <ul className="mt-1 space-y-1 text-sm">
                      {node.resources.map((resource, index) => (
                        <li key={`${resource.title}-${index}`} className="min-w-0 break-words">
                          {resource.url ? (
                            <a
                              href={resource.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-accent-strong underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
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
                  <BaseTypography as="h3" variant="overline">
                    {t('dialog.prerequisites')}
                  </BaseTypography>
                  {prerequisites.length === 0 ? (
                    <BaseTypography
                      as="p"
                      variant="muted"
                      data-testid="node-no-prerequisites"
                      className="mt-1"
                    >
                      {t('dialog.noPrerequisites')}
                    </BaseTypography>
                  ) : (
                    <ul
                      data-testid="node-prerequisite-list"
                      className="mt-1 list-inside list-disc space-y-1 text-sm text-fg-body"
                    >
                      {prerequisites.map((prerequisite) => (
                        <li
                          key={prerequisite.id}
                          data-testid="node-prerequisite-item"
                          data-node-id={prerequisite.id}
                          className="break-words"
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
        </>
      )}
    </BaseDialog>
  )
}
