import { afterEach, describe, expect, it, vi } from 'vitest'
import { describeProviderFailure } from '@/services/llm/error-hints'
import { validateProviderConfig } from '@/services/llm/validate'

function sseResponse(frames: string[], status = 200): Response {
  const body = frames.map((frame) => `data: ${frame}\n\n`).join('')
  return new Response(body, { status, headers: { 'content-type': 'text/event-stream' } })
}

interface ControllableStream {
  response: Response
  push: (chunk: string) => void
}

/** An SSE response whose body stays open so a test can drive it by hand. */
function openStreamResponse(): ControllableStream {
  const encoder = new TextEncoder()
  let controller!: ReadableStreamDefaultController<Uint8Array>
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c
    },
  })
  return {
    response: new Response(body, {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    }),
    push: (chunk) => controller.enqueue(encoder.encode(chunk)),
  }
}

const successFrame = '{"choices":[{"delta":{"content":"OK"}}]}'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('validateProviderConfig', () => {
  it('reports the resolved model and latency on the first delta', async () => {
    const fetchMock = vi.fn(async () =>
      sseResponse([successFrame, '{"choices":[{"delta":{},"finish_reason":"stop"}]}', '[DONE]']),
    )
    vi.stubGlobal('fetch', fetchMock)

    const result = await validateProviderConfig({
      providerId: 'openai-compatible',
      config: { model: 'llama3.1', baseUrl: 'http://localhost:11434/v1' },
    })

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.model).toBe('llama3.1')
      expect(result.latencyMs).toBeGreaterThanOrEqual(0)
    }

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    const body = JSON.parse(init.body as string)
    expect(body.stream).toBe(true)
    expect(body.max_tokens).toBe(8)
    expect(body.temperature).toBe(0)
    expect(body.messages).toEqual([{ role: 'user', content: 'Reply with OK.' }])
  })

  it('resolves as soon as the first delta arrives, without waiting for the body to close', async () => {
    const body = openStreamResponse()
    vi.stubGlobal('fetch', vi.fn(async () => body.response))

    const promise = validateProviderConfig({
      providerId: 'openai-compatible',
      config: { model: 'llama3' },
    })
    body.push(`data: ${successFrame}\n\n`)

    const result = await promise
    expect(result.ok).toBe(true)
  })

  it('fails fast with a missing-key hint and makes no request', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const result = await validateProviderConfig({
      providerId: 'openai',
      config: { apiKey: '   ' },
    })

    expect(fetchMock).not.toHaveBeenCalled()
    expect(result).toMatchObject({ ok: false, code: 'auth' })
    if (!result.ok) {
      expect(describeProviderFailure(result).kind).toBe('missing-key')
    }
  })

  it('maps a 401 to an auth failure with the provider body', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{"error":"invalid api key"}', { status: 401 })),
    )

    const result = await validateProviderConfig({
      providerId: 'openai',
      config: { apiKey: 'sk-wrong' },
    })

    expect(result).toMatchObject({ ok: false, code: 'auth', status: 401 })
    if (!result.ok) {
      expect(result.detail).toContain('invalid api key')
      expect(describeProviderFailure(result).kind).toBe('auth')
    }
  })

  it('classifies a 404 that mentions the model as a model failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response('{"error":{"code":"model_not_found"}}', { status: 404 }),
      ),
    )

    const result = await validateProviderConfig({
      providerId: 'openai-compatible',
      config: { model: 'does-not-exist' },
    })

    expect(result).toMatchObject({ ok: false, status: 404 })
    if (!result.ok) {
      expect(describeProviderFailure(result).kind).toBe('model')
    }
  })

  it('normalizes a fetch TypeError to a network failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      }),
    )

    const result = await validateProviderConfig({
      providerId: 'openai-compatible',
      config: {},
    })

    expect(result).toMatchObject({ ok: false, code: 'network' })
    if (!result.ok) {
      expect(describeProviderFailure(result).kind).toBe('network')
    }
  })

  it('reports its own timeout instead of waiting for the transport budget', async () => {
    vi.useFakeTimers()
    const body = openStreamResponse()
    vi.stubGlobal('fetch', vi.fn(async () => body.response))

    const promise = validateProviderConfig({
      providerId: 'openai-compatible',
      config: {},
      timeoutMs: 50,
    })
    await vi.advanceTimersByTimeAsync(50)
    const result = await promise

    expect(result).toMatchObject({ ok: false, code: 'network', timedOut: true })
    if (!result.ok) {
      expect(describeProviderFailure(result).kind).toBe('timeout')
    }
  })

  it('reports a caller abort as aborted, not as a failure', async () => {
    const body = openStreamResponse()
    vi.stubGlobal('fetch', vi.fn(async () => body.response))
    const controller = new AbortController()

    const promise = validateProviderConfig({
      providerId: 'openai-compatible',
      config: {},
      signal: controller.signal,
    })
    controller.abort()
    const result = await promise

    expect(result).toMatchObject({ ok: false, aborted: true })
  })

  it('validates a keyless local endpoint', async () => {
    const fetchMock = vi.fn(async () => sseResponse([successFrame, '[DONE]']))
    vi.stubGlobal('fetch', fetchMock)

    const result = await validateProviderConfig({
      providerId: 'openai-compatible',
      config: { baseUrl: 'http://localhost:1234/v1', model: 'lmstudio' },
    })

    expect(result.ok).toBe(true)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('http://localhost:1234/v1/chat/completions')
    expect((init.headers as Record<string, string>)['authorization']).toBeUndefined()
  })

  it('returns a bad_request failure for an unknown provider id', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const result = await validateProviderConfig({
      providerId: 'not-a-provider',
      config: {},
    })

    expect(fetchMock).not.toHaveBeenCalled()
    expect(result).toMatchObject({ ok: false, code: 'bad_request' })
  })
})
