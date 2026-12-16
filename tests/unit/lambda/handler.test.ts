/**
 * Handler tests run without the Lambda runtime: a fake response stream records
 * metadata and chunks, and a real local HTTP server acts as the provider. That
 * keeps the proxy's actual streaming behaviour under test rather than a mock of
 * it.
 */
import { EventEmitter } from 'node:events'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { afterEach, describe, expect, it } from 'vitest'
import {
  handleProxy,
  type FunctionUrlEvent,
  type ProxyDependencies,
  type ResponseMetadata,
} from '@/lambda/handler'

const PROXY_TOKEN = 'proxy-token-for-tests'

class FakeStream extends EventEmitter {
  readonly chunks: string[] = []
  metadata?: ResponseMetadata
  ended = false

  write(chunk: Uint8Array | string): boolean {
    const text = typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8')
    this.chunks.push(text)
    this.emit('chunk', text)
    return true
  }

  end(): void {
    this.ended = true
  }

  get text(): string {
    return this.chunks.join('')
  }
}

function createDeps(env: Record<string, string | undefined>): ProxyDependencies {
  return {
    fetch: (input, init) => fetch(input, init),
    env: { PROXY_TOKEN, ...env },
    createResponseStream: (raw, metadata) => {
      ;(raw as FakeStream).metadata = metadata
      return raw
    },
  }
}

function makeEvent(
  path: string,
  options: {
    token?: string | null
    method?: string
    body?: unknown
    headers?: Record<string, string>
    query?: string
  } = {},
): FunctionUrlEvent {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...(options.headers ?? {}),
  }
  const token = options.token === undefined ? PROXY_TOKEN : options.token
  if (token && !headers['authorization'] && !headers['x-api-key']) {
    headers['authorization'] = `Bearer ${token}`
  }

  return {
    rawPath: path,
    rawQueryString: options.query ?? '',
    headers,
    body: JSON.stringify(options.body ?? { messages: [{ role: 'user', content: 'hi' }] }),
    isBase64Encoded: false,
    requestContext: { http: { method: options.method ?? 'POST', path } },
  }
}

interface RecordedRequest {
  method: string
  url: string
  headers: IncomingMessage['headers']
  body: string
}

interface TestUpstream {
  url: string
  requests: RecordedRequest[]
  close: () => Promise<void>
}

async function startUpstream(
  handler: (req: IncomingMessage, res: ServerResponse, body: string) => void | Promise<void>,
): Promise<TestUpstream> {
  const requests: RecordedRequest[] = []
  const server = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8')
      requests.push({
        method: req.method ?? '',
        url: req.url ?? '',
        headers: req.headers,
        body,
      })
      void Promise.resolve(handler(req, res, body)).catch(() => {
        if (!res.headersSent) res.writeHead(500)
        res.end()
      })
    })
  })

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Upstream did not bind a port')

  return {
    url: `http://127.0.0.1:${address.port}`,
    requests,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.closeAllConnections?.()
        server.close((err) => (err ? reject(err) : resolve()))
      }),
  }
}

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function waitForChunks(stream: FakeStream, count: number): Promise<void> {
  return new Promise((resolve) => {
    const check = () => {
      if (stream.chunks.length >= count) {
        stream.off('chunk', check)
        resolve()
      }
    }
    stream.on('chunk', check)
    check()
  })
}

const upstreams: TestUpstream[] = []
async function upstream(
  handler: (req: IncomingMessage, res: ServerResponse, body: string) => void | Promise<void>,
): Promise<TestUpstream> {
  const server = await startUpstream(handler)
  upstreams.push(server)
  return server
}

afterEach(async () => {
  await Promise.all(upstreams.splice(0).map((server) => server.close()))
})

describe('LLM proxy handler', () => {
  it('streams the first chunk before the upstream finishes', async () => {
    const release = deferred()
    const provider = await upstream(async (_req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.flushHeaders()
      res.write('data: first\n\n')
      await release.promise
      res.write('data: second\n\n')
      res.end()
    })

    const stream = new FakeStream()
    const proxy = handleProxy(
      makeEvent('/openai/v1/chat/completions'),
      stream,
      createDeps({ OPENAI_API_KEY: 'sk-openai', OPENAI_UPSTREAM: provider.url }),
    )

    await waitForChunks(stream, 1)
    expect(stream.text).toBe('data: first\n\n')
    expect(stream.ended).toBe(false)

    release.resolve()
    await proxy
    expect(stream.text).toContain('data: first\n\n')
    expect(stream.text).toContain('data: second\n\n')
    expect(stream.ended).toBe(true)
  })

  it('rejects a missing proxy token with 401 before contacting upstream', async () => {
    const provider = await upstream((_req, res) => {
      res.end('should not be called')
    })
    const stream = new FakeStream()

    await handleProxy(
      makeEvent('/openai/v1/chat/completions', { token: null }),
      stream,
      createDeps({ OPENAI_API_KEY: 'sk-openai', OPENAI_UPSTREAM: provider.url }),
    )

    expect(stream.metadata?.statusCode).toBe(401)
    expect(stream.metadata?.headers['access-control-allow-origin']).toBe('*')
    expect(JSON.parse(stream.text)).toEqual({ error: expect.any(String) })
    expect(provider.requests).toHaveLength(0)
  })

  it('rejects a wrong proxy token with 401 and does not leak the expected token', async () => {
    const provider = await upstream((_req, res) => {
      res.end('should not be called')
    })
    const stream = new FakeStream()

    await handleProxy(
      makeEvent('/anthropic/v1/messages', { token: 'wrong-token' }),
      stream,
      createDeps({ ANTHROPIC_API_KEY: 'sk-ant', ANTHROPIC_UPSTREAM: provider.url }),
    )

    expect(stream.metadata?.statusCode).toBe(401)
    expect(stream.text).not.toContain(PROXY_TOKEN)
    expect(provider.requests).toHaveLength(0)
  })

  it.each([
    {
      name: 'OpenAI',
      path: '/openai/v1/chat/completions',
      expectedPath: '/v1/chat/completions',
      env: (url: string) => ({ OPENAI_API_KEY: 'sk-openai', OPENAI_UPSTREAM: url }),
    },
    {
      name: 'Anthropic',
      path: '/anthropic/v1/messages',
      expectedPath: '/v1/messages',
      env: (url: string) => ({ ANTHROPIC_API_KEY: 'sk-ant', ANTHROPIC_UPSTREAM: url }),
    },
    {
      name: 'compatible',
      path: '/compat/v1/chat/completions',
      expectedPath: '/v1/chat/completions',
      env: (url: string) => ({
        OPENAI_COMPATIBLE_UPSTREAM: url,
        OPENAI_COMPATIBLE_API_KEY: 'sk-compat',
      }),
    },
  ])('routes $name requests and forwards the body unmodified', async ({ path, expectedPath, env }) => {
    const provider = await upstream((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.end('data: [DONE]\n\n')
    })
    const body = { model: 'test-model', messages: [{ role: 'user', content: 'héllo' }], stream: true }
    const stream = new FakeStream()

    await handleProxy(
      makeEvent(path, { body, query: 'trace=1' }),
      stream,
      createDeps(env(provider.url)),
    )

    expect(stream.metadata?.statusCode).toBe(200)
    expect(provider.requests).toHaveLength(1)
    expect(provider.requests[0]?.url).toBe(`${expectedPath}?trace=1`)
    expect(provider.requests[0]?.body).toBe(JSON.stringify(body))
  })

  it('returns 404 for an unknown path without contacting upstream', async () => {
    const provider = await upstream((_req, res) => {
      res.end('should not be called')
    })
    const stream = new FakeStream()

    await handleProxy(
      makeEvent('/openaiish/v1/chat/completions'),
      stream,
      createDeps({
        OPENAI_API_KEY: 'sk-openai',
        OPENAI_UPSTREAM: provider.url,
        OPENAI_COMPATIBLE_UPSTREAM: provider.url,
      }),
    )

    expect(stream.metadata?.statusCode).toBe(404)
    expect(provider.requests).toHaveLength(0)
  })

  it('strips client credentials and the Anthropic browser header, then injects the server key', async () => {
    const provider = await upstream((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.end('data: [DONE]\n\n')
    })
    const stream = new FakeStream()

    await handleProxy(
      makeEvent('/anthropic/v1/messages', {
        headers: {
          authorization: `Bearer ${PROXY_TOKEN}`,
          'x-api-key': PROXY_TOKEN,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
          cookie: 'session=secret',
        },
      }),
      stream,
      createDeps({ ANTHROPIC_API_KEY: 'sk-ant-secret', ANTHROPIC_UPSTREAM: provider.url }),
    )

    const headers = provider.requests[0]?.headers ?? {}
    expect(headers['x-api-key']).toBe('sk-ant-secret')
    expect(headers['anthropic-version']).toBe('2023-06-01')
    expect(headers['authorization']).toBeUndefined()
    expect(headers['anthropic-dangerous-direct-browser-access']).toBeUndefined()
    expect(headers['cookie']).toBeUndefined()
    expect(JSON.stringify(headers)).not.toContain(PROXY_TOKEN)
  })

  it('injects the OpenAI key and never forwards the client bearer token', async () => {
    const provider = await upstream((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.end('data: [DONE]\n\n')
    })
    const stream = new FakeStream()

    await handleProxy(
      makeEvent('/openai/v1/chat/completions', {
        headers: {
          authorization: `Bearer ${PROXY_TOKEN}`,
          'x-api-key': 'client-key-that-must-not-leak',
          'openai-organization': 'org-123',
        },
      }),
      stream,
      createDeps({ OPENAI_API_KEY: 'sk-openai-secret', OPENAI_UPSTREAM: provider.url }),
    )

    const headers = provider.requests[0]?.headers ?? {}
    expect(headers['authorization']).toBe('Bearer sk-openai-secret')
    expect(headers['x-api-key']).toBeUndefined()
    expect(headers['openai-organization']).toBe('org-123')
    expect(JSON.stringify(headers)).not.toContain(PROXY_TOKEN)
    expect(JSON.stringify(headers)).not.toContain('client-key-that-must-not-leak')
  })

  it('passes an upstream error status and body through with CORS headers', async () => {
    const provider = await upstream((_req, res) => {
      res.writeHead(429, { 'content-type': 'application/json' })
      res.end('{"error":{"message":"rate limited"}}')
    })
    const stream = new FakeStream()

    await handleProxy(
      makeEvent('/openai/v1/chat/completions'),
      stream,
      createDeps({ OPENAI_API_KEY: 'sk-openai', OPENAI_UPSTREAM: provider.url }),
    )

    expect(stream.metadata?.statusCode).toBe(429)
    expect(stream.metadata?.headers['access-control-allow-origin']).toBe('*')
    expect(stream.metadata?.headers['content-type']).toBe('application/json')
    expect(stream.text).toBe('{"error":{"message":"rate limited"}}')
  })

  it('answers preflight without a token and allows the provider headers', async () => {
    const provider = await upstream((_req, res) => {
      res.end('should not be called')
    })
    const stream = new FakeStream()

    await handleProxy(
      makeEvent('/openai/v1/chat/completions', {
        method: 'OPTIONS',
        token: null,
        headers: {
          origin: 'http://localhost:5173',
          'access-control-request-headers': 'authorization, content-type',
        },
      }),
      stream,
      createDeps({ OPENAI_API_KEY: 'sk-openai', OPENAI_UPSTREAM: provider.url }),
    )

    expect(stream.metadata?.statusCode).toBe(204)
    expect(stream.metadata?.headers['access-control-allow-methods']).toBe('POST, OPTIONS')
    expect(stream.metadata?.headers['access-control-allow-headers']).toContain('authorization')
    expect(stream.metadata?.headers['access-control-allow-headers']).toContain('x-api-key')
    expect(stream.ended).toBe(true)
    expect(stream.text).toBe('')
    expect(provider.requests).toHaveLength(0)
  })

  it('aborts the upstream request when the client disconnects', async () => {
    const upstreamClosed = deferred()
    const provider = await upstream(async (_req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.flushHeaders()
      res.write('data: first\n\n')
      res.on('close', () => upstreamClosed.resolve())
      // Keep the response open until the client disconnects.
      await new Promise<void>(() => {})
    })

    const stream = new FakeStream()
    const proxy = handleProxy(
      makeEvent('/openai/v1/chat/completions'),
      stream,
      createDeps({ OPENAI_API_KEY: 'sk-openai', OPENAI_UPSTREAM: provider.url }),
    )

    await waitForChunks(stream, 1)
    stream.emit('close')
    await proxy
    await upstreamClosed.promise

    expect(stream.ended).toBe(true)
  })
})
