/**
 * Hermetic LLM mocks: a worker-local HTTP server for real SSE streaming plus a
 * Playwright route that guarantees no request leaves the machine.
 *
 * Why a local server instead of `route.fulfill`? Playwright buffers fulfilled
 * responses and delivers the whole body in one chunk, so phase transitions,
 * incremental node-chat text and mid-stream aborts could not be observed. The
 * server writes one SSE frame per chunk over a real socket, which the browser
 * reads incrementally through the app's real transport and SSE parser.
 *
 * The route intercepts every request:
 * - the app origin (Vite preview) is continued;
 * - the mock server origin is continued (CORS/OPTIONS are handled by it);
 * - anything else is recorded and fulfilled locally with 503, never fetched.
 *
 * Base URLs seeded into settings point at the mock server
 * (`/openai/v1`, `/anthropic/v1`, `/compat/v1`) so the production bundle talks
 * to it exactly as it would talk to a real provider.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo, Socket } from 'node:net'
import type { Page } from '@playwright/test'

/** Wire format selected by the request path. */
export type ProviderFormat = 'openai' | 'anthropic'

/** One provider request observed by the mock server. */
export interface RecordedRequest {
  method: string
  url: string
  path: string
  headers: Record<string, string>
  /** Parsed JSON body, or the raw string when it was not JSON. */
  body: unknown
  format: ProviderFormat | 'other'
}

/** A named hold point inside a streamed plan. */
export interface Gate {
  /** Resolves once the server has reached the hold point and is waiting. */
  readonly reached: Promise<void>
  /** Let the server continue past this point. */
  release(): void
}

/** A queued provider reply. */
export interface PlanHandle {
  /** Resolves with the request that consumed this plan. */
  readonly request: Promise<RecordedRequest>
  /** Named gates declared via `options.holds`. */
  gate(name: string): Gate
}

export interface StreamOptions {
  /** Force a wire format; by default it is derived from the request path. */
  format?: ProviderFormat
  /** Pause before sending each chunk (ms). */
  delayMs?: number
  /**
   * Named hold points, mapping a gate name to the chunk index to pause before.
   * `chunks.length` pauses before the terminal frame.
   */
  holds?: Record<string, number>
  /** Destroy the socket after sending this chunk (simulates a dropped stream). */
  destroyAfterChunk?: number
  /** Finish reason sent in the terminal frame. */
  finishReason?: string
}

export interface TextOptions extends StreamOptions {
  /** Split a long string into chunks of this size instead of one chunk. */
  chunkSize?: number
}

export interface HttpOptions {
  contentType?: string
}

export interface MockServer {
  readonly origin: string
  readonly baseUrls: {
    readonly openai: string
    readonly anthropic: string
    readonly compat: string
  }
  /** Queue a streamed reply. Chunks are written as separate SSE frames. */
  stream(chunks: string | string[], options?: TextOptions): PlanHandle
  /** Queue a single-chunk streamed reply containing `text`. */
  text(text: string, options?: StreamOptions): PlanHandle
  /** Queue a non-2xx HTTP response (provider error). */
  http(status: number, body?: string, options?: HttpOptions): PlanHandle
  /** Queue an immediate connection drop (network failure). */
  network(): PlanHandle
  /** Queue a stream that drops the connection after some chunks. */
  abortMidStream(chunks: string | string[], options?: TextOptions): PlanHandle
  /** Requests received by the mock server, in arrival order (POSTs only). */
  readonly requests: RecordedRequest[]
  /** External URLs blocked by the Playwright route; always expected to be empty. */
  readonly externalRequests: string[]
  /** Wait until at least `count` provider requests have been recorded. */
  waitForRequests(count: number): Promise<RecordedRequest[]>
  /** Release every gate and stop the server. */
  close(): Promise<void>
}

interface Deferred<T> {
  promise: Promise<T>
  resolve(value: T): void
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

class DeferredGate implements Gate {
  readonly reached: Promise<void>
  private resolveReached!: () => void
  private readonly released: Promise<void>
  private resolveReleased!: () => void
  private isReleased = false
  private isReached = false

  constructor() {
    this.reached = new Promise<void>((resolve) => {
      this.resolveReached = resolve
    })
    this.released = new Promise<void>((resolve) => {
      this.resolveReleased = resolve
    })
  }

  markReached(): void {
    if (this.isReached) return
    this.isReached = true
    this.resolveReached()
  }

  release(): void {
    if (this.isReleased) return
    this.isReleased = true
    this.resolveReleased()
  }

  get releasedPromise(): Promise<void> {
    return this.released
  }
}

interface StreamPlan {
  kind: 'stream'
  chunks: string[]
  options: StreamOptions
  request: Deferred<RecordedRequest>
  gatesByName: Map<string, DeferredGate>
  gatesByIndex: Map<number, DeferredGate[]>
}

interface HttpPlan {
  kind: 'http'
  status: number
  body: string
  contentType: string
  request: Deferred<RecordedRequest>
}

interface NetworkPlan {
  kind: 'network'
  request: Deferred<RecordedRequest>
}

type Plan = StreamPlan | HttpPlan | NetworkPlan

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Split text into fixed-size chunks (last chunk may be shorter). */
export function chunkText(text: string, size = 120): string[] {
  if (size <= 0 || text.length <= size) return [text]
  const chunks: string[] = []
  for (let offset = 0; offset < text.length; offset += size) {
    chunks.push(text.slice(offset, offset + size))
  }
  return chunks
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    const parts: Buffer[] = []
    req.on('data', (part: Buffer) => parts.push(part))
    req.on('end', () => resolve(Buffer.concat(parts).toString('utf8')))
    req.on('error', () => resolve(Buffer.concat(parts).toString('utf8')))
  })
}

function formatForPath(path: string): ProviderFormat | 'other' {
  if (path.endsWith('/messages')) return 'anthropic'
  if (path.endsWith('/chat/completions')) return 'openai'
  return 'other'
}

function corsHeaders(): Record<string, string> {
  return {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers':
      'content-type, authorization, x-api-key, anthropic-version, anthropic-dangerous-direct-browser-access',
    'access-control-max-age': '600',
  }
}

function openAIChunk(text: string): string {
  return `data: ${JSON.stringify({
    id: 'chatcmpl-e2e',
    object: 'chat.completion.chunk',
    choices: [{ index: 0, delta: { content: text }, finish_reason: null }],
  })}\n\n`
}

function openAIFinish(reason: string): string {
  return (
    `data: ${JSON.stringify({
      id: 'chatcmpl-e2e',
      object: 'chat.completion.chunk',
      choices: [{ index: 0, delta: {}, finish_reason: reason }],
    })}\n\n` + 'data: [DONE]\n\n'
  )
}

function anthropicChunk(text: string): string {
  return `data: ${JSON.stringify({
    type: 'content_block_delta',
    index: 0,
    delta: { type: 'text_delta', text },
  })}\n\n`
}

function anthropicFinish(reason: string): string {
  const stopReason =
    reason === 'stop' || reason === 'end_turn' || reason === 'stop_sequence'
      ? 'end_turn'
      : reason === 'length'
        ? 'max_tokens'
        : 'end_turn'
  return (
    `data: ${JSON.stringify({
      type: 'message_delta',
      delta: { stop_reason: stopReason },
    })}\n\n` +
    `data: ${JSON.stringify({ type: 'message_stop' })}\n\n`
  )
}

/** Start the mock server and install the hermetic route on `page`. */
export async function createMock(page: Page, appBaseUrl: string): Promise<MockServer> {
  const queue: Plan[] = []
  const requests: RecordedRequest[] = []
  const externalRequests: string[] = []
  const allGates = new Set<DeferredGate>()
  const waiters: Array<{ count: number; resolve: (requests: RecordedRequest[]) => void }> = []
  const sockets = new Set<Socket>()

  function makeHandle(
    request: Deferred<RecordedRequest>,
    gatesByName: Map<string, DeferredGate>,
  ): PlanHandle {
    return {
      request: request.promise,
      gate(name: string): Gate {
        const gate = gatesByName.get(name)
        if (!gate) {
          throw new Error(
            `No gate named "${name}" in this mock plan. Declare it via options.holds.`,
          )
        }
        return gate
      },
    }
  }

  async function handleStream(
    res: ServerResponse,
    plan: StreamPlan,
    format: ProviderFormat,
    closed: Promise<void>,
  ): Promise<void> {
    res.writeHead(200, {
      ...corsHeaders(),
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    })
    res.flushHeaders()

    const delayMs = plan.options.delayMs ?? 8
    let destroy = false

    /** Mark the gate reached, then wait for release or for the client to abort. */
    const waitAtGate = async (gate: DeferredGate): Promise<boolean> => {
      gate.markReached()
      await Promise.race([gate.releasedPromise, closed])
      return !res.destroyed
    }

    for (let index = 0; index <= plan.chunks.length; index += 1) {
      for (const gate of plan.gatesByIndex.get(index) ?? []) {
        if (!(await waitAtGate(gate))) {
          destroy = true
          break
        }
      }
      if (destroy || res.destroyed) break

      if (index === plan.chunks.length) {
        const finishReason =
          plan.options.finishReason ?? (format === 'anthropic' ? 'end_turn' : 'stop')
        const terminal =
          format === 'anthropic'
            ? anthropicFinish(finishReason)
            : openAIFinish(finishReason)
        try {
          res.write(terminal)
        } catch {
          // The client may have aborted between checks.
        }
        break
      }

      const chunk = plan.chunks[index]
      const frame = format === 'anthropic' ? anthropicChunk(chunk) : openAIChunk(chunk)
      const shouldDestroy = plan.options.destroyAfterChunk === index
      try {
        if (shouldDestroy) {
          // Let the current frame reach the browser before dropping the socket,
          // otherwise the accumulated partial text is lost with the buffer.
          await new Promise<void>((resolve) => res.write(frame, () => resolve()))
        } else {
          res.write(frame)
        }
      } catch {
        destroy = true
        break
      }

      if (shouldDestroy) {
        await sleep(30)
        destroy = true
        break
      }

      if (delayMs > 0 && index < plan.chunks.length - 1) {
        await Promise.race([sleep(delayMs), closed])
      }
      if (res.destroyed) {
        destroy = true
        break
      }
    }

    if (destroy) {
      if (!res.destroyed) res.destroy()
      return
    }
    if (!res.writableEnded && !res.destroyed) {
      try {
        res.end()
      } catch {
        // Already gone.
      }
    }
  }

  async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    req.on('error', () => {})
    res.on('error', () => {})

    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders())
      res.end()
      return
    }

    if (req.method !== 'POST') {
      res.writeHead(405, { ...corsHeaders(), 'content-type': 'text/plain; charset=utf-8' })
      res.end('Only POST is supported by the E2E mock server')
      return
    }

    const rawBody = await readBody(req)
    let body: unknown = rawBody
    try {
      body = JSON.parse(rawBody)
    } catch {
      // Keep the raw text; provider bodies are JSON but tests never rely on it.
    }

    const path = new URL(req.url ?? '/', 'http://127.0.0.1').pathname
    const format = formatForPath(path)
    const recorded: RecordedRequest = {
      method: 'POST',
      url: `http://127.0.0.1${path}`,
      path,
      headers: Object.fromEntries(
        Object.entries(req.headers).map(([key, value]) => [
          key.toLowerCase(),
          Array.isArray(value) ? value.join(', ') : (value ?? ''),
        ]),
      ),
      body,
      format,
    }
    requests.push(recorded)
    for (let index = waiters.length - 1; index >= 0; index -= 1) {
      const waiter = waiters[index]
      if (requests.length >= waiter.count) {
        waiters.splice(index, 1)
        waiter.resolve([...requests])
      }
    }

    const plan = queue.shift()
    if (!plan) {
      res.writeHead(500, { ...corsHeaders(), 'content-type': 'text/plain; charset=utf-8' })
      res.end(`No E2E mock plan queued for ${path}`)
      return
    }
    plan.request.resolve(recorded)

    if (plan.kind === 'network') {
      // Open the SSE response, then drop the socket without a body. The fetch
      // resolves but the body read rejects, which the app maps to `network`
      // (destroying before any headers instead surfaces as a provider error).
      res.writeHead(200, {
        ...corsHeaders(),
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
      })
      res.flushHeaders()
      await sleep(30)
      req.socket.destroy()
      return
    }

    if (plan.kind === 'http') {
      res.writeHead(plan.status, {
        ...corsHeaders(),
        'content-type': plan.contentType,
      })
      res.end(plan.body)
      return
    }

    const resolvedFormat: ProviderFormat =
      plan.options.format ?? (format === 'anthropic' ? 'anthropic' : 'openai')
    const closed = new Promise<void>((resolve) => {
      res.once('close', () => resolve())
    })
    await handleStream(res, plan, resolvedFormat, closed)
  }

  const server = createServer((req, res) => {
    void handleRequest(req, res).catch(() => {
      if (!res.headersSent) {
        try {
          res.writeHead(500, { ...corsHeaders(), 'content-type': 'text/plain; charset=utf-8' })
        } catch {
          // Ignore.
        }
      }
      try {
        res.end('E2E mock server error')
      } catch {
        // Ignore.
      }
    })
  })
  server.on('connection', (socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
  })

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => resolve())
  })
  const address = server.address() as AddressInfo
  const origin = `http://127.0.0.1:${address.port}`

  const appOrigin = new URL(appBaseUrl).origin
  await page.route('**/*', async (route) => {
    const url = route.request().url()
    let parsed: URL
    try {
      parsed = new URL(url)
    } catch {
      await route.abort().catch(() => {})
      return
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      await route.continue().catch(() => {})
      return
    }

    if (parsed.origin === origin || parsed.origin === appOrigin) {
      await route.continue().catch(() => {})
      return
    }

    externalRequests.push(url)
    await route
      .fulfill({
        status: 503,
        contentType: 'text/plain; charset=utf-8',
        headers: { 'access-control-allow-origin': '*' },
        body: 'External request blocked by the hermetic E2E route.',
      })
      .catch(() => {})
  })

  function createStreamPlan(
    chunks: string | string[],
    options: TextOptions,
  ): StreamPlan {
    const list = Array.isArray(chunks)
      ? chunks
      : chunkText(chunks, options.chunkSize ?? 120)
    const gatesByName = new Map<string, DeferredGate>()
    const gatesByIndex = new Map<number, DeferredGate[]>()
    for (const [name, index] of Object.entries(options.holds ?? {})) {
      const gate = new DeferredGate()
      gatesByName.set(name, gate)
      allGates.add(gate)
      const at = gatesByIndex.get(index) ?? []
      at.push(gate)
      gatesByIndex.set(index, at)
    }
    return {
      kind: 'stream',
      chunks: list,
      options,
      request: deferred<RecordedRequest>(),
      gatesByName,
      gatesByIndex,
    }
  }

  const mock: MockServer = {
    origin,
    baseUrls: {
      openai: `${origin}/openai/v1`,
      anthropic: `${origin}/anthropic/v1`,
      compat: `${origin}/compat/v1`,
    },
    requests,
    externalRequests,
    stream(chunks, options = {}): PlanHandle {
      const plan = createStreamPlan(chunks, options)
      queue.push(plan)
      return makeHandle(plan.request, plan.gatesByName)
    },
    text(text, options = {}): PlanHandle {
      return this.stream([text], options)
    },
    http(status, body = '', options = {}): PlanHandle {
      const plan: HttpPlan = {
        kind: 'http',
        status,
        body,
        contentType: options.contentType ?? 'text/plain; charset=utf-8',
        request: deferred<RecordedRequest>(),
      }
      queue.push(plan)
      return makeHandle(plan.request, new Map())
    },
    network(): PlanHandle {
      const plan: NetworkPlan = {
        kind: 'network',
        request: deferred<RecordedRequest>(),
      }
      queue.push(plan)
      return makeHandle(plan.request, new Map())
    },
    abortMidStream(chunks, options = {}): PlanHandle {
      const list = Array.isArray(chunks)
        ? chunks
        : chunkText(chunks, options.chunkSize ?? 120)
      const destroyAfterChunk =
        options.destroyAfterChunk ?? Math.max(0, list.length - 1)
      return this.stream(list, { ...options, destroyAfterChunk })
    },
    waitForRequests(count: number): Promise<RecordedRequest[]> {
      if (requests.length >= count) return Promise.resolve([...requests])
      return new Promise((resolve) => {
        waiters.push({ count, resolve })
      })
    },
    async close(): Promise<void> {
      for (const gate of allGates) gate.release()
      for (const socket of sockets) socket.destroy()
      await new Promise<void>((resolve) => {
        server.close(() => resolve())
      })
      await page.unroute('**/*').catch(() => {})
    },
  }

  return mock
}
