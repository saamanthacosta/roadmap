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
import type { MessageKey } from '@/i18n/dictionaries/en-US'
import { useI18n } from '@/i18n/i18n-context'
import { buildNodeChatSystemPrompt } from '@/utils/roadmap/node-chat-prompt'
import type { Roadmap, RoadmapNode } from '@/types/roadmap'
import { resolveProvider, type LlmSettings } from '@/services/settings/llm-settings'
import {
  deriveStreamPhase,
  isStreamProgressPhase,
  type StreamProgressPhase,
} from '@/utils/streaming/stream-phase'
import {
  useChatStream,
  type RoadmapChatMessage,
} from '@/hooks/streaming/use-chat-stream'
import StreamingStatus from '@/components/chat/StreamingStatus'
import TurnNotice from '@/components/chat/TurnNotice'
import {
  BaseButton,
  BaseIconButton,
  BaseMarkdown,
  BaseTextarea,
  BaseTypography,
} from '@/components/ui'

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
    <div className="flex h-full min-h-0 min-w-0 flex-col" data-testid="node-chat">
      <div className="min-w-0 shrink-0 px-4 pt-4">
        <BaseTypography as="h3" variant="titleSm" className="break-words">
          {t('nodeChat.title')}
        </BaseTypography>
        <BaseTypography as="p" variant="caption" className="mt-1 break-words">
          {t('nodeChat.intro')}
        </BaseTypography>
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
                <BaseButton
                  key={key}
                  type="button"
                  variant="unstyled"
                  size="none"
                  data-testid="node-chat-starter-button"
                  data-starter-key={key}
                  onClick={() => chooseStarter(prompt)}
                  className="touch-target w-full break-words rounded-md border border-border bg-surface-muted px-3 py-2 text-left text-sm !font-normal text-fg-body transition-colors hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  {prompt}
                </BaseButton>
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
                <BaseTypography as="span" variant="fine">
                  {isUser ? t('chat.you') : providerLabel}
                </BaseTypography>
                <div
                  className={
                    isUser
                      ? 'max-w-[85%] whitespace-pre-wrap break-words rounded-lg bg-accent/10 px-3 py-2 text-sm text-fg'
                      : 'w-full min-w-0 break-words rounded-lg bg-surface-muted px-3 py-2 text-sm text-fg-body'
                  }
                >
                  {streamStatus === 'error' ? (
                    <div className="space-y-2">
                      {message.content ? (
                        isUser ? (
                          <p className="whitespace-pre-wrap break-words">{message.content}</p>
                        ) : (
                          <BaseMarkdown content={message.content} />
                        )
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
                        isUser ? (
                          <p className="whitespace-pre-wrap break-words">{message.content}</p>
                        ) : (
                          <BaseMarkdown content={message.content} />
                        )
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

      <div className="min-w-0 shrink-0 border-t border-border p-3">
        <div className="flex min-w-0 items-end gap-2 rounded-xl border border-border bg-surface-raised p-2 transition-colors focus-within:border-accent focus-within:ring-2 focus-within:ring-accent">
          <BaseTextarea
            ref={composerRef}
            rows={1}
            data-testid="node-chat-input"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleComposerKeyDown}
            disabled={!isConfigured}
            aria-label={t('nodeChat.composerAria')}
            placeholder={t('nodeChat.placeholder')}
            variant="composer"
            className="max-h-[120px] overflow-y-auto"
          />
          {streaming ? (
            <BaseIconButton
              type="button"
              variant="secondary"
              shape="circle"
              size="lg"
              data-testid="node-chat-stop-button"
              onClick={stop}
              aria-label={t('nodeChat.stop')}
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor">
                <rect x="6" y="6" width="12" height="12" rx="2" />
              </svg>
            </BaseIconButton>
          ) : (
            <BaseIconButton
              type="button"
              variant="primary"
              shape="circle"
              size="lg"
              data-testid="node-chat-send-button"
              onClick={handleSend}
              disabled={!canSend}
              aria-label={t('nodeChat.send')}
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor">
                <path d="M3.478 2.404a.75.75 0 0 0-.926.941l2.432 7.905H13.5a.75.75 0 0 1 0 1.5H4.984l-2.432 7.905a.75.75 0 0 0 .926.94 60.519 60.519 0 0 0 18.445-8.986.75.75 0 0 0 0-1.218A60.517 60.517 0 0 0 3.478 2.404Z" />
              </svg>
            </BaseIconButton>
          )}
        </div>
        {!isConfigured && (
          <BaseTypography
            as="p"
            variant="plain"
            data-testid="node-chat-unconfigured"
            className="mt-2 text-sm text-status-warning"
          >
            {t('composer.unconfiguredPrefix', { provider: providerLabel })}{' '}
            <BaseButton
              type="button"
              variant="unstyled"
              size="none"
              data-testid="node-chat-settings-button"
              onClick={onOpenSettings}
              className="touch-target inline-flex items-center font-medium underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-status-warning"
            >
              {t('composer.unconfiguredSettings')}
            </BaseButton>{' '}
            {t('composer.unconfiguredSuffix')}
          </BaseTypography>
        )}
      </div>
    </div>
  )
}
