/**
 * Headless chat streaming engine.
 *
 * Turns a provider's `AsyncIterable<StreamDelta>` (resolved through the LLM
 * registry) into a coalesced, abortable, error-mapped stream that any view can
 * drive. It is deliberately UI-agnostic: no JSX, no React, no settings access —
 * config is injected per call and the frame scheduler is injectable, so it is
 * unit-testable without a browser.
 *
 * Properties guaranteed here:
 * - provider-agnostic — goes through `getProvider(id).stream(...)`, so switching
 *   provider changes only `{ providerId, config, request }` (zero vendor branches);
 * - at most one flush per animation frame — text is buffered and emitted through
 *   the scheduler, so fast tokens do not cause a render storm;
 * - abort is not an error — `abort()` keeps the partial text and ends `stopped`;
 * - the partial text is preserved on a mid-stream error, so the caller can retry;
 * - every failure becomes a plain-language message, never a raw stack trace.
 */
import { sanitizeDetail } from '@/services/llm/errors'
import { getProvider } from '@/services/llm/registry'
import {
  ProviderError,
  type ChatRequest,
  type ProviderConfig,
  type ProviderErrorCode,
  type StopReason,
} from '@/services/llm/types'

/** Lifecycle status of a chat stream. */
export type ChatStreamStatus = 'idle' | 'streaming' | 'stopped' | 'done' | 'error'

/** Snapshot handed to every flush and to the terminal state. */
export interface ChatStreamState {
  status: ChatStreamStatus
  /** Full text accumulated so far — available even when `stopped` or `error`. */
  text: string
  /** Normalized stop reason, present when the provider reported a terminal delta. */
  stopReason?: StopReason
  /** Plain-language message, present only when `status === 'error'`. */
  error?: string
  /**
   * Machine-readable category for the failure, present when it can be derived
   * from a `ProviderError` or a raw `TypeError`. Omitted for the generic
   * failure so the UI can pick its own localized fallback.
   */
  errorCode?: ProviderErrorCode
  /** Provider response body, trimmed and capped, for the card's disclosure. */
  errorDetail?: string
  /**
   * Raw `ProviderError.message`, trimmed and capped. Used only to classify the
   * hint (missing key vs. timeout vs. …) and never rendered.
   */
  errorMessage?: string
  /** HTTP status, when the failure came from a non-2xx response. */
  errorStatus?: number
}

/** Schedules a single coalesced flush. Defaults to `requestAnimationFrame`. */
export type FrameScheduler = (callback: () => void) => void

export interface ChatStreamOptions {
  /** Registry id: `openai` | `anthropic` | `openai-compatible` | … */
  providerId: string
  /** Injected per call; the engine reads no settings, `localStorage` or env. */
  config: ProviderConfig
  /** The normalized chat request to stream. */
  request: ChatRequest
  /** Optional caller signal; aborting it behaves exactly like `abort()`. */
  signal?: AbortSignal
  /** Injected frame scheduler; defaults to `requestAnimationFrame`. */
  scheduler?: FrameScheduler
  /** Called with the full state on every coalesced flush and on the terminal state. */
  onUpdate?: (state: ChatStreamState) => void
}

export interface ChatStream {
  /** Begin streaming. Resolves with the terminal state; safe to call once. */
  start: () => Promise<ChatStreamState>
  /** Abort an in-flight stream: keeps the partial text and ends `stopped`, never `error`. */
  abort: () => void
  /** Snapshot of the current state. */
  getState: () => ChatStreamState
}

/** Registry id → plain-language message. No stack traces reach the caller. */
const PLAIN_LANGUAGE: Record<ProviderErrorCode, string> = {
  auth: 'Authentication failed — check your API key.',
  rate_limit: 'Rate limited by the provider — wait a moment and try again.',
  network: 'Network error — check your connection and try again.',
  bad_request: 'The request was rejected — check your provider settings.',
  provider: 'The provider returned an error — please try again.',
}

const GENERIC_ERROR = 'Something went wrong while streaming the response — please try again.'

/** Map any thrown value to a message safe to show a user. */
export function toPlainLanguage(err: unknown): string {
  if (err instanceof ProviderError) return PLAIN_LANGUAGE[err.code] ?? GENERIC_ERROR
  // A mid-stream body failure from `fetch` surfaces as a raw `TypeError`.
  if (err instanceof TypeError) return PLAIN_LANGUAGE.network
  return GENERIC_ERROR
}

/**
 * Map any thrown value to a machine-readable code, or `undefined` when the
 * failure is generic. The UI translates the code; the legacy `error` string is
 * kept for callers that still render it directly.
 */
export function toErrorCode(err: unknown): ProviderErrorCode | undefined {
  if (err instanceof ProviderError) return err.code
  if (err instanceof TypeError) return 'network'
  return undefined
}

/** Default scheduler: one flush per animation frame, with a non-browser fallback. */
const defaultScheduler: FrameScheduler = (callback) => {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => callback())
  else setTimeout(callback, 0)
}

/**
 * Create a headless chat stream for one `{ providerId, config, request }`.
 *
 * Call `start()` to begin and `abort()` to stop; both resolve to the same
 * terminal `ChatStreamState` surfaced through `onUpdate`.
 */
export function createChatStream(options: ChatStreamOptions): ChatStream {
  const {
    providerId,
    config,
    request,
    signal: externalSignal,
    scheduler = defaultScheduler,
    onUpdate,
  } = options

  const controller = new AbortController()
  let state: ChatStreamState = { status: 'idle', text: '' }
  let accumulated = ''
  let flushScheduled = false
  let started = false
  let settled = false
  let resolveStart: ((s: ChatStreamState) => void) | undefined

  const onExternalAbort = () => controller.abort()
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort()
    else externalSignal.addEventListener('abort', onExternalAbort)
  }

  function emit(): void {
    onUpdate?.({ ...state })
  }

  function flush(): void {
    // A queued flush that arrives after `settle` (which clears the flag) is a no-op.
    if (!flushScheduled) return
    flushScheduled = false
    emit()
  }

  function scheduleFlush(): void {
    if (flushScheduled || settled) return
    flushScheduled = true
    scheduler(flush)
  }

  function settle(status: ChatStreamStatus, extra: Partial<ChatStreamState> = {}): ChatStreamState {
    if (settled) return state
    settled = true
    // Invalidate any in-flight flush; the terminal emit below replaces it.
    flushScheduled = false
    state = { ...state, text: accumulated, status, ...extra }
    externalSignal?.removeEventListener('abort', onExternalAbort)
    emit()
    resolveStart?.(state)
    return state
  }

  async function run(): Promise<ChatStreamState> {
    if (controller.signal.aborted) return settle('stopped')

    state = { ...state, status: 'streaming' }
    scheduleFlush()

    try {
      // Resolve through the registry: unknown ids throw a typed `ProviderError`.
      const provider = getProvider(providerId)
      for await (const delta of provider.stream(request, config, controller.signal)) {
        if (typeof delta.text === 'string' && delta.text.length > 0) {
          accumulated += delta.text
          state = { ...state, text: accumulated }
          scheduleFlush()
        }
        if (delta.done) {
          return settle('done', delta.stopReason ? { stopReason: delta.stopReason } : {})
        }
      }
      // The iterator ended without a terminal delta: an abort reads as `stopped`.
      if (controller.signal.aborted) return settle('stopped')
      return settle('done')
    } catch (err) {
      // A mid-stream abort is a clean stop, not an error.
      if (controller.signal.aborted) return settle('stopped')
      // Keep the accumulated text so the caller can retry.
      const errorCode = toErrorCode(err)
      const providerError = err instanceof ProviderError ? err : undefined
      const errorDetail = providerError?.detail
        ? sanitizeDetail(providerError.detail)
        : undefined
      const errorMessage = providerError?.message
        ? sanitizeDetail(providerError.message)
        : undefined
      return settle('error', {
        error: toPlainLanguage(err),
        ...(errorCode ? { errorCode } : {}),
        ...(errorDetail ? { errorDetail } : {}),
        ...(errorMessage ? { errorMessage } : {}),
        ...(providerError?.status !== undefined ? { errorStatus: providerError.status } : {}),
      })
    }
  }

  return {
    start() {
      if (started) return Promise.resolve(state)
      started = true
      return new Promise<ChatStreamState>((resolve) => {
        resolveStart = resolve
        void run()
      })
    },
    abort() {
      controller.abort()
    },
    getState() {
      return { ...state }
    },
  }
}
