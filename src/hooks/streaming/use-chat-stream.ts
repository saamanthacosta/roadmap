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
 * against the roadmap contract (see `src/utils/roadmap/`), so the view can show a
 * parsed roadmap without parsing text itself. The result is attached to the
 * assistant turn that produced it, so every turn keeps its own roadmap.
 */
import { useCallback, useRef, useState } from 'react'
import type { ChatMessage, ProviderConfig, ProviderErrorCode, StopReason } from '@/services/llm/types'
import { detectOffTopic } from '@/utils/roadmap/off-topic'
import { parseRoadmap } from '@/utils/roadmap/parse-roadmap'
import type { Roadmap } from '@/types/roadmap'
import type { LlmSettings } from '@/services/settings/llm-settings'
import {
  createChatStream,
  type ChatStream,
  type ChatStreamState,
  type ChatStreamStatus,
} from '@/services/streaming/chat-stream'

/**
 * How a settled reply is finalized.
 *
 * `roadmap` parses the reply as the roadmap JSON and detects refusals; the main
 * chat uses it. `node-chat` treats the reply as plain prose and skips both, so
 * a scoped conversation never attaches graph fields or an off-topic refusal.
 */
export type ChatStreamMode = 'roadmap' | 'node-chat'

export interface UseChatStreamOptions {
  /**
   * Prepended as a `system` message to every request. It is deliberately not
   * added to `messages`, so the conversation UI never shows it.
   */
  systemPrompt?: string
  /**
   * Controlled history. The caller owns the transcript (one array per session);
   * the hook never keeps its own copy. Omit for an internal empty history.
   */
  messages?: RoadmapChatMessage[]
  /**
   * Called with the next history on send, on every coalesced stream flush and
   * on settle. Captured per send, so a late flush still targets the session
   * that started the run even after the active session switched.
   */
  onMessagesChange?: (messages: RoadmapChatMessage[]) => void
  /**
   * Reply contract for this conversation. Defaults to `roadmap`; `node-chat`
   * skips roadmap parsing, `roadmapError` and off-topic detection.
   */
  mode?: ChatStreamMode
}

/** Stable empty history so an uncontrolled caller never re-renders on a new [] */
const EMPTY_MESSAGES: RoadmapChatMessage[] = []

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
  /**
   * Abort any stream for this session and clear the live status/text. Used on
   * session switches; a running stream still settles its partial reply onto
   * the session that started it.
   */
  reset: () => void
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
 *
 * In `node-chat` mode there is no roadmap result: the turn keeps its prose and
 * terminal status but never gains `roadmap`, `roadmapError` or `offTopic`.
 */
export function applyRoadmapFinalization(
  messages: RoadmapChatMessage[],
  state: Pick<ChatStreamState, 'status' | 'text'>,
  mode: ChatStreamMode = 'roadmap',
): RoadmapChatMessage[] {
  const last = messages[messages.length - 1]
  if (!last || last.role !== 'assistant') return messages

  const finalization: RoadmapFinalization = mode === 'node-chat' ? {} : finalizeRoadmap(state)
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
  const { systemPrompt, onMessagesChange, mode = 'roadmap' } = options
  const messages = options.messages ?? EMPTY_MESSAGES
  const [status, setStatus] = useState<ChatStreamStatus>('idle')
  const [text, setText] = useState('')
  const [stopReason, setStopReason] = useState<StopReason | undefined>(undefined)

  // The active stream, so `stop()` can abort it, plus a synchronous in-flight
  // guard so a double submit cannot start two streams before React re-renders.
  const streamRef = useRef<ChatStream | undefined>(undefined)
  const busyRef = useRef(false)

  // The latest controlled history, used as the base for the next send. Kept in
  // a ref so `send` does not have to be rebuilt on every streamed token.
  const messagesRef = useRef<RoadmapChatMessage[]>(messages)
  messagesRef.current = messages

  // Increments on send/reset so a superseded run (aborted on a session switch)
  // cannot overwrite the live status of the session now on screen.
  const runIdRef = useRef(0)

  const send = useCallback(
    (raw: string) => {
      const content = raw.trim()
      if (!content || busyRef.current) return
      busyRef.current = true

      const runId = runIdRef.current + 1
      runIdRef.current = runId
      const emit = onMessagesChange ?? (() => {})

      const history: RoadmapChatMessage[] = [
        ...messagesRef.current,
        { role: 'user', content },
      ]
      // Local working copy owned by this run: React prop changes (e.g. the
      // active session switching) never bleed into the transcript that settles
      // onto the session that started it.
      let working: RoadmapChatMessage[] = [
        ...history,
        // The placeholder carries its own status from the first render, so the
        // view never needs the hook's live state to know a turn is in flight.
        { role: 'assistant', content: '', streamStatus: 'streaming' },
      ]
      emit(working)
      setText('')
      setStopReason(undefined)
      setStatus('streaming')

      const stream = createChatStream({
        providerId: settings.providerId,
        config: toProviderConfig(settings),
        request: { messages: buildRequestMessages(history, systemPrompt) },
        onUpdate: (state: ChatStreamState) => {
          if (runId === runIdRef.current) {
            setText(state.text)
            setStatus(state.status)
            setStopReason(state.stopReason)
          }
          // Grow the trailing assistant card in place on every coalesced flush,
          // so the reply is visible token-by-token while it streams.
          const next = applyStreamUpdate(working, state)
          if (next !== working) {
            working = next
            emit(next)
          }
        },
      })
      streamRef.current = stream

      void stream.start().then((final) => {
        // Always settle onto the owning session, even if it was superseded.
        const next = applyRoadmapFinalization(applyStreamUpdate(working, final), final, mode)
        emit(next)

        if (runId !== runIdRef.current) return
        busyRef.current = false
        streamRef.current = undefined
        setText(final.text)
        setStatus(final.status)
        setStopReason(final.stopReason)
      })
    },
    [settings, systemPrompt, onMessagesChange, mode],
  )

  const stop = useCallback(() => {
    streamRef.current?.abort()
  }, [])

  const reset = useCallback(() => {
    // Supersede the run first; the aborted stream still emits its stopped
    // partial reply to the owning session, but no longer touches this state.
    runIdRef.current += 1
    streamRef.current?.abort()
    streamRef.current = undefined
    busyRef.current = false
    setText('')
    setStatus('idle')
    setStopReason(undefined)
  }, [])

  return {
    messages,
    status,
    streaming: status === 'streaming',
    text,
    stopReason,
    send,
    stop,
    reset,
  }
}
