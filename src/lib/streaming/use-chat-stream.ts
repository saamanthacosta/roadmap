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
import { detectOffTopic } from '../roadmap/off-topic'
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
   * Refusal sentence from an `OFF_TOPIC:` reply (only on `done`). The empty
   * string is a valid refusal — the view substitutes its fallback copy — so
   * test `!== undefined`, never truthiness.
   */
  offTopic?: string
  /**
   * UI-only terminal state for this turn. The hook's global `status` resets on
   * the next `send`, so each settled turn remembers how it ended (stopped,
   * error or done) to keep its compact presentation across follow-ups.
   */
  streamStatus?: ChatStreamStatus
  /** Machine-readable failure category for this turn (only on `error`). */
  errorCode?: ProviderErrorCode
  /** Provider body for this turn's disclosure (only on `error`). */
  errorDetail?: string
  /** Raw `ProviderError.message` for hint classification only, never rendered. */
  errorMessage?: string
  /** HTTP status for this turn's `HTTP N` line (only on `error`). */
  errorStatus?: number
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
 * One engine snapshot, including the optional terminal error metadata.
 *
 * Tests and callers may pass just `{ status, text }`; the error fields are only
 * read when the status is `error`.
 */
export type StreamUpdate = Pick<ChatStreamState, 'status' | 'text'> &
  Partial<Pick<ChatStreamState, 'errorCode' | 'errorDetail' | 'errorMessage' | 'errorStatus'>>

/** Build the trailing assistant turn from one update. */
function turnFromUpdate(update: StreamUpdate, content: string): RoadmapChatMessage {
  const turn: RoadmapChatMessage = {
    role: 'assistant',
    content,
    streamStatus: update.status,
  }
  if (update.status === 'error') {
    if (update.errorCode) turn.errorCode = update.errorCode
    if (update.errorDetail) turn.errorDetail = update.errorDetail
    if (update.errorMessage) turn.errorMessage = update.errorMessage
    if (update.errorStatus !== undefined) turn.errorStatus = update.errorStatus
  }
  return turn
}

/** True when two assistant turns would render identically. */
function sameTurn(a: RoadmapChatMessage, b: RoadmapChatMessage): boolean {
  return (
    a.role === b.role &&
    a.content === b.content &&
    a.streamStatus === b.streamStatus &&
    a.roadmap === b.roadmap &&
    a.roadmapError === b.roadmapError &&
    a.offTopic === b.offTopic &&
    a.errorCode === b.errorCode &&
    a.errorDetail === b.errorDetail &&
    a.errorMessage === b.errorMessage &&
    a.errorStatus === b.errorStatus
  )
}

/**
 * Fold a streaming update into the trailing assistant turn.
 *
 * `send` reserves an empty assistant placeholder as the last message; this grows
 * its `content` to the accumulated text so the reply renders token-by-token
 * instead of appearing only once the stream settles. Each update also records
 * the turn's `streamStatus` and, on a terminal `error`, the provider metadata
 * that the in-chat card needs. An error that kept no text still owns its turn so
 * the card has a home; aborted or failed-before-first-token `done`/`stopped`
 * placeholders are dropped so history stays clean. Messages that would not
 * change are returned as-is so React can skip the re-render.
 */
export function applyStreamUpdate(
  messages: RoadmapChatMessage[],
  state: StreamUpdate,
): RoadmapChatMessage[] {
  const last = messages[messages.length - 1]
  if (!last || last.role !== 'assistant') return messages

  if (state.text.length === 0) {
    if (state.status === 'error') {
      const next = turnFromUpdate(state, '')
      if (sameTurn(last, next)) return messages
      return [...messages.slice(0, -1), next]
    }
    const settled = state.status === 'done' || state.status === 'stopped'
    if (settled) return messages.slice(0, -1)
    if (last.content === '' && last.streamStatus === state.status) return messages
    return [...messages.slice(0, -1), turnFromUpdate(state, '')]
  }

  const next = turnFromUpdate(state, state.text)
  if (sameTurn(last, next)) return messages
  return [...messages.slice(0, -1), next]
}

/** Fields that exist only for the view and must never reach a provider. */
const UI_ONLY_FIELDS = [
  'roadmap',
  'roadmapError',
  'offTopic',
  'streamStatus',
  'errorCode',
  'errorDetail',
  'errorMessage',
  'errorStatus',
] as const

/**
 * Assemble the request messages for one turn.
 *
 * The visible history is mapped down to `{ role, content }` so UI-only fields
 * (`roadmap`, `roadmapError`, `streamStatus` and the per-turn error metadata)
 * never reach a provider. The system prompt goes first and only into the
 * request. When there is no prompt and nothing to strip, the history is
 * returned untouched so React state cannot be mutated.
 */
export function buildRequestMessages(
  messages: RoadmapChatMessage[],
  systemPrompt?: string,
): ChatMessage[] {
  const hasUiFields = messages.some((message) =>
    UI_ONLY_FIELDS.some((field) => field in message),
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
  offTopic?: string
}

/**
 * Resolve the roadmap contract for a settled stream.
 *
 * Only `done` replies are parsed: a `stopped` partial or an `error` is not a
 * roadmap, and reporting a parse failure for either would be misleading. The
 * off-topic sentinel is checked before parsing, so a refusal is never stored as
 * a roadmap error. The raw reply always stays in `messages` regardless of the
 * outcome.
 */
export function finalizeRoadmap(
  state: Pick<ChatStreamState, 'status' | 'text'>,
): RoadmapFinalization {
  if (state.status !== 'done') return {}

  const offTopic = detectOffTopic(state.text)
  if (offTopic !== undefined) return { offTopic }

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
    last.offTopic === finalization.offTopic &&
    last.streamStatus === state.status
  ) {
    return messages
  }

  const next = messages.slice()
  next[next.length - 1] = {
    role: 'assistant',
    content: last.content,
    streamStatus: state.status,
    // Keep the terminal error metadata `applyStreamUpdate` attached so the card
    // survives finalization.
    ...(last.errorCode ? { errorCode: last.errorCode } : {}),
    ...(last.errorDetail ? { errorDetail: last.errorDetail } : {}),
    ...(last.errorMessage ? { errorMessage: last.errorMessage } : {}),
    ...(last.errorStatus !== undefined ? { errorStatus: last.errorStatus } : {}),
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
      setStopReason(undefined)
      setStatus('streaming')

      const stream = createChatStream({
        providerId: settings.providerId,
        config: toProviderConfig(settings),
        request: { messages: buildRequestMessages(history, systemPrompt) },
        onUpdate: (state: ChatStreamState) => {
          setText(state.text)
          setStatus(state.status)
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
    stopReason,
    send,
    stop,
  }
}
