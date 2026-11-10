import React, { useEffect, useRef, useState } from 'react'
import AppHeader from './AppHeader'
import RoadmapGraph from './RoadmapGraph'
import SettingsModal from './SettingsModal'
import { ROADMAP_SYSTEM_PROMPT } from '../lib/roadmap/prompt'
import { resolveProvider } from '../lib/settings/llm-settings'
import { useLlmSettings } from '../lib/settings/use-llm-settings'
import { useChatStream } from '../lib/streaming/use-chat-stream'

/** Example topics offered before the first message; choosing one fills the composer. */
const EXAMPLE_PROMPTS = ['Learn Rust', 'Pass AWS SAA', 'Understand Kubernetes', 'Study for IELTS']

/** Distance from the bottom (px) that still counts as “following” the stream. */
const STICK_THRESHOLD = 120

export default function App() {
  const [message, setMessage] = useState('')
  const [settingsOpen, setSettingsOpen] = useState(false)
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
  const { messages, streaming, text, status, error, send, stop } = useChatStream(settings, {
    systemPrompt: ROADMAP_SYSTEM_PROMPT,
  })

  // Auto-scroll follows new streamed content unless the user has scrolled up.
  const transcriptRef = useRef<HTMLElement | null>(null)
  const stickToBottomRef = useRef(true)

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
  }

  const handleComposerKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
    e.preventDefault()
    if (canSend) handleSend()
  }

  // The composer notices describe the latest reply only, so they come from the
  // trailing assistant turn. Earlier turns keep their own roadmaps untouched.
  const lastMessage = messages[messages.length - 1]
  const lastReply = lastMessage?.role === 'assistant' ? lastMessage : undefined
  const roadmap = lastReply?.roadmap
  const roadmapError = lastReply?.roadmapError

  const providerLabel = resolveProvider(settings.providerId).label
  const canSend = isConfigured && !streaming && message.trim().length > 0
  // Loading = the request is in flight but the first token has not arrived yet.
  const loading = streaming && text === ''

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-gray-100">
      <AppHeader onOpenSettings={() => setSettingsOpen(true)} />

      <main
        ref={transcriptRef}
        onScroll={handleScroll}
        data-testid="transcript"
        className="min-h-0 flex-1 overflow-y-auto"
      >
        <div className="mx-auto w-full max-w-5xl px-4 pb-4 sm:px-6">
          {messages.length === 0 ? (
            <div
              data-testid="empty-state"
              className="flex flex-col items-center gap-4 py-16 text-center"
            >
              <div>
                <p className="text-lg font-medium text-gray-900">
                  Describe what you want to learn.
                </p>
                <p className="mt-1 text-sm text-gray-500">
                  Pick an example to start, then send it when you are ready.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                {EXAMPLE_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    data-testid="example-prompt"
                    onClick={() => setMessage(prompt)}
                    className="rounded-full border border-gray-300 bg-white px-4 py-2 text-sm text-gray-700 transition hover:border-blue-400 hover:text-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {messages.map((msg, i) => (
                <div
                  key={i}
                  data-testid="chat-message"
                  data-role={msg.role}
                  className={
                    msg.role === 'user'
                      ? 'rounded-lg bg-blue-600 p-4 text-white shadow'
                      : 'rounded-lg bg-white p-4 shadow'
                  }
                >
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide opacity-70">
                    {msg.role === 'user' ? 'You' : providerLabel}
                  </p>
                  {msg.role === 'assistant' && msg.roadmap ? (
                    <div className="space-y-3">
                      <RoadmapGraph roadmap={msg.roadmap} />
                      <details className="text-xs text-gray-500">
                        <summary className="cursor-pointer select-none font-medium">
                          View raw reply
                        </summary>
                        <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded bg-gray-50 p-3 text-gray-700">
                          {msg.content}
                        </pre>
                      </details>
                    </div>
                  ) : msg.content ? (
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  ) : (
                    <p className="text-gray-400">Thinking…</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </main>

      <footer className="shrink-0 border-t border-gray-200 bg-gray-100/95 backdrop-blur">
        <div className="mx-auto w-full max-w-5xl px-4 py-3 sm:px-6">
          <div className="flex gap-2">
            <input
              type="text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={handleComposerKeyDown}
              aria-label="Ask about your study topic"
              className="h-10 min-w-0 flex-1 rounded-lg border border-gray-300 px-4 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              placeholder="Ask about your study topic..."
            />
            <button
              type="button"
              data-testid="send-button"
              onClick={handleSend}
              disabled={!canSend}
              className="h-10 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Send
            </button>
            {streaming && (
              <button
                type="button"
                data-testid="stop-button"
                onClick={stop}
                className="h-10 rounded-lg border border-gray-300 bg-white px-4 text-sm font-medium text-gray-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              >
                Stop
              </button>
            )}
          </div>
          {!isConfigured && (
            <p className="mt-2 text-sm text-amber-700">
              Add your {providerLabel} API key or proxy token in{' '}
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="font-medium underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700"
              >
                settings
              </button>{' '}
              to enable Send.
            </p>
          )}
          {loading && (
            <p data-testid="composer-status" className="mt-2 text-sm text-gray-500">
              Waiting for {providerLabel}…
            </p>
          )}
          {streaming && !loading && (
            <p data-testid="composer-status" className="mt-2 text-sm text-gray-500">
              Streaming…
            </p>
          )}
          {status === 'stopped' && (
            <p data-testid="composer-status" className="mt-2 text-sm text-gray-500">
              Stopped — partial reply kept.
            </p>
          )}
          {roadmap && (
            <p data-testid="roadmap-status" className="mt-2 text-sm text-emerald-700">
              Roadmap parsed: {roadmap.nodes.length}{' '}
              {roadmap.nodes.length === 1 ? 'step' : 'steps'}
            </p>
          )}
          {roadmapError && (
            <p
              data-testid="roadmap-status"
              title={roadmapError}
              className="mt-2 text-sm text-amber-700"
            >
              Reply isn&apos;t a valid roadmap — showing as text.
            </p>
          )}
          {error && (
            <p data-testid="composer-error" role="alert" className="mt-2 text-sm text-red-600">
              {error}
            </p>
          )}
        </div>
      </footer>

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
