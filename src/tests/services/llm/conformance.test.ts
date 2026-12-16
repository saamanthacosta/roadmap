import { afterEach, describe, expect, it, vi } from 'vitest'
import { anthropicProvider } from '@/services/llm/anthropic'
import { openAIProvider } from '@/services/llm/openai'
import { openAICompatibleProvider } from '@/services/llm/openai-compatible'
import { getProvider } from '@/services/llm/registry'
import type { ChatRequest, LLMProvider, ProviderConfig, StreamDelta } from '@/services/llm/types'

const request: ChatRequest = {
  messages: [{ role: 'user', content: 'Plan me a roadmap for linear algebra' }],
}

function sseResponse(frames: string[], status = 200): Response {
  const body = frames.map((frame) => `data: ${frame}\n\n`).join('')
  return new Response(body, { status, headers: { 'content-type': 'text/event-stream' } })
}

interface ControllableStream {
  response: Response
  push: (chunk: string) => void
}

/** An SSE response whose body stays open so tests can abort mid-stream. */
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

async function collect(factory: () => AsyncIterable<StreamDelta>): Promise<StreamDelta[]> {
  const deltas: StreamDelta[] = []
  for await (const delta of factory()) deltas.push(delta)
  return deltas
}

async function collectFirst(
  factory: () => AsyncIterable<StreamDelta>,
): Promise<StreamDelta | undefined> {
  for await (const delta of factory()) return delta
  return undefined
}

interface ProviderCase {
  provider: LLMProvider
  config: ProviderConfig
  firstFrame: string
  expectedUrl: string
  expectedHeaders: Record<string, string>
  forbiddenHeaders?: string[]
  assertBody?: (body: Record<string, unknown>) => void
}

const cases: ProviderCase[] = [
  {
    provider: openAIProvider,
    config: { apiKey: 'sk-test-key', model: 'gpt-4o-mini' },
    firstFrame: '{"choices":[{"delta":{"content":"Hello"}}]}',
    expectedUrl: 'https://api.openai.com/v1/chat/completions',
    expectedHeaders: { authorization: 'Bearer sk-test-key' },
    assertBody: (body) => {
      expect(body['stream']).toBe(true)
      expect(body['model']).toBe('gpt-4o-mini')
    },
  },
  {
    provider: anthropicProvider,
    config: { apiKey: 'sk-ant-test-key', model: 'claude-3-5-sonnet-latest' },
    firstFrame:
      '{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Hello"}}',
    expectedUrl: 'https://api.anthropic.com/v1/messages',
    expectedHeaders: {
      'x-api-key': 'sk-ant-test-key',
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    assertBody: (body) => {
      expect(body['stream']).toBe(true)
      expect(body['max_tokens']).toBe(4096)
    },
  },
  {
    provider: openAICompatibleProvider,
    config: { model: 'llama3', baseUrl: 'http://localhost:11434/v1' },
    firstFrame: '{"choices":[{"delta":{"content":"Hello"}}]}',
    expectedUrl: 'http://localhost:11434/v1/chat/completions',
    expectedHeaders: {},
    forbiddenHeaders: ['authorization'],
    assertBody: (body) => {
      expect(body['model']).toBe('llama3')
    },
  },
]

afterEach(() => {
  vi.unstubAllGlobals()
})

describe.each(cases.map((c) => [c.provider.id, c] as const))(
  'conformance: %s',
  (_id, c) => {
    it('streams a first delta from the first SSE frame and hits the right endpoint', async () => {
      const fetchMock = vi.fn(async () => sseResponse([c.firstFrame, '[DONE]']))
      vi.stubGlobal('fetch', fetchMock)

      const delta = await collectFirst(() =>
        c.provider.stream(request, c.config, new AbortController().signal),
      )
      expect(delta?.text).toBe('Hello')

      expect(fetchMock).toHaveBeenCalledTimes(1)
      const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
      expect(url).toBe(c.expectedUrl)
      expect(init.method).toBe('POST')

      const headers = init.headers as Record<string, string>
      for (const [key, value] of Object.entries(c.expectedHeaders)) {
        expect(headers[key]).toBe(value)
      }
      for (const key of c.forbiddenHeaders ?? []) {
        expect(headers[key]).toBeUndefined()
      }
      c.assertBody?.(JSON.parse(init.body as string))
    })

    it.each([
      [401, 'auth'],
      [429, 'rate_limit'],
      [500, 'provider'],
    ])('maps HTTP %i to a typed %s error', async (status, code) => {
      vi.stubGlobal('fetch', vi.fn(async () => new Response('boom', { status })))
      await expect(
        collectFirst(() => c.provider.stream(request, c.config, new AbortController().signal)),
      ).rejects.toMatchObject({ code })
    })

    it('maps a network failure to a typed network error', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => {
          throw new TypeError('fetch failed')
        }),
      )
      await expect(
        collectFirst(() => c.provider.stream(request, c.config, new AbortController().signal)),
      ).rejects.toMatchObject({ code: 'network' })
    })

    it('returns an empty stream for an already-aborted signal, without calling the network', async () => {
      const fetchMock = vi.fn(async () => sseResponse([c.firstFrame, '[DONE]']))
      vi.stubGlobal('fetch', fetchMock)

      const controller = new AbortController()
      controller.abort()
      const deltas = await collect(() => c.provider.stream(request, c.config, controller.signal))
      expect(deltas).toEqual([])
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('stops mid-stream on abort without reporting an error', async () => {
      const stream = openStreamResponse()
      stream.push(`data: ${c.firstFrame}\n\n`)
      vi.stubGlobal('fetch', vi.fn(async () => stream.response))

      const controller = new AbortController()
      const iterator = c.provider
        .stream(request, c.config, controller.signal)
        [Symbol.asyncIterator]()

      const first = await iterator.next()
      expect(first.value?.text).toBe('Hello')

      controller.abort()
      const next = await iterator.next()
      expect(next.done).toBe(true)
    })
  },
)

describe('conformance: config injection', () => {
  it('drives all three providers through one caller path', async () => {
    for (const c of cases) {
      const fetchMock = vi.fn(async () => sseResponse([c.firstFrame, '[DONE]']))
      vi.stubGlobal('fetch', fetchMock)

      const provider = getProvider(c.provider.id)
      const delta = await collectFirst(() =>
        provider.stream(request, c.config, new AbortController().signal),
      )
      expect(delta?.text).toBe('Hello')

      vi.unstubAllGlobals()
    }
  })
})

describe('conformance: key-required providers', () => {
  it.each(['openai', 'anthropic'])(
    '%s fails fast with an auth error before any network call',
    async (id) => {
      const fetchMock = vi.fn(async () => sseResponse(['{}', '[DONE]']))
      vi.stubGlobal('fetch', fetchMock)

      const provider = getProvider(id)
      await expect(
        collectFirst(() =>
          provider.stream(
            request,
            { model: provider.defaultModel, apiKey: '   ' },
            new AbortController().signal,
          ),
        ),
      ).rejects.toMatchObject({ code: 'auth' })
      expect(fetchMock).not.toHaveBeenCalled()
    },
  )
})
