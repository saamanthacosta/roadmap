/**
 * Minimal, dependency-free Server-Sent Events parser.
 *
 * It reads a `ReadableStream<Uint8Array>`, reassembles frames across chunk
 * boundaries and yields the raw `data:` payload of each frame. It knows only
 * the SSE envelope — the `[DONE]` sentinel and JSON decoding are the adapters'
 * concern (they tolerate malformed payloads so a partial frame never crashes).
 */
import { isAbortError } from './errors'

const DONE_SENTINEL = '[DONE]'

/**
 * Extract the `data` payload of one frame (the text before the blank-line
 * separator). Comment lines (`:`) and non-`data` fields (`event:`, `id:`,
 * `retry:`) are ignored. Multiple `data:` lines within a frame are joined with
 * newlines, per the SSE spec. Returns `null` when the frame carries no data.
 */
export function parseFrame(raw: string): string | null {
  let data: string | null = null
  for (const line of raw.split('\n')) {
    if (line.length === 0 || line.startsWith(':')) continue
    const colon = line.indexOf(':')
    const field = colon === -1 ? line : line.slice(0, colon)
    if (field !== 'data') continue
    let value = colon === -1 ? '' : line.slice(colon + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    data = data === null ? value : `${data}\n${value}`
  }
  return data
}

/**
 * Yield each `data:` payload in order. Iteration ends on the `[DONE]` sentinel,
 * when the stream closes, or when `signal` aborts (silently — an abort is not
 * an error).
 */
export async function* parseSSE(
  stream: ReadableStream<Uint8Array>,
  signal?: AbortSignal,
): AsyncGenerator<string> {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  const onAbort = () => {
    // Unblock a pending read(); resolving it as done lets the loop exit cleanly.
    void reader.cancel().catch(() => {})
  }

  let buffer = ''
  try {
    signal?.addEventListener('abort', onAbort)
    if (signal?.aborted) return

    while (true) {
      if (signal?.aborted) return
      const { done, value } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      buffer = buffer.replace(/\r\n/g, '\n')

      let boundary = buffer.indexOf('\n\n')
      while (boundary !== -1) {
        const raw = buffer.slice(0, boundary)
        buffer = buffer.slice(boundary + 2)
        const data = parseFrame(raw)
        if (data === DONE_SENTINEL) return
        if (data !== null) yield data
        boundary = buffer.indexOf('\n\n')
      }
    }

    // Flush a trailing frame that was not terminated by a blank line. A partial
    // payload is tolerated here and dropped/ignored by the adapter.
    buffer += decoder.decode()
    buffer = buffer.replace(/\r\n/g, '\n')
    if (buffer.trim().length > 0) {
      const data = parseFrame(buffer)
      if (data === DONE_SENTINEL) return
      if (data !== null) yield data
    }
  } catch (err) {
    if (signal?.aborted || isAbortError(err)) return
    throw err
  } finally {
    signal?.removeEventListener('abort', onAbort)
    try {
      reader.releaseLock()
    } catch {
      // The reader may already be released after cancel(); nothing to do.
    }
  }
}
