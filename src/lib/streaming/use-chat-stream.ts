/**
 * React binding over the headless chat streaming engine.
 *
 * Turns `send(text)` into a registry-dispatched stream: it maps the caller's
 * `LlmSettings` (from `useLlmSettings()`) to a `ProviderConfig`, appends the
 * user turn, streams the assistant reply token-by-token into `messages`, and
 * settles with a terminal status. There are no vendor branches here — the
 * provider is chosen entirely by `settings.providerId`, so switching provider
 * is a config change with no rebuild.
 *
 * The engine (`createChatStream`) stays UI-agnostic; this file is the only
 * place that couples it to React state. A completed reply is also resolved
 * against the roadmap contract (see `src/lib/roadmap/`), so the view can show a
 * parsed roadmap without parsing text itself.
 */
import { useCallback, useRef, useState } from 'react'
import type { ChatMessage, ProviderConfig, StopReason } from '../llm/types'
import { parseRoadmap } from '../roadmap/parse-roadmap'
import type { Roadmap } from '../roadmap/types'
import type { LlmSettings } from '../settings/llm-settings'
import {
  createChatStream,
  type ChatStream,
  type ChatStreamState,
  type ChatStreamStatus,
} from './chat-stream'

export interface UseChatStreamOptions {
  /**
   * Prepended as a `system` message to every request. It is deliberately not
   * added to `messages`, so the conversation UI never shows it.
   */
  systemPrompt?: string
}

export interface UseChatStream {
  /**
   * Full conversation: prior user/assistant turns plus the in-flight assistant
   * turn. While a response streams, the last message is the assistant reply and
   * its `content` grows token-by-token.
   */
  messages: ChatMessage[]
  /** Engine status: `idle` · `streaming` · `stopped` · `done` · `error`. */
  status: ChatStreamStatus
  /** True while a response is in flight — the composer disables Send. */
  streaming: boolean
  /** Accumulated text for the in-flight assistant turn; `''` while idle. */
  text: string
  /** Plain-language message, present only when `status === 'error'`. */
  error?: string
  /** Normalized stop reason once the provider reported one. */
  stopReason?: StopReason
  /**
   * Validated roadmap from the most recent completed (`done`) reply. Cleared on
   * the next `send`; absent when the reply was stopped, errored or was not JSON.
   */
  roadmap?: Roadmap
  /** Why the last completed reply could not be parsed as a roadmap. */
  roadmapError?: string
  /** Append a user turn and stream the reply. Blank input is ignored. */
  send: (text: string) => void
  /** Abort the in-flight stream, keeping the partial reply marked `stopped`. */
  stop: () => void
}

/** Map the persisted, provider-agnostic settings onto one call's config. */
export function toProviderConfig(settings: LlmSettings): ProviderConfig {
  return {
    apiKey: settings.apiKey,
    baseUrl: settings.baseUrl,
    model: settings.model,
  }
}

/**
 * Fold a streaming update into the trailing assistant turn.
 *
 * `send` reserves an empty assistant placeholder as the last message; this grows
 * its `content` to the accumulated text so the reply renders token-by-token
 * instead of appearing only once the stream settles. Terminal updates that kept
 * no text (aborted or failed before the first token) drop the placeholder so
 * history stays clean, and messages that would not change are returned as-is so
 * React can skip the re-render.
 */
export function applyStreamUpdate(
  messages: ChatMessage[],
  state: Pick<ChatStreamState, 'status' | 'text'>,
): ChatMessage[] {
  const last = messages[messages.length - 1]
  if (!last || last.role !== 'assistant') return messages

  if (state.text.length === 0) {
    const settled = state.status === 'done' || state.status === 'stopped' || state.status === 'error'
    return settled ? messages.slice(0, -1) : messages
  }

  if (last.content === state.text) return messages
  const next = messages.slice()
  next[next.length - 1] = { role: 'assistant', content: state.text }
  return next
}

/**
 * Assemble the request messages for one turn.
 *
 * The system prompt goes first and only into the request; the caller's visible
 * history is returned untouched when no prompt is configured. A fresh array is
 * returned whenever the prompt is added so the visible state cannot be mutated.
 */
export function buildRequestMessages(
  messages: ChatMessage[],
  systemPrompt?: string,
): ChatMessage[] {
  if (!systemPrompt || systemPrompt.trim().length === 0) return messages
  return [{ role: 'system', content: systemPrompt }, ...messages]
}

export interface RoadmapFinalization {
  roadmap?: Roadmap
  roadmapError?: string
}

/**
 * Resolve the roadmap contract for a settled stream.
 *
 * Only `done` replies are parsed: a `stopped` partial or an `error` is not a
 * roadmap, and reporting a parse failure for either would be misleading. The
 * raw reply always stays in `messages` regardless of the outcome.
 */
export function finalizeRoadmap(
  state: Pick<ChatStreamState, 'status' | 'text'>,
): RoadmapFinalization {
  if (state.status !== 'done') return {}

  const result = parseRoadmap(state.text)
  return result.ok ? { roadmap: result.roadmap } : { roadmapError: result.message }
}

/**
 * Own a chat conversation backed by the streaming engine.
 *
 * `settings` is read on every `send`, so a provider saved mid-conversation is
 * used by the next turn with no rebuild; existing messages are kept.
 */
export function useChatStream(
  settings: LlmSettings,
  options: UseChatStreamOptions = {},
): UseChatStream {
  const { systemPrompt } = options
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [status, setStatus] = useState<ChatStreamStatus>('idle')
  const [text, setText] = useState('')
  const [error, setError] = useState<string | undefined>(undefined)
  const [stopReason, setStopReason] = useState<StopReason | undefined>(undefined)
  const [roadmap, setRoadmap] = useState<Roadmap | undefined>(undefined)
  const [roadmapError, setRoadmapError] = useState<string | undefined>(undefined)

  // The active stream, so `stop()` can abort it, plus a synchronous in-flight
  // guard so a double submit cannot start two streams before React re-renders.
  const streamRef = useRef<ChatStream | undefined>(undefined)
  const busyRef = useRef(false)

  const send = useCallback(
    (raw: string) => {
      const content = raw.trim()
      if (!content || busyRef.current) return
      busyRef.current = true

      const history: ChatMessage[] = [...messages, { role: 'user', content }]
      // Reserve the assistant turn so the reply card renders as soon as the
      // request starts (empty text = loading) and fills in token-by-token.
      setMessages([...history, { role: 'assistant', content: '' }])
      setText('')
      setError(undefined)
      setStopReason(undefined)
      setRoadmap(undefined)
      setRoadmapError(undefined)
      setStatus('streaming')

      const stream = createChatStream({
        providerId: settings.providerId,
        config: toProviderConfig(settings),
        request: { messages: buildRequestMessages(history, systemPrompt) },
        onUpdate: (state: ChatStreamState) => {
          setText(state.text)
          setStatus(state.status)
          setError(state.error)
          setStopReason(state.stopReason)
          // Grow the trailing assistant card in place on every coalesced flush,
          // so the reply is visible token-by-token while it streams.
          setMessages((prev) => applyStreamUpdate(prev, state))
        },
      })
      streamRef.current = stream

      void stream.start().then((final) => {
        busyRef.current = false
        streamRef.current = undefined
        setText(final.text)
        setStatus(final.status)
        setError(final.error)
        setStopReason(final.stopReason)
        // Resolve the contract once the stream has settled. `done` is the only
        // terminal that can yield a roadmap; stopped/error clear both fields.
        const finalization = finalizeRoadmap(final)
        setRoadmap(finalization.roadmap)
        setRoadmapError(finalization.roadmapError)
        // The terminal `onUpdate` already folded `final` in; re-applying is
        // idempotent and covers a stream that settled without emitting.
        setMessages((prev) => applyStreamUpdate(prev, final))
      })
    },
    [messages, settings, systemPrompt],
  )

  const stop = useCallback(() => {
    streamRef.current?.abort()
  }, [])

  return {
    messages,
    status,
    streaming: status === 'streaming',
    text,
    error,
    stopReason,
    roadmap,
    roadmapError,
    send,
    stop,
  }
}
