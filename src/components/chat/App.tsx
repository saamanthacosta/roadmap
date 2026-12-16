import React, { useEffect, useMemo, useRef, useState } from 'react'
import AppHeader from './AppHeader'
import ChatSidebar from './ChatSidebar'
import RoadmapGraph from '@/components/roadmap/RoadmapGraph'
import SettingsModal from '@/components/settings/SettingsModal'
import StepSizeControl from './StepSizeControl'
import StreamingStatus from './StreamingStatus'
import StudyToolsPanel from '@/components/study/StudyToolsPanel'
import TurnNotice from './TurnNotice'
import {
  BaseButton,
  BaseIconButton,
  BaseMarkdown,
  BaseTextarea,
  BaseTypography,
} from '@/components/ui'
import { useChatSessions } from '@/hooks/chat/use-chat-sessions'
import { buildRoadmapSystemPrompt } from '@/utils/roadmap/prompt'
import { useI18n } from '@/i18n/i18n-context'
import type { MessageKey } from '@/i18n/dictionaries/en-US'
import { resolveProvider } from '@/services/settings/llm-settings'
import { useLlmSettings } from '@/hooks/settings/use-llm-settings'
import { useChatStream, type RoadmapChatMessage } from '@/hooks/streaming/use-chat-stream'
import { deriveStreamPhase, isStreamProgressPhase } from '@/utils/streaming/stream-phase'

/** Example topics offered before the first message; choosing one fills the composer. */
const EXAMPLE_KEYS: MessageKey[] = [
  'examples.rust',
  'examples.aws',
  'examples.kubernetes',
  'examples.ielts',
]

/** Distance from the bottom (px) that still counts as “following” the stream. */
const STICK_THRESHOLD = 120

/** Composer growth cap (~6 rows) before the textarea scrolls internally. */
const COMPOSER_MAX_HEIGHT = 160

/**
 * Text of the nearest user turn before `index`, or `undefined` when the
 * assistant turn has no user prompt (defensive render).
 *
 * Roadmaps are named from the prompt that produced them; the lookup stays
 * local to the message list so provider requests and `ChatMessage` are
 * untouched.
 */
function nearestPriorUserContent(
  messages: RoadmapChatMessage[],
  index: number,
): string | undefined {
  for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
    const candidate = messages[cursor]
    if (candidate.role === 'user') return candidate.content
  }
  return undefined
}

/**
 * Raw provider reply, kept out of the live card and revealed on demand.
 *
 * Streaming text is never rendered directly (it is JSON), so a settled turn
 * that is not a roadmap still lets the user inspect the exact reply.
 */
function RawReply({ content, reason }: { content: string; reason?: string }) {
  const { t } = useI18n()
  return (
    <details data-testid="chat-raw-reply" className="text-xs text-fg-muted">
      <summary className="cursor-pointer select-none font-medium">
        {t('chat.viewRawReply')}
      </summary>
      {reason && <p className="mt-2">{reason}</p>}
      <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded bg-gray-50 p-3 text-fg-body dark:bg-gray-950 dark:ring-1 dark:ring-gray-800">
        {content}
      </pre>
    </details>
  )
}

export default function App() {
  const { t } = useI18n()
  const [message, setMessage] = useState('')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [studyToolsOpen, setStudyToolsOpen] = useState(false)

  // The session store owns every transcript and the per-session step size, so
  // switching topics never mutates the conversation on screen.
  const chats = useChatSessions()
  const activeSession = chats.activeSession
  const stepSize = activeSession.stepSize

  // Study tools read the newest settled roadmap in the active session. Walking
  // backwards keeps earlier graphs usable while a newer turn is still streaming.
  const latestRoadmap = useMemo(() => {
    for (let index = activeSession.messages.length - 1; index >= 0; index -= 1) {
      const turn = activeSession.messages[index]
      if (turn.role === 'assistant' && turn.roadmap) return turn.roadmap
    }
    return undefined
  }, [activeSession.messages])

  const {
    settings,
    save,
    clearKey,
    isConfigured,
    storageAvailable,
    lastSavePersisted,
    externalUpdate,
    dismissExternalUpdate,
  } = useLlmSettings()
  // Built per render so a size change applies to the next send; earlier turns
  // keep the roadmap they already produced.
  const systemPrompt = buildRoadmapSystemPrompt({ size: stepSize })
  const { messages, streaming, send, stop, reset } = useChatStream(
    settings,
    {
      systemPrompt,
      messages: activeSession.messages,
      // Captured per send: a stream that settles after a switch still writes to
      // the session that started it.
      onMessagesChange: (next) => chats.updateMessages(activeSession.id, next),
    },
  )

  // Auto-scroll follows new streamed content unless the user has scrolled up.
  const transcriptRef = useRef<HTMLElement | null>(null)
  const stickToBottomRef = useRef(true)

  // Switching sessions aborts the outgoing stream (its partial reply settles
  // onto the source session) and starts the destination with a clean composer.
  const previousActiveId = useRef(activeSession.id)
  useEffect(() => {
    if (previousActiveId.current === activeSession.id) return
    previousActiveId.current = activeSession.id
    reset()
    setMessage('')
    stickToBottomRef.current = true
  }, [activeSession.id, reset])

  // Composer grows with its content up to COMPOSER_MAX_HEIGHT, then scrolls.
  const composerRef = useRef<HTMLTextAreaElement | null>(null)
  useEffect(() => {
    const el = composerRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, COMPOSER_MAX_HEIGHT)}px`
  }, [message])

  const handleScroll = () => {
    const el = transcriptRef.current
    if (!el) return
    stickToBottomRef.current =
      el.scrollHeight - el.scrollTop - el.clientHeight <= STICK_THRESHOLD
  }

  useEffect(() => {
    if (!stickToBottomRef.current) return
    const el = transcriptRef.current
    if (!el) return
    el.scrollTop = el.scrollHeight
  }, [messages])

  const handleSend = () => {
    if (!message.trim()) return
    // Sending is an explicit intent to follow the reply, so resume auto-scroll.
    stickToBottomRef.current = true
    send(message)
    setMessage('')
    // Keep the caret in the composer for the next turn.
    composerRef.current?.focus()
  }

  const handleComposerKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
    // Shift+Enter falls through to the textarea's own newline behaviour.
    if (e.shiftKey) return
    e.preventDefault()
    if (canSend) handleSend()
  }

  const providerLabel = resolveProvider(settings.providerId).label
  const canSend = isConfigured && !streaming && message.trim().length > 0

  return (
    <div className="flex h-full min-h-0 overflow-hidden bg-surface text-fg">
      <ChatSidebar
        sessions={chats.sessions}
        activeId={chats.activeId}
        storageAvailable={chats.storageAvailable}
        onCreate={chats.create}
        onSelect={chats.select}
        onRename={chats.rename}
        onDelete={chats.remove}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader
          onOpenSettings={() => setSettingsOpen(true)}
          onToggleSidebar={() => setSidebarOpen((open) => !open)}
          onToggleStudyTools={() => setStudyToolsOpen((open) => !open)}
        />

        <main
          ref={transcriptRef}
          onScroll={handleScroll}
          data-testid="chat-transcript"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
        >
          <div className="mx-auto w-full max-w-5xl pb-4 pl-[max(1rem,var(--safe-area-left))] pr-[max(1rem,var(--safe-area-right))] sm:pl-[max(1.5rem,var(--safe-area-left))] sm:pr-[max(1.5rem,var(--safe-area-right))]">
          {messages.length === 0 ? (
            <div
              data-testid="chat-empty"
              className="flex flex-col items-center gap-4 py-16 text-center"
            >
              <div>
                <BaseTypography as="p" variant="plain" className="text-lg font-medium text-fg">
                  {t('empty.heading')}
                </BaseTypography>
                <BaseTypography as="p" variant="muted" className="mt-1">
                  {t('empty.hint')}
                </BaseTypography>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                {EXAMPLE_KEYS.map((key) => {
                  const prompt = t(key)
                  return (
                    <BaseButton
                      key={key}
                      type="button"
                      variant="secondary"
                      size="none"
                      data-testid="chat-example-button"
                      data-example-key={key}
                      onClick={() => setMessage(prompt)}
                      className="touch-target !rounded-full px-4 py-2 text-sm hover:border-accent hover:text-accent-strong"
                    >
                      {prompt}
                    </BaseButton>
                  )
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {messages.map((msg, i) => {
                // Name this turn's export after the user prompt that produced
                // it; each graph keeps its own prompt across follow-ups.
                const sourcePrompt =
                  msg.role === 'assistant'
                    ? nearestPriorUserContent(messages, i)
                    : undefined
                // Every assistant turn renders from its own stored state. The
                // controlled hook keeps this array current token-by-token while
                // a run is in flight, and after a switch or reload the hook is
                // idle — reading the live status/text here would turn a stored
                // graph (or a stopped partial) back into “Thinking…”.
                const phase = deriveStreamPhase({
                  status: msg.role === 'assistant' ? (msg.streamStatus ?? 'done') : 'idle',
                  text: msg.content,
                  roadmap: msg.roadmap,
                  roadmapError: msg.roadmapError,
                  offTopic: msg.offTopic,
                })

                return (
                  <div
                    key={i}
                    data-testid="chat-message"
                    data-role={msg.role}
                    className={
                      msg.role === 'user'
                        ? 'min-w-0 rounded-lg bg-blue-600 p-4 text-white shadow'
                        : 'min-w-0 rounded-lg bg-white p-4 shadow dark:bg-gray-900 dark:ring-1 dark:ring-gray-800'
                    }
                  >
                    <p
                      className={`mb-1 break-words text-xs font-semibold uppercase tracking-wide ${
                        msg.role === 'user' ? 'text-white' : 'text-fg-muted'
                      }`}
                    >
                      {msg.role === 'user' ? t('chat.you') : providerLabel}
                    </p>
                    {msg.role === 'user' ? (
                      <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                    ) : msg.roadmap && phase === 'ready' ? (
                      <div className="space-y-3">
                        <RoadmapGraph
                          roadmap={msg.roadmap}
                          sourcePrompt={sourcePrompt}
                          settings={settings}
                          isConfigured={isConfigured}
                          onOpenSettings={() => setSettingsOpen(true)}
                        />
                        <RawReply content={msg.content} />
                      </div>
                    ) : phase === 'off-topic' ? (
                      // An intentional refusal is not a parse failure: show the
                      // notice and keep the raw reply inspectable.
                      <div className="space-y-2">
                        <TurnNotice variant="off-topic" sentence={msg.offTopic} />
                        <RawReply content={msg.content} />
                      </div>
                    ) : phase === 'invalid' ? (
                      // A settled reply that is not a graph keeps its readable
                      // text fallback; the warning and parser reason stay with
                      // the turn that produced them.
                      <div className="space-y-2">
                        <TurnNotice variant="warning" />
                        <BaseMarkdown content={msg.content} />
                        <RawReply content={msg.content} reason={msg.roadmapError} />
                      </div>
                    ) : phase === 'error' ? (
                      <div className="space-y-2">
                        <TurnNotice
                          variant="error"
                          code={msg.errorCode}
                          status={msg.errorStatus}
                          detail={msg.errorDetail}
                          message={msg.errorMessage}
                          onOpenSettings={() => setSettingsOpen(true)}
                        />
                        {msg.content ? <RawReply content={msg.content} /> : null}
                      </div>
                    ) : isStreamProgressPhase(phase) ? (
                      <div className="space-y-2">
                        <StreamingStatus phase={phase} />
                        {/* Partial JSON is only inspectable, never rendered live. */}
                        {phase === 'stopped' && msg.content ? (
                          <RawReply content={msg.content} />
                        ) : null}
                      </div>
                    ) : (
                      // Ready always carries a roadmap; keep a text fallback for
                      // any unexpected combination instead of a blank bubble.
                      <BaseMarkdown content={msg.content} />
                    )}
                  </div>
                )
              })}
            </div>
          )}
          </div>
        </main>

        <footer className="shrink-0 border-t border-border bg-surface/95 backdrop-blur">
          <div className="mx-auto w-full max-w-5xl pb-[calc(0.75rem_+_var(--safe-area-bottom))] pl-[max(1rem,var(--safe-area-left))] pr-[max(1rem,var(--safe-area-right))] pt-3 sm:pl-[max(1.5rem,var(--safe-area-left))] sm:pr-[max(1.5rem,var(--safe-area-right))]">
          <div className="mb-2">
            <StepSizeControl
              value={stepSize}
              onChange={(size) => chats.updateStepSize(activeSession.id, size)}
            />
          </div>
          <div className="flex items-end gap-2 rounded-2xl border border-border bg-surface-raised p-2 shadow-sm transition-colors focus-within:border-accent focus-within:ring-2 focus-within:ring-accent">
            <BaseTextarea
              ref={composerRef}
              rows={1}
              value={message}
              data-testid="composer-input"
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={handleComposerKeyDown}
              aria-label={t('composer.ariaLabel')}
              placeholder={t('composer.placeholder')}
              variant="composer"
              className="max-h-40"
            />
            {streaming ? (
              <BaseIconButton
                type="button"
                variant="secondary"
                shape="circle"
                size="lg"
                data-testid="composer-stop-button"
                onClick={stop}
                aria-label={t('composer.stop')}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="h-5 w-5"
                  fill="currentColor"
                >
                  <rect x="6" y="6" width="12" height="12" rx="2" />
                </svg>
              </BaseIconButton>
            ) : (
              <BaseIconButton
                type="button"
                variant="primary"
                shape="circle"
                size="lg"
                data-testid="composer-send-button"
                onClick={handleSend}
                disabled={!canSend}
                aria-label={t('composer.send')}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="h-5 w-5"
                  fill="currentColor"
                >
                  <path d="M3.478 2.404a.75.75 0 0 0-.926.941l2.432 7.905H13.5a.75.75 0 0 1 0 1.5H4.984l-2.432 7.905a.75.75 0 0 0 .926.94 60.519 60.519 0 0 0 18.445-8.986.75.75 0 0 0 0-1.218A60.517 60.517 0 0 0 3.478 2.404Z" />
                </svg>
              </BaseIconButton>
            )}
          </div>
          {!isConfigured && (
            <BaseTypography
              as="p"
              variant="plain"
              data-testid="composer-unconfigured"
              className="mt-2 text-sm text-status-warning"
            >
              {t('composer.unconfiguredPrefix', { provider: providerLabel })}{' '}
              <BaseButton
                type="button"
                variant="unstyled"
                size="none"
                data-testid="composer-settings-button"
                onClick={() => setSettingsOpen(true)}
                className="touch-target inline-flex items-center font-medium underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-status-warning"
              >
                {t('composer.unconfiguredSettings')}
              </BaseButton>{' '}
              {t('composer.unconfiguredSuffix')}
            </BaseTypography>
          )}
          </div>
        </footer>
      </div>

      <StudyToolsPanel
        session={activeSession}
        settings={settings}
        isConfigured={isConfigured}
        roadmap={latestRoadmap}
        onUpdateStudyKit={(patch) => chats.updateStudyKit(activeSession.id, patch)}
        onOpenSettings={() => setSettingsOpen(true)}
        storageAvailable={chats.storageAvailable}
        open={studyToolsOpen}
        onClose={() => setStudyToolsOpen(false)}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => {
          setSettingsOpen(false)
          dismissExternalUpdate()
        }}
        settings={settings}
        onSave={save}
        onClearKey={clearKey}
        storageAvailable={storageAvailable}
        lastSavePersisted={lastSavePersisted}
        externalUpdate={externalUpdate}
        onDismissExternalUpdate={dismissExternalUpdate}
      />
    </div>
  )
}
