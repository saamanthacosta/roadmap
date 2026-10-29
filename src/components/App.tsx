import React, { useState } from 'react'
import RoadmapGraph from './RoadmapGraph'
import SettingsPanel from './SettingsPanel'
import { ROADMAP_SYSTEM_PROMPT } from '../lib/roadmap/prompt'
import { resolveProvider } from '../lib/settings/llm-settings'
import { useLlmSettings } from '../lib/settings/use-llm-settings'
import { useChatStream } from '../lib/streaming/use-chat-stream'

export default function App() {
  const [message, setMessage] = useState('')
  const { settings, save, clearKey, isConfigured } = useLlmSettings()
  const { messages, streaming, text, status, error, send, stop } = useChatStream(settings, {
    systemPrompt: ROADMAP_SYSTEM_PROMPT,
  })

  const handleSend = () => {
    if (!message.trim()) return
    send(message)
    setMessage('')
  }

  // The composer notices describe the latest reply only, so they come from the
  // trailing assistant turn. Earlier turns keep their own roadmaps untouched.
  const lastMessage = messages[messages.length - 1]
  const lastReply = lastMessage?.role === 'assistant' ? lastMessage : undefined
  const roadmap = lastReply?.roadmap
  const roadmapError = lastReply?.roadmapError

  const providerLabel = resolveProvider(settings.providerId).label
  const canSend = isConfigured && !streaming
  // Loading = the request is in flight but the first token has not arrived yet.
  const loading = streaming && text === ''

  return (
    <div className="min-h-screen bg-gray-100 p-8">
      <div className="max-w-2xl mx-auto">
        <h1 className="text-2xl font-bold mb-6 text-center">Study Roadmap Generator</h1>

        <SettingsPanel settings={settings} onSave={save} onClearKey={clearKey} />

        <div className="space-y-3 max-h-[70vh] overflow-y-auto">
          {messages.map((msg, i) => (
            <div
              key={i}
              data-testid="chat-message"
              data-role={msg.role}
              className={
                msg.role === 'user'
                  ? 'p-4 bg-blue-600 text-white rounded-lg shadow'
                  : 'p-4 bg-white rounded-lg shadow'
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

        <div className="mt-4">
          <div className="flex gap-2">
            <input
              type="text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="flex-1 border rounded-lg padding px-4"
              placeholder="Ask about your study topic..."
            />
            <button
              type="button"
              data-testid="send-button"
              onClick={handleSend}
              disabled={!canSend}
              className="border rounded-lg padding bg-blue-600 text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              Send
            </button>
            {streaming && (
              <button
                type="button"
                data-testid="stop-button"
                onClick={stop}
                className="border rounded-lg padding bg-white text-gray-700"
              >
                Stop
              </button>
            )}
          </div>
          {!isConfigured && (
            <p className="mt-2 text-sm text-amber-700">
              Add your {providerLabel} API key or proxy token in Settings to enable Send.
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
      </div>
    </div>
  )
}
