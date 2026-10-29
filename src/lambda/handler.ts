/**
 * Transparent SSE proxy for the LLM providers.
 *
 * The browser keeps speaking the vendor wire format to a URL that happens to be
 * ours: `/openai/v1/*`, `/anthropic/v1/*` and `/compat/v1/*` are forwarded to
 * the matching upstream with the server-side credential injected. Nothing about
 * the request or response body is rewritten, so the existing adapters, streaming
 * engine and renderer work unchanged.
 *
 * The handler is split in two:
 * - `handleProxy` owns the HTTP logic and takes every boundary (fetch, env,
 *   response-stream factory) as a dependency, so it runs in plain Node under
 *   Vitest without the Lambda runtime;
 * - `handler` is the Lambda entry point, wrapped with `streamifyResponse` when
 *   the runtime provides it.
 *
 * Streaming is deliberate: chunks are written as they arrive, never buffered
 * until the upstream finishes.
 */
import {
  applyUpstreamAuth,
  buildUpstreamUrl,
  corsHeaders,
  extractProxyToken,
  isValidProxyToken,
  normalizeHeaders,
  resolveRoute,
  type ProxyEnv,
} from './upstream'

/** The subset of the Function URL (payload v2) event the proxy needs. */
export interface FunctionUrlEvent {
  rawPath?: string
  rawQueryString?: string
  headers?: Record<string, string | undefined>
  body?: string
  isBase64Encoded?: boolean
  httpMethod?: string
  requestContext?: { http?: { method?: string; path?: string } }
}

/**
 * Minimal structural writable used by both the Lambda response stream and the
 * local harness. Declared here instead of importing `@types/aws-lambda`.
 */
export interface RawResponseStream {
  write(chunk: Uint8Array | string): boolean | void
  end(): void
  on?(event: string, listener: (...args: unknown[]) => void): unknown
  once?(event: string, listener: (...args: unknown[]) => void): unknown
  removeListener?(event: string, listener: (...args: unknown[]) => void): unknown
}

export interface ResponseMetadata {
  statusCode: number
  headers: Record<string, string>
}

/** Applies status and headers before the first body chunk is written. */
export type ResponseStreamFactory = (
  raw: RawResponseStream,
  metadata: ResponseMetadata,
) => RawResponseStream

export interface ProxyDependencies {
  fetch: typeof fetch
  env: ProxyEnv
  createResponseStream: ResponseStreamFactory
  /** Optional diagnostics sink; must never receive a credential. */
  log?: (message: string) => void
}

function eventPath(event: FunctionUrlEvent): string {
  return event.rawPath ?? event.requestContext?.http?.path ?? '/'
}

function eventMethod(event: FunctionUrlEvent): string {
  const method = event.requestContext?.http?.method ?? event.httpMethod ?? 'POST'
  return method.toUpperCase()
}

/** Forward the body byte-for-byte: decode base64 when the runtime encoded it. */
function decodeBody(event: FunctionUrlEvent): BodyInit | undefined {
  if (event.body === undefined) return undefined
  if (!event.isBase64Encoded) return event.body
  // Buffer is a Uint8Array at runtime; the cast bridges the DOM `BodyInit`
  // generic (ArrayBufferView<ArrayBuffer>) and Node's Buffer type.
  return Buffer.from(event.body, 'base64') as unknown as BodyInit
}

/**
 * Write one chunk and respect backpressure when the stream exposes it. Resolves
 * on `drain`, or when the stream closes/errors (the abort listener then stops
 * the upstream read).
 */
function writeChunk(stream: RawResponseStream, chunk: Uint8Array): Promise<void> {
  const accepted = stream.write(chunk)
  if (accepted !== false || typeof stream.once !== 'function') return Promise.resolve()

  return new Promise<void>((resolve) => {
    const done = () => {
      stream.removeListener?.('drain', done)
      stream.removeListener?.('close', done)
      stream.removeListener?.('error', done)
      resolve()
    }
    stream.once?.('drain', done)
    stream.once?.('close', done)
    stream.once?.('error', done)
  })
}

function endStream(stream: RawResponseStream): void {
  try {
    stream.end()
  } catch {
    // The client may already have gone; there is nothing left to end.
  }
}

async function respond(
  raw: RawResponseStream,
  deps: ProxyDependencies,
  statusCode: number,
  headers: Record<string, string>,
  body?: string,
): Promise<void> {
  const stream = deps.createResponseStream(raw, { statusCode, headers })
  if (body && body.length > 0) {
    try {
      await writeChunk(stream, new TextEncoder().encode(body))
    } catch {
      // Client gone before reading the error; ending is still correct.
    }
  }
  endStream(stream)
}

function respondJson(
  raw: RawResponseStream,
  deps: ProxyDependencies,
  statusCode: number,
  error: string,
  extraHeaders: Record<string, string> = {},
): Promise<void> {
  return respond(raw, deps, statusCode, {
    ...corsHeaders(deps.env),
    'content-type': 'application/json',
    ...extraHeaders,
  }, JSON.stringify({ error }))
}

/**
 * Handle one Function URL event. Resolves when the response stream has ended.
 *
 * Status and headers are applied before the body, including for upstream
 * non-2xx responses, so the browser can map 401/429 through the existing
 * `mapHttpResponse` path. Every response carries CORS headers.
 */
export async function handleProxy(
  event: FunctionUrlEvent,
  rawStream: RawResponseStream,
  deps: ProxyDependencies,
): Promise<void> {
  const env = deps.env
  const headers = normalizeHeaders(event.headers)
  const method = eventMethod(event)
  const path = eventPath(event)

  // Preflight carries no token by design, so it is answered before auth.
  if (method === 'OPTIONS') {
    await respond(rawStream, deps, 204, corsHeaders(env))
    return
  }

  if (method !== 'POST') {
    await respondJson(rawStream, deps, 405, 'Method not allowed', { allow: 'POST, OPTIONS' })
    return
  }

  if (!isValidProxyToken(extractProxyToken(headers), env.PROXY_TOKEN?.trim())) {
    // No upstream call on a rejected token.
    await respondJson(rawStream, deps, 401, 'Invalid or missing proxy token')
    return
  }

  const route = resolveRoute(path)
  if (!route) {
    await respondJson(rawStream, deps, 404, 'Not found')
    return
  }

  const upstreamUrl = buildUpstreamUrl(route, path, event.rawQueryString ?? '', env)
  if (!upstreamUrl) {
    await respondJson(rawStream, deps, 500, 'Proxy upstream is not configured')
    return
  }

  const auth = applyUpstreamAuth(route, headers, env)
  if (!auth.ok || !auth.headers) {
    await respondJson(rawStream, deps, 500, auth.message ?? 'Proxy provider is not configured')
    return
  }

  const controller = new AbortController()
  const abortUpstream = () => controller.abort()
  // A client disconnect (Stop button) closes the response stream; abort the
  // upstream fetch so no half-open connection is left behind.
  rawStream.on?.('close', abortUpstream)
  rawStream.on?.('error', abortUpstream)

  const cleanup = () => {
    rawStream.removeListener?.('close', abortUpstream)
    rawStream.removeListener?.('error', abortUpstream)
  }

  let upstream: Response
  try {
    upstream = await deps.fetch(upstreamUrl, {
      method,
      headers: auth.headers,
      body: decodeBody(event),
      signal: controller.signal,
    })
  } catch (err) {
    cleanup()
    if (controller.signal.aborted) {
      endStream(rawStream)
      return
    }
    deps.log?.(
      `Upstream request failed: ${err instanceof Error ? err.message : 'unknown error'}`,
    )
    await respondJson(rawStream, deps, 502, 'Upstream request failed')
    return
  }

  const contentType =
    upstream.headers.get('content-type') ??
    (upstream.ok ? 'text/event-stream' : 'application/json')
  const stream = deps.createResponseStream(rawStream, {
    statusCode: upstream.status,
    headers: {
      ...corsHeaders(env),
      'content-type': contentType,
      'cache-control': 'no-cache, no-transform',
      'x-accel-buffering': 'no',
    },
  })

  try {
    if (upstream.body) {
      const reader = upstream.body.getReader()
      try {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          if (value && value.byteLength > 0) await writeChunk(stream, value)
        }
      } finally {
        reader.releaseLock?.()
      }
    }
  } catch (err) {
    // A write failure means the client is gone; a read failure may mean either
    // side broke. Abort in both cases so the upstream fetch cannot linger.
    const wasAborted = controller.signal.aborted
    controller.abort()
    if (!wasAborted) {
      deps.log?.(
        `Proxy stream failed: ${err instanceof Error ? err.message : 'unknown error'}`,
      )
    }
  } finally {
    cleanup()
    endStream(stream)
  }
}

/** The global object Lambda's Node runtime adds for response streaming. */
interface AwsLambdaRuntime {
  streamifyResponse: (
    handler: (
      event: FunctionUrlEvent,
      responseStream: RawResponseStream,
      context: unknown,
    ) => Promise<void>,
  ) => unknown
  HttpResponseStream: {
    from(raw: RawResponseStream, metadata: ResponseMetadata): RawResponseStream
  }
}

const lambdaRuntime = (globalThis as { awslambda?: AwsLambdaRuntime }).awslambda

/**
 * Lambda entry point. Outside the Lambda runtime (tests import `handleProxy`)
 * this only throws if invoked, so the module stays importable in plain Node.
 */
export const handler: unknown = lambdaRuntime
  ? lambdaRuntime.streamifyResponse(async (event, responseStream) => {
      await handleProxy(event, responseStream, {
        fetch: (input, init) => globalThis.fetch(input, init),
        env: process.env,
        createResponseStream: (raw, metadata) =>
          lambdaRuntime.HttpResponseStream.from(raw, metadata),
      })
    })
  : async () => {
      throw new Error('The Lambda proxy handler can only run inside the AWS Lambda runtime')
    }
