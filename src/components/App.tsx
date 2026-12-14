import React, { useEffect, useMemo, useRef, useState } from 'react'
import AppHeader from './AppHeader'
import ChatSidebar from './ChatSidebar'
import RoadmapGraph from './RoadmapGraph'
import SettingsModal from './SettingsModal'
import StepSizeControl from './StepSizeControl'
import StreamingStatus from './StreamingStatus'
import StudyToolsPanel from './StudyToolsPanel'
import TurnNotice from './TurnNotice'
import { useChatSessions } from '../lib/chat/use-chat-sessions'
import { buildRoadmapSystemPrompt } from '../lib/roadmap/prompt'
import { useI18n } from '../lib/i18n/i18n-context'
import type { MessageKey } from '../lib/i18n/dictionaries/en-US'
import { resolveProvider } from '../lib/settings/llm-settings'
import { useLlmSettings } from '../lib/settings/use-llm-settings'
import { useChatStream, type RoadmapChatMessage } from '../lib/streaming/use-chat-stream'
import { deriveStreamPhase, isStreamProgressPhase } from '../lib/streaming/stream-phase'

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
          <div className="mx-auto w-full max-w-5xl px-4 pb-4 sm:px-6">
          {messages.length === 0 ? (
            <div
              data-testid="chat-empty"
              className="flex flex-col items-center gap-4 py-16 text-center"
            >
              <div>
                <p className="text-lg font-medium text-fg">{t('empty.heading')}</p>
                <p className="mt-1 text-sm text-fg-muted">{t('empty.hint')}</p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                {EXAMPLE_KEYS.map((key) => {
                  const prompt = t(key)
                  return (
                    <button
                      key={key}
                      type="button"
                      data-testid="chat-example-button"
                      data-example-key={key}
                      onClick={() => setMessage(prompt)}
                      className="rounded-full border border-gray-300 bg-white px-4 py-2 text-sm text-gray-700 transition hover:border-blue-400 hover:text-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:border-blue-500 dark:hover:text-blue-300 dark:focus-visible:outline-blue-400"
                    >
                      {prompt}
                    </button>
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
                        ? 'rounded-lg bg-blue-600 p-4 text-white shadow'
                        : 'rounded-lg bg-white p-4 shadow dark:bg-gray-900 dark:ring-1 dark:ring-gray-800'
                    }
                  >
                    <p
                      className={`mb-1 text-xs font-semibold uppercase tracking-wide ${
                        msg.role === 'user' ? 'text-white' : 'text-fg-muted'
                      }`}
                    >
                      {msg.role === 'user' ? t('chat.you') : providerLabel}
                    </p>
                    {msg.role === 'user' ? (
                      <p className="whitespace-pre-wrap">{msg.content}</p>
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
                        <p className="whitespace-pre-wrap">{msg.content}</p>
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
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    )}
                  </div>
                )
              })}
            </div>
          )}
          </div>
        </main>

        <footer className="shrink-0 border-t border-border bg-surface/95 backdrop-blur">
          <div className="mx-auto w-full max-w-5xl px-4 py-3 sm:px-6">
          <div className="mb-2">
            <StepSizeControl
              value={stepSize}
              onChange={(size) => chats.updateStepSize(activeSession.id, size)}
            />
          </div>
          <div className="flex items-end gap-2 rounded-2xl border border-border bg-surface-raised p-2 shadow-sm transition-colors focus-within:border-accent focus-within:ring-2 focus-within:ring-accent">
            <textarea
              ref={composerRef}
              rows={1}
              value={message}
              data-testid="composer-input"
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={handleComposerKeyDown}
              aria-label={t('composer.ariaLabel')}
              placeholder={t('composer.placeholder')}
              className="max-h-40 w-full min-w-0 resize-none break-words bg-transparent px-2 py-2.5 text-sm leading-5 text-fg placeholder:text-fg-muted focus:outline-none"
            />
            {streaming ? (
              <button
                type="button"
                data-testid="composer-stop-button"
                onClick={stop}
                aria-label={t('composer.stop')}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-surface-muted text-fg transition-colors hover:bg-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-raised"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="h-5 w-5"
                  fill="currentColor"
                >
                  <rect x="6" y="6" width="12" height="12" rx="2" />
                </svg>
              </button>
            ) : (
              <button
                type="button"
                data-testid="composer-send-button"
                onClick={handleSend}
                disabled={!canSend}
                aria-label={t('composer.send')}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-surface-raised transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-raised disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-fg-muted"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="h-5 w-5"
                  fill="currentColor"
                >
                  <path d="M3.478 2.404a.75.75 0 0 0-.926.941l2.432 7.905H13.5a.75.75 0 0 1 0 1.5H4.984l-2.432 7.905a.75.75 0 0 0 .926.94 60.519 60.519 0 0 0 18.445-8.986.75.75 0 0 0 0-1.218A60.517 60.517 0 0 0 3.478 2.404Z" />
                </svg>
              </button>
            )}
          </div>
          {!isConfigured && (
            <p data-testid="composer-unconfigured" className="mt-2 text-sm text-status-warning">
              {t('composer.unconfiguredPrefix', { provider: providerLabel })}{' '}
              <button
                type="button"
                data-testid="composer-settings-button"
                onClick={() => setSettingsOpen(true)}
                className="font-medium underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-status-warning"
              >
                {t('composer.unconfiguredSettings')}
              </button>{' '}
              {t('composer.unconfiguredSuffix')}
            </p>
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
