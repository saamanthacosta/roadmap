/**
 * One-shot provider validation for the AI settings modal.
 *
 * The runner proves the *draft* configuration works without touching storage:
 * it resolves the adapter through the registry, sends one deliberately tiny
 * streaming request and stops as soon as the first text delta or terminal
 * `done` arrives. Everything is injected — no `localStorage`, React state or
 * env reads — so OpenAI, Anthropic and OpenAI-compatible endpoints all validate
 * through the same `stream()` path.
 *
 * The transport's own `timeoutMs` only bounds connection and headers, so this
 * module owns a whole-request budget instead. A caller abort (close the modal,
 * edit a field, clear the key) is reported as `aborted` and must not be shown
 * as a failure; only the internal budget reports `timedOut`.
 */
import { sanitizeDetail, toProviderError } from './errors'
import { getProvider } from './registry'
import { linkSignals } from './transport'
import type {
  ChatRequest,
  ProviderConfig,
  ProviderErrorCode,
} from './types'

/** Whole-request budget for a validation check, independent of the transport. */
export const DEFAULT_VALIDATE_TIMEOUT_MS = 12_000

export interface ValidateProviderConfigOptions {
  /** Registry id: `openai` | `anthropic` | `openai-compatible` | … */
  providerId: string
  /** Draft values exactly as the chat would send them. */
  config: ProviderConfig
  /** Caller abort (close/edit/clear); a caller abort is not a failure. */
  signal?: AbortSignal
  /** Whole-request budget; 0 disables it. Defaults to ~12 s. */
  timeoutMs?: number
}

export interface ValidateSuccess {
  ok: true
  /** Model the adapter actually used, after registry-default fallback. */
  model: string
  /** Wall-clock time until the first response arrived. */
  latencyMs: number
}

export interface ValidateFailure {
  ok: false
  /** Machine-readable category, normalized through `toProviderError()`. */
  code: ProviderErrorCode
  /** HTTP status, when the failure came from a non-2xx response. */
  status?: number
  /** Provider body, safe to show in a disclosure. */
  detail?: string
  /** Sanitized `ProviderError.message`; classification only, never rendered. */
  message?: string
  /** True when this module's own budget aborted the request. */
  timedOut?: boolean
  /** True when the caller aborted; the panel ignores this result. */
  aborted?: boolean
}

export type ValidateProviderConfigResult = ValidateSuccess | ValidateFailure

/** One small user turn; the response text is never surfaced, only its arrival. */
const VALIDATION_REQUEST: ChatRequest = {
  messages: [{ role: 'user', content: 'Reply with OK.' }],
  maxTokens: 8,
  temperature: 0,
}

function timeoutFailure(): ValidateFailure {
  return {
    ok: false,
    code: 'network',
    timedOut: true,
    message: 'The provider request timed out',
  }
}

function abortedFailure(): ValidateFailure {
  return {
    ok: false,
    code: 'network',
    aborted: true,
    message: 'The provider request was aborted',
  }
}

/**
 * Validate one provider configuration. Never throws: an unknown provider id,
 * a missing key and every transport failure become a typed failure result.
 */
export async function validateProviderConfig(
  options: ValidateProviderConfigOptions,
): Promise<ValidateProviderConfigResult> {
  const {
    providerId,
    config,
    signal,
    timeoutMs = DEFAULT_VALIDATE_TIMEOUT_MS,
  } = options
  const startedAt = Date.now()

  const controller = new AbortController()
  let timedOut = false
  const timer =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true
          controller.abort()
        }, timeoutMs)
      : undefined
  const { signal: combined, cleanup } = linkSignals([signal, controller.signal])

  try {
    const provider = getProvider(providerId)
    const model = config.model?.trim() || provider.defaultModel
    let responded = false

    // `openEventStream()` returns an empty iterable on abort instead of
    // throwing, so the flags are inspected after the loop as well.
    for await (const delta of provider.stream(VALIDATION_REQUEST, config, combined)) {
      const hasText = typeof delta.text === 'string' && delta.text.length > 0
      if (hasText || delta.done) {
        responded = true
        break
      }
    }

    if (responded) {
      return { ok: true, model, latencyMs: Date.now() - startedAt }
    }
    if (signal?.aborted) return abortedFailure()
    if (timedOut) return timeoutFailure()
    return {
      ok: false,
      code: 'provider',
      message: 'The provider returned no response',
    }
  } catch (err) {
    if (signal?.aborted) return abortedFailure()
    if (timedOut) return timeoutFailure()

    const error = toProviderError(err)
    return {
      ok: false,
      code: error.code,
      ...(error.status !== undefined ? { status: error.status } : {}),
      ...(error.detail ? { detail: sanitizeDetail(error.detail) } : {}),
      ...(error.message ? { message: sanitizeDetail(error.message) } : {}),
    }
  } finally {
    if (timer !== undefined) clearTimeout(timer)
    // Close the connection even on the first-delta fast path.
    controller.abort()
    cleanup()
  }
}
