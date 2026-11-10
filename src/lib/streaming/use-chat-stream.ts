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
 * parsed roadmap without parsing text itself. The result is attached to the
 * assistant turn that produced it, so every turn keeps its own roadmap.
 */
import { useCallback, useRef, useState } from 'react'
import type { ChatMessage, ProviderConfig, ProviderErrorCode, StopReason } from '../llm/types'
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

/**
 * A visible chat turn plus the roadmap resolved from it.
 *
 * `roadmap` and `roadmapError` are UI-only: they live on the assistant turn
 * that produced them so earlier graphs survive later turns. `buildRequestMessages`
 * strips them before a provider call.
 */
export interface RoadmapChatMessage extends ChatMessage {
  /** Validated roadmap parsed from this turn's text (only on `done`). */
  roadmap?: Roadmap
  /** Why this turn's text could not be parsed as a roadmap. */
  roadmapError?: string
  /**
   * UI-only terminal state for this turn. The hook's global `status` resets on
   * the next `send`, so each settled turn remembers how it ended (stopped,
   * error or done) to keep its compact presentation across follow-ups.
   */
  streamStatus?: ChatStreamStatus
}

export interface UseChatStream {
  /**
   * Full conversation: prior user/assistant turns plus the in-flight assistant
   * turn. While a response streams, the last message is the assistant reply and
   * its `content` grows token-by-token. Each settled assistant turn carries its
   * own `roadmap` / `roadmapError` and terminal `streamStatus`.
   */
  messages: RoadmapChatMessage[]
  /** Engine status: `idle` · `streaming` · `stopped` · `done` · `error`. */
  status: ChatStreamStatus
  /** True while a response is in flight — the composer disables Send. */
  streaming: boolean
  /** Accumulated text for the in-flight assistant turn; `''` while idle. */
  text: string
  /** Plain-language message, present only when `status === 'error'`. */
  error?: string
  /** Machine-readable failure category, when the engine could derive one. */
  errorCode?: ProviderErrorCode
  /** Normalized stop reason once the provider reported one. */
  stopReason?: StopReason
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
 * instead of appearing only once the stream settles. Each update also records
 * the turn's `streamStatus` so a settled turn keeps its terminal presentation
 * after a follow-up. Terminal updates that kept no text (aborted or failed
 * before the first token) drop the placeholder so history stays clean, and
 * messages that would not change are returned as-is so React can skip the
 * re-render.
 */
export function applyStreamUpdate(
  messages: RoadmapChatMessage[],
  state: Pick<ChatStreamState, 'status' | 'text'>,
): RoadmapChatMessage[] {
  const last = messages[messages.length - 1]
  if (!last || last.role !== 'assistant') return messages

  if (state.text.length === 0) {
    const settled = state.status === 'done' || state.status === 'stopped' || state.status === 'error'
    if (settled) return messages.slice(0, -1)
    if (last.content === '' && last.streamStatus === state.status) return messages
    const next = messages.slice()
    next[next.length - 1] = { role: 'assistant', content: '', streamStatus: state.status }
    return next
  }

  if (last.content === state.text && last.streamStatus === state.status) return messages
  const next = messages.slice()
  next[next.length - 1] = {
    role: 'assistant',
    content: state.text,
    streamStatus: state.status,
  }
  return next
}

/**
 * Assemble the request messages for one turn.
 *
 * The visible history is mapped down to `{ role, content }` so UI-only fields
 * (`roadmap`, `roadmapError`, `streamStatus`) never reach a provider. The system
 * prompt goes first and only into the request. When there is no prompt and
 * nothing to strip, the history is returned untouched so React state cannot be
 * mutated.
 */
export function buildRequestMessages(
  messages: RoadmapChatMessage[],
  systemPrompt?: string,
): ChatMessage[] {
  const hasUiFields = messages.some(
    (message) =>
      'roadmap' in message || 'roadmapError' in message || 'streamStatus' in message,
  )
  const prompt = systemPrompt?.trim() ? systemPrompt : undefined

  if (!prompt && !hasUiFields) return messages

  const history: ChatMessage[] = hasUiFields
    ? messages.map(({ role, content }) => ({ role, content }))
    : messages
  return prompt ? [{ role: 'system', content: prompt }, ...history] : history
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
 * Attach a settled stream's roadmap result to the assistant turn it produced.
 *
 * The finalization lives on the message instead of on the hook, so a follow-up
 * `send` cannot erase an earlier graph. Turns that are not the trailing
 * assistant turn are never touched, and an unchanged result (including its
 * terminal `streamStatus`) keeps the same array reference so React can skip a
 * render.
 */
export function applyRoadmapFinalization(
  messages: RoadmapChatMessage[],
  state: Pick<ChatStreamState, 'status' | 'text'>,
): RoadmapChatMessage[] {
  const last = messages[messages.length - 1]
  if (!last || last.role !== 'assistant') return messages

  const finalization = finalizeRoadmap(state)
  if (
    last.roadmap === finalization.roadmap &&
    last.roadmapError === finalization.roadmapError &&
    last.streamStatus === state.status
  ) {
    return messages
  }

  const next = messages.slice()
  next[next.length - 1] = {
    role: 'assistant',
    content: last.content,
    streamStatus: state.status,
    ...finalization,
  }
  return next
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
  const [messages, setMessages] = useState<RoadmapChatMessage[]>([])
  const [status, setStatus] = useState<ChatStreamStatus>('idle')
  const [text, setText] = useState('')
  const [error, setError] = useState<string | undefined>(undefined)
  const [errorCode, setErrorCode] = useState<ProviderErrorCode | undefined>(undefined)
  const [stopReason, setStopReason] = useState<StopReason | undefined>(undefined)

  // The active stream, so `stop()` can abort it, plus a synchronous in-flight
  // guard so a double submit cannot start two streams before React re-renders.
  const streamRef = useRef<ChatStream | undefined>(undefined)
  const busyRef = useRef(false)

  const send = useCallback(
    (raw: string) => {
      const content = raw.trim()
      if (!content || busyRef.current) return
      busyRef.current = true

      const history: RoadmapChatMessage[] = [...messages, { role: 'user', content }]
      // Reserve the assistant turn so the reply card renders as soon as the
      // request starts (empty text = loading) and fills in token-by-token.
      setMessages([...history, { role: 'assistant', content: '' }])
      setText('')
      setError(undefined)
      setErrorCode(undefined)
      setStopReason(undefined)
      setStatus('streaming')

      const stream = createChatStream({
        providerId: settings.providerId,
        config: toProviderConfig(settings),
        request: { messages: buildRequestMessages(history, systemPrompt) },
        onUpdate: (state: ChatStreamState) => {
          setText(state.text)
          setStatus(state.status)
          setError(state.error)
          setErrorCode(state.errorCode)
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
        setErrorCode(final.errorCode)
        setStopReason(final.stopReason)
        // Fold the settled text and its roadmap onto the assistant turn that
        // produced them. Prior turns keep their own graph.
        setMessages((prev) =>
          applyRoadmapFinalization(applyStreamUpdate(prev, final), final),
        )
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
    errorCode,
    stopReason,
    send,
    stop,
  }
}
