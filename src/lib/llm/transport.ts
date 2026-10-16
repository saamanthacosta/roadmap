/**
 * HTTP transport for the adapter layer.
 *
 * Responsibilities:
 * - `fetch` with an `AbortSignal` passthrough and a connect/headers timeout;
 * - never put secrets in the URL — callers pass them in headers only;
 * - map failures and non-2xx responses to typed `ProviderError`s.
 */
import { mapHttpResponse, toProviderError } from './errors'
import { parseSSE } from './sse'
import { ProviderError } from './types'

/** Time to first byte (connection + headers). Streaming bodies are not bounded by this. */
export const DEFAULT_REQUEST_TIMEOUT_MS = 60_000

export interface TransportOptions {
  signal?: AbortSignal
  /** 0 disables the timeout. */
  timeoutMs?: number
}

/**
 * Combine several signals into one, avoiding `AbortSignal.any` for broad
 * runtime support. The caller must invoke `cleanup()` when done.
 */
export function linkSignals(signals: Array<AbortSignal | undefined>): {
  signal: AbortSignal
  cleanup: () => void
} {
  const controller = new AbortController()
  const onAbort = () => controller.abort()
  const linked: AbortSignal[] = []

  for (const signal of signals) {
    if (!signal) continue
    if (signal.aborted) {
      controller.abort()
      break
    }
    signal.addEventListener('abort', onAbort)
    linked.push(signal)
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      for (const signal of linked) signal.removeEventListener('abort', onAbort)
    },
  }
}

/**
 * Low-level fetch wrapper: abort passthrough plus a request timeout. It does not
 * map HTTP status codes — callers decide what a non-2xx means.
 */
export async function transport(
  url: string,
  init: RequestInit,
  options: TransportOptions = {},
): Promise<Response> {
  const { signal, timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS } = options
  const timeoutController = new AbortController()
  const timer =
    timeoutMs > 0 ? setTimeout(() => timeoutController.abort(), timeoutMs) : undefined

  const { signal: combined, cleanup } = linkSignals([signal, timeoutController.signal])

  try {
    return await fetch(url, { ...init, signal: combined })
  } catch (err) {
    if (timeoutController.signal.aborted && !signal?.aborted) {
      throw new ProviderError('network', 'The provider request timed out', { cause: err })
    }
    throw err
  } finally {
    if (timer !== undefined) clearTimeout(timer)
    cleanup()
  }
}

async function* emptyStream(): AsyncGenerator<string> {
  // Deliberately yields nothing.
}

export interface EventStreamInit {
  method?: string
  headers?: Record<string, string>
  body?: string
}

export interface EventStreamOptions {
  signal: AbortSignal
  timeoutMs?: number
}

/**
 * Open an SSE response and return an async iterable of its `data:` payloads.
 * A caller abort yields an empty iterable (not an error); HTTP and network
 * failures throw a typed `ProviderError`.
 */
export async function openEventStream(
  url: string,
  init: EventStreamInit,
  options: EventStreamOptions,
): Promise<AsyncIterable<string>> {
  const { signal } = options
  if (signal.aborted) return emptyStream()

  let response: Response
  try {
    response = await transport(
      url,
      { method: init.method ?? 'POST', headers: init.headers, body: init.body },
      { signal, timeoutMs: options.timeoutMs },
    )
  } catch (err) {
    if (signal.aborted) return emptyStream()
    throw toProviderError(err)
  }

  if (!response.ok) throw await mapHttpResponse(response)
  if (!response.body) {
    throw new ProviderError('provider', 'Provider returned an empty response body', {
      status: response.status,
    })
  }

  return parseSSE(response.body, signal)
}
