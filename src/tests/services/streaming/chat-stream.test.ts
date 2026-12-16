import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProviderError, type ChatRequest, type ProviderConfig } from '@/services/llm/types'
import {
  createChatStream,
  toErrorCode,
  type ChatStreamState,
  type FrameScheduler,
} from '@/services/streaming/chat-stream'

const request: ChatRequest = { messages: [{ role: 'user', content: 'hi' }] }

function sseResponse(frames: string[], status = 200): Response {
  const body = frames.map((frame) => `data: ${frame}\n\n`).join('')
  return new Response(body, { status, headers: { 'content-type': 'text/event-stream' } })
}

interface ControllableStream {
  response: Response
  push: (chunk: string) => void
  close: () => void
  fail: (err: unknown) => void
}

/** An SSE response whose body stays open so tests can drive frames by hand. */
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
    close: () => controller.close(),
    fail: (err) => controller.error(err),
  }
}

/** A scheduler that flushes synchronously, so every flush is observable inline. */
const syncScheduler: FrameScheduler = (callback) => callback()

/** A fake frame scheduler whose flushes are driven explicitly by the test. */
function manualScheduler(): {
  scheduler: FrameScheduler
  flush: () => void
  pending: () => number
} {
  const queue: Array<() => void> = []
  return {
    scheduler: (callback) => {
      queue.push(callback)
    },
    flush: () => {
      for (const callback of queue.splice(0, queue.length)) callback()
    },
    pending: () => queue.length,
  }
}

/** Let pending microtasks (stream reads) settle. */
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

afterEach(() => vi.unstubAllGlobals())

interface ProviderCase {
  id: string
  config: ProviderConfig
  textFrame: string
  finishFrame: string
}

const providerCases: ProviderCase[] = [
  {
    id: 'openai',
    config: { apiKey: 'sk-test', model: 'gpt-4o-mini' },
    textFrame: '{"choices":[{"delta":{"content":"Hi"}}]}',
    finishFrame: '{"choices":[{"delta":{},"finish_reason":"stop"}]}',
  },
  {
    id: 'anthropic',
    config: { apiKey: 'sk-ant-test', model: 'claude-3-5-sonnet-latest' },
    textFrame: '{"type":"content_block_delta","delta":{"type":"text_delta","text":"Hi"}}',
    finishFrame: '{"type":"message_stop"}',
  },
  {
    id: 'openai-compatible',
    config: { model: 'llama3', baseUrl: 'http://localhost:11434/v1' },
    textFrame: '{"choices":[{"delta":{"content":"Hi"}}]}',
    finishFrame: '{"choices":[{"delta":{},"finish_reason":"stop"}]}',
  },
]

describe('createChatStream — provider-agnostic happy path', () => {
  it.each(providerCases)(
    'flushes the first delta before the stream completes ($id)',
    async ({ id, config, textFrame, finishFrame }) => {
      vi.stubGlobal('fetch', vi.fn(async () => sseResponse([textFrame, finishFrame, '[DONE]'])))

      const states: ChatStreamState[] = []
      const stream = createChatStream({
        providerId: id,
        config,
        request,
        scheduler: syncScheduler,
        onUpdate: (state) => states.push(state),
      })

      const final = await stream.start()
      expect(final.status).toBe('done')
      expect(final.text).toBe('Hi')

      const firstText = states.findIndex((s) => s.status === 'streaming' && s.text === 'Hi')
      const done = states.findIndex((s) => s.status === 'done')
      expect(firstText).toBeGreaterThanOrEqual(0)
      expect(firstText).toBeLessThan(done)
    },
  )
})

describe('createChatStream — coalescing', () => {
  it('flushes many deltas within one frame exactly once', async () => {
    const body = openStreamResponse()
    vi.stubGlobal('fetch', vi.fn(async () => body.response))

    const frames = manualScheduler()
    const states: ChatStreamState[] = []
    const stream = createChatStream({
      providerId: 'openai',
      config: { apiKey: 'k', model: 'm' },
      request,
      scheduler: frames.scheduler,
      onUpdate: (state) => states.push(state),
    })

    const done = stream.start()

    body.push('data: {"choices":[{"delta":{"content":"a"}}]}\n\n')
    body.push('data: {"choices":[{"delta":{"content":"b"}}]}\n\n')
    body.push('data: {"choices":[{"delta":{"content":"c"}}]}\n\n')
    await tick()

    // The start flush and the three deltas coalesce into a single pending flush.
    expect(frames.pending()).toBe(1)
    frames.flush()
    expect(states.filter((s) => s.status === 'streaming')).toEqual([
      { status: 'streaming', text: 'abc' },
    ])

    // A later frame re-arms exactly one more flush.
    body.push('data: {"choices":[{"delta":{"content":"d"}}]}\n\n')
    await tick()
    expect(frames.pending()).toBe(1)
    frames.flush()
    expect(states.filter((s) => s.status === 'streaming')).toEqual([
      { status: 'streaming', text: 'abc' },
      { status: 'streaming', text: 'abcd' },
    ])

    body.push('data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n')
    body.close()

    const final = await done
    expect(final).toMatchObject({ status: 'done', text: 'abcd', stopReason: 'stop' })
  })
})

describe('createChatStream — abort', () => {
  it('keeps the partial text and ends stopped, not error', async () => {
    const body = openStreamResponse()
    vi.stubGlobal('fetch', vi.fn(async () => body.response))

    const frames = manualScheduler()
    const states: ChatStreamState[] = []
    const stream = createChatStream({
      providerId: 'openai',
      config: { apiKey: 'k', model: 'm' },
      request,
      scheduler: frames.scheduler,
      onUpdate: (state) => states.push(state),
    })

    const done = stream.start()
    body.push('data: {"choices":[{"delta":{"content":"partial"}}]}\n\n')
    await tick()
    frames.flush()
    expect(stream.getState().text).toBe('partial')

    stream.abort()
    const final = await done

    expect(final.status).toBe('stopped')
    expect(final.text).toBe('partial')
    expect(final.error).toBeUndefined()
    expect(states.some((s) => s.status === 'error')).toBe(false)
  })

  it('ends stopped immediately for an already-aborted signal, without a network call', async () => {
    const fetchMock = vi.fn(async () => sseResponse(['[DONE]']))
    vi.stubGlobal('fetch', fetchMock)

    const controller = new AbortController()
    controller.abort()

    const states: ChatStreamState[] = []
    const stream = createChatStream({
      providerId: 'openai',
      config: { apiKey: 'k', model: 'm' },
      request,
      signal: controller.signal,
      scheduler: syncScheduler,
      onUpdate: (state) => states.push(state),
    })

    const final = await stream.start()
    expect(final).toEqual({ status: 'stopped', text: '' })
    expect(states.at(-1)).toEqual({ status: 'stopped', text: '' })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('createChatStream — error mapping', () => {
  it.each([
    [401, 'check your api key', 'auth'],
    [429, 'rate limited', 'rate_limit'],
    [400, 'rejected', 'bad_request'],
    [500, 'provider returned an error', 'provider'],
  ])('maps HTTP %i to a plain-language message and code', async (status, needle, code) => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('boom', { status })))

    const stream = createChatStream({
      providerId: 'openai',
      config: { apiKey: 'k', model: 'm' },
      request,
      scheduler: syncScheduler,
    })

    const final = await stream.start()
    expect(final.status).toBe('error')
    expect(final.error?.toLowerCase()).toContain(needle)
    expect(final.errorCode).toBe(code)
    expect(final.error).not.toMatch(/ProviderError|\.ts:|stack/i)
  })

  it('carries the provider body, status and raw message on a terminal error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(`bad\u0000key ${'x'.repeat(1000)}`, { status: 401 })),
    )

    const stream = createChatStream({
      providerId: 'openai',
      config: { apiKey: 'k', model: 'm' },
      request,
      scheduler: syncScheduler,
    })

    const final = await stream.start()
    expect(final.status).toBe('error')
    expect(final.errorCode).toBe('auth')
    expect(final.errorStatus).toBe(401)
    expect(final.errorDetail).toHaveLength(500)
    expect(final.errorDetail).not.toContain('\u0000')
    expect(final.errorMessage).toContain('HTTP 401')
  })

  it('keeps the raw message for a pre-request missing key, with no status or body', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const stream = createChatStream({
      providerId: 'openai',
      config: {},
      request,
      scheduler: syncScheduler,
    })

    const final = await stream.start()
    expect(final.status).toBe('error')
    expect(final.errorCode).toBe('auth')
    expect(final.errorMessage).toContain('requires an API key')
    expect(final.errorStatus).toBeUndefined()
    expect(final.errorDetail).toBeUndefined()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('surfaces a mid-stream transport failure while preserving the partial text', async () => {
    const body = openStreamResponse()
    vi.stubGlobal('fetch', vi.fn(async () => body.response))

    const frames = manualScheduler()
    const stream = createChatStream({
      providerId: 'openai',
      config: { apiKey: 'k', model: 'm' },
      request,
      scheduler: frames.scheduler,
    })

    const done = stream.start()
    body.push('data: {"choices":[{"delta":{"content":"partial"}}]}\n\n')
    await tick()
    frames.flush()

    body.fail(new TypeError('fetch failed'))
    const final = await done

    expect(final.status).toBe('error')
    expect(final.text).toBe('partial')
    expect(final.error?.toLowerCase()).toContain('network')
    expect(final.errorCode).toBe('network')
  })

  it('maps an unknown provider id to a plain-language error, without a network call', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const stream = createChatStream({
      providerId: 'nope',
      config: {},
      request,
      scheduler: syncScheduler,
    })

    const final = await stream.start()
    expect(final.status).toBe('error')
    expect(final.error).toBeDefined()
    expect(final.errorCode).toBe('bad_request')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('ignores malformed frames instead of erroring', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        sseResponse([
          'not-json',
          '{"choices":[{"delta":{"content":"ok"}}]}',
          '{"choices":[{"delta":{},"finish_reason":"stop"}]}',
          '[DONE]',
        ]),
      ),
    )

    const stream = createChatStream({
      providerId: 'openai',
      config: { apiKey: 'k', model: 'm' },
      request,
      scheduler: syncScheduler,
    })

    const final = await stream.start()
    expect(final).toMatchObject({ status: 'done', text: 'ok', stopReason: 'stop' })
  })

  it('carries the normalized stopReason onto the terminal state', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        sseResponse([
          '{"choices":[{"delta":{"content":"hi"}}]}',
          '{"choices":[{"delta":{},"finish_reason":"length"}]}',
          '[DONE]',
        ]),
      ),
    )

    const stream = createChatStream({
      providerId: 'openai',
      config: { apiKey: 'k', model: 'm' },
      request,
      scheduler: syncScheduler,
    })

    const final = await stream.start()
    expect(final).toMatchObject({ status: 'done', text: 'hi', stopReason: 'length' })
  })
})

describe('toErrorCode', () => {
  it('reads the code from a ProviderError', () => {
    expect(toErrorCode(new ProviderError('auth', 'nope'))).toBe('auth')
    expect(toErrorCode(new ProviderError('rate_limit', 'slow down'))).toBe('rate_limit')
  })

  it('maps a raw TypeError to network', () => {
    expect(toErrorCode(new TypeError('fetch failed'))).toBe('network')
  })

  it('returns undefined for generic failures', () => {
    expect(toErrorCode(new Error('boom'))).toBeUndefined()
    expect(toErrorCode('boom')).toBeUndefined()
  })
})
