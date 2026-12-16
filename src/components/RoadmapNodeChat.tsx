/**
 * Chat scoped to one roadmap step.
 *
 * Renders the node conversation with the streaming engine in `node-chat` mode:
 * replies are prose, so the hook never parses a roadmap or classifies refusals.
 * The graph owns the per-node history and passes it in controlled, matching the
 * main transcript. On unmount (dialog closed, node switched or graph replaced)
 * the component calls `reset()` so an in-flight request is aborted; the hook's
 * captured `onMessagesChange` still settles the partial onto the owning node.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { MessageKey } from '../lib/i18n/dictionaries/en-US'
import { useI18n } from '../lib/i18n/i18n-context'
import { buildNodeChatSystemPrompt } from '../lib/roadmap/node-chat-prompt'
import type { Roadmap, RoadmapNode } from '../lib/roadmap/types'
import { resolveProvider, type LlmSettings } from '../lib/settings/llm-settings'
import {
  deriveStreamPhase,
  isStreamProgressPhase,
  type StreamProgressPhase,
} from '../lib/streaming/stream-phase'
import {
  useChatStream,
  type RoadmapChatMessage,
} from '../lib/streaming/use-chat-stream'
import StreamingStatus from './StreamingStatus'
import TurnNotice from './TurnNotice'

/** Distance from the bottom (px) that still counts as “following” the stream. */
const STICK_THRESHOLD = 120

/** Compact composer growth cap before the textarea scrolls internally. */
const COMPOSER_MAX_HEIGHT = 120

/** Suggested first questions shown on an empty node conversation. */
const STARTER_KEYS: MessageKey[] = [
  'nodeChat.starterExplain',
  'nodeChat.starterExample',
  'nodeChat.starterPrerequisite',
]

/** Node-specific progress copy; the main chat keeps its roadmap labels. */
const PROGRESS_KEYS: Record<StreamProgressPhase, MessageKey> = {
  thinking: 'nodeChat.thinking',
  drafting: 'nodeChat.answering',
  refining: 'nodeChat.answering',
  stopped: 'nodeChat.stopped',
}

export interface RoadmapNodeChatProps {
  roadmap: Roadmap
  node: RoadmapNode
  settings: LlmSettings
  /** Whether the current provider can send. */
  isConfigured: boolean
  /** This node's conversation, owned by the graph. */
  messages: RoadmapChatMessage[]
  onMessagesChange: (messages: RoadmapChatMessage[]) => void
  /** Opens AI settings; the dialog closes itself first. */
  onOpenSettings: () => void
  /**
   * Whether the narrow-layout Chat tab is selected. The pane is always shown at
   * `md` and up; this only forces a composer re-measure when the hidden mobile
   * tab becomes visible.
   */
  visible?: boolean
}

export default function RoadmapNodeChat({
  roadmap,
  node,
  settings,
  isConfigured,
  messages,
  onMessagesChange,
  onOpenSettings,
  visible = true,
}: RoadmapNodeChatProps) {
  const { t } = useI18n()
  const [draft, setDraft] = useState('')

  const systemPrompt = useMemo(
    () => buildNodeChatSystemPrompt({ roadmap, node }),
    [roadmap, node],
  )

  const { streaming, send, stop, reset } = useChatStream(settings, {
    mode: 'node-chat',
    systemPrompt,
    messages,
    onMessagesChange,
  })

  // No unmount cleanup lives in the hook: abort here so closing the dialog or
  // switching nodes cannot leave a request running for a node off screen.
  useEffect(() => reset, [reset])

  const scrollRef = useRef<HTMLDivElement | null>(null)
  const stickToBottomRef = useRef(true)
  const composerRef = useRef<HTMLTextAreaElement | null>(null)

  // Follow new tokens unless the user has scrolled up.
  useEffect(() => {
    if (!stickToBottomRef.current) return
    const element = scrollRef.current
    if (!element) return
    element.scrollTop = element.scrollHeight
  }, [messages])

  // Grow the composer to fit its content, then scroll internally. The chat can
  // mount while its ancestor <dialog> is still closed or inside the hidden
  // narrow-layout Chat tab; a hidden textarea reports scrollHeight 0, so skip
  // measuring (clearing any stale inline height) until it has a real layout
  // box. Re-run when the pane is shown or its width changes so it never keeps
  // a 0px height measured while display:none.
  const resizeComposer = useCallback(() => {
    const element = composerRef.current
    if (!element) return
    if (element.scrollHeight === 0) {
      element.style.height = ''
      return
    }
    element.style.height = 'auto'
    element.style.height = `${Math.min(element.scrollHeight, COMPOSER_MAX_HEIGHT)}px`
  }, [])

  useEffect(() => {
    resizeComposer()
  }, [draft, visible, resizeComposer])

  useEffect(() => {
    const element = composerRef.current
    if (!element || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => resizeComposer())
    observer.observe(element)
    return () => observer.disconnect()
  }, [resizeComposer])

  const canSend = isConfigured && !streaming && draft.trim().length > 0
  const providerLabel = resolveProvider(settings.providerId).label

  const handleScroll = () => {
    const element = scrollRef.current
    if (!element) return
    stickToBottomRef.current =
      element.scrollHeight - element.scrollTop - element.clientHeight <= STICK_THRESHOLD
  }

  const handleSend = () => {
    if (!canSend) return
    stickToBottomRef.current = true
    send(draft)
    setDraft('')
    composerRef.current?.focus()
  }

  const handleComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    // Shift+Enter keeps the textarea's newline behaviour.
    if (event.shiftKey) return
    event.preventDefault()
    if (canSend) handleSend()
  }

  const chooseStarter = (text: string) => {
    setDraft(text)
    composerRef.current?.focus()
  }

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="node-chat">
      <div className="shrink-0 px-4 pt-4">
        <h3 className="text-sm font-semibold text-fg">{t('nodeChat.title')}</h3>
        <p className="mt-1 text-xs text-fg-muted">{t('nodeChat.intro')}</p>
      </div>

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        data-testid="node-chat-transcript"
        className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4"
      >
        {messages.length === 0 ? (
          <div className="flex flex-col gap-2" data-testid="node-chat-empty">
            {STARTER_KEYS.map((key) => {
              const prompt = t(key)
              return (
                <button
                  key={key}
                  type="button"
                  data-testid="node-chat-starter-button"
                  data-starter-key={key}
                  onClick={() => chooseStarter(prompt)}
                  className="rounded-md border border-border bg-surface-muted px-3 py-2 text-left text-sm text-fg-body transition-colors hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  {prompt}
                </button>
              )
            })}
          </div>
        ) : (
          messages.map((message, index) => {
            const streamStatus = message.streamStatus ?? 'done'
            const phase = deriveStreamPhase({ status: streamStatus, text: message.content })
            const isUser = message.role === 'user'

            return (
              <div
                key={index}
                data-testid="node-chat-message"
                data-role={message.role}
                className={isUser ? 'flex flex-col items-end gap-1' : 'flex flex-col items-start gap-1'}
              >
                <span className="text-[11px] font-semibold uppercase tracking-wide text-fg-muted">
                  {isUser ? t('chat.you') : providerLabel}
                </span>
                <div
                  className={
                    isUser
                      ? 'max-w-[85%] whitespace-pre-wrap break-words rounded-lg bg-accent/10 px-3 py-2 text-sm text-fg'
                      : 'w-full rounded-lg bg-surface-muted px-3 py-2 text-sm text-fg-body'
                  }
                >
                  {streamStatus === 'error' ? (
                    <div className="space-y-2">
                      {message.content ? (
                        <p className="whitespace-pre-wrap break-words">{message.content}</p>
                      ) : null}
                      <TurnNotice
                        variant="error"
                        code={message.errorCode}
                        status={message.errorStatus}
                        detail={message.errorDetail}
                        message={message.errorMessage}
                        onOpenSettings={onOpenSettings}
                      />
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {message.content ? (
                        <p className="whitespace-pre-wrap break-words">{message.content}</p>
                      ) : null}
                      {isStreamProgressPhase(phase) ? (
                        <StreamingStatus phase={phase} label={t(PROGRESS_KEYS[phase])} />
                      ) : null}
                    </div>
                  )}
                </div>
              </div>
            )
          })
        )}
      </div>

      <div className="shrink-0 border-t border-border p-3">
        <div className="flex items-end gap-2 rounded-xl border border-border bg-surface-raised p-2 transition-colors focus-within:border-accent focus-within:ring-2 focus-within:ring-accent">
          <textarea
            ref={composerRef}
            rows={1}
            data-testid="node-chat-input"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleComposerKeyDown}
            disabled={!isConfigured}
            aria-label={t('nodeChat.composerAria')}
            placeholder={t('nodeChat.placeholder')}
            className="max-h-[120px] w-full min-w-0 resize-none overflow-y-auto break-words bg-transparent px-2 py-2 text-sm leading-5 text-fg placeholder:text-fg-muted focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
          />
          {streaming ? (
            <button
              type="button"
              data-testid="node-chat-stop-button"
              onClick={stop}
              aria-label={t('nodeChat.stop')}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-surface-muted text-fg transition-colors hover:bg-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-raised"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
                <rect x="6" y="6" width="12" height="12" rx="2" />
              </svg>
            </button>
          ) : (
            <button
              type="button"
              data-testid="node-chat-send-button"
              onClick={handleSend}
              disabled={!canSend}
              aria-label={t('nodeChat.send')}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-surface-raised transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-raised disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-fg-muted"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
                <path d="M3.478 2.404a.75.75 0 0 0-.926.941l2.432 7.905H13.5a.75.75 0 0 1 0 1.5H4.984l-2.432 7.905a.75.75 0 0 0 .926.94 60.519 60.519 0 0 0 18.445-8.986.75.75 0 0 0 0-1.218A60.517 60.517 0 0 0 3.478 2.404Z" />
              </svg>
            </button>
          )}
        </div>
        {!isConfigured && (
          <p data-testid="node-chat-unconfigured" className="mt-2 text-sm text-status-warning">
            {t('composer.unconfiguredPrefix', { provider: providerLabel })}{' '}
            <button
              type="button"
              data-testid="node-chat-settings-button"
              onClick={onOpenSettings}
              className="font-medium underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-status-warning"
            >
              {t('composer.unconfiguredSettings')}
            </button>{' '}
            {t('composer.unconfiguredSuffix')}
          </p>
        )}
      </div>
    </div>
  )
}
