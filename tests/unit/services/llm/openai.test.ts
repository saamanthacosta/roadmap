import { afterEach, describe, expect, it, vi } from 'vitest'
import { OPENAI_BASE_URL, openAIProvider } from '@/services/llm/openai'
import { ProviderError, type ChatRequest, type StreamDelta } from '@/services/llm/types'

const config = { apiKey: 'sk-test-key', model: 'gpt-4o-mini' }
const request: ChatRequest = { messages: [{ role: 'user', content: 'hi' }] }

function sseResponse(frames: string[], status = 200): Response {
  const body = frames.map((frame) => `data: ${frame}\n\n`).join('')
  return new Response(body, { status, headers: { 'content-type': 'text/event-stream' } })
}

async function collect(factory: () => AsyncIterable<StreamDelta>): Promise<StreamDelta[]> {
  const deltas: StreamDelta[] = []
  for await (const delta of factory()) deltas.push(delta)
  return deltas
}

afterEach(() => vi.unstubAllGlobals())

describe('openai adapter', () => {
  it('posts a streaming request to the official endpoint with a bearer token', async () => {
    const fetchMock = vi.fn(async () =>
      sseResponse(['{"choices":[{"delta":{"content":"Hi"}}]}', '[DONE]']),
    )
    vi.stubGlobal('fetch', fetchMock)

    const deltas = await collect(() =>
      openAIProvider.stream(request, config, new AbortController().signal),
    )
    expect(deltas).toEqual([{ text: 'Hi' }])

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`${OPENAI_BASE_URL}/chat/completions`)
    expect(init.method).toBe('POST')
    const headers = init.headers as Record<string, string>
    expect(headers['authorization']).toBe('Bearer sk-test-key')
    const body = JSON.parse(init.body as string)
    expect(body.stream).toBe(true)
    expect(body.model).toBe('gpt-4o-mini')
    expect(body.messages).toEqual([{ role: 'user', content: 'hi' }])
  })

  it('forwards temperature and max tokens when provided', async () => {
    const fetchMock = vi.fn(async () => sseResponse(['[DONE]']))
    vi.stubGlobal('fetch', fetchMock)

    await collect(() =>
      openAIProvider.stream(
        { ...request, temperature: 0.2, maxTokens: 128 },
        config,
        new AbortController().signal,
      ),
    )

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    const body = JSON.parse(init.body as string)
    expect(body.temperature).toBe(0.2)
    expect(body.max_tokens).toBe(128)
  })

  it('emits a terminal done delta carrying the normalized stop reason', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        sseResponse([
          '{"choices":[{"delta":{"content":"Hi"}}]}',
          '{"choices":[{"delta":{},"finish_reason":"stop"}]}',
          '[DONE]',
        ]),
      ),
    )

    const deltas = await collect(() =>
      openAIProvider.stream(request, config, new AbortController().signal),
    )
    expect(deltas).toEqual([{ text: 'Hi' }, { text: '', done: true, stopReason: 'stop' }])
  })

  it.each([
    ['length', 'length'],
    ['content_filter', 'content_filter'],
    ['tool_calls', 'tool_call'],
    ['something_new', 'other'],
  ])('maps finish_reason %s to stopReason %s', async (finishReason, stopReason) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        sseResponse([
          `{"choices":[{"delta":{},"finish_reason":${JSON.stringify(finishReason)}}]}`,
          '[DONE]',
        ]),
      ),
    )

    const deltas = await collect(() =>
      openAIProvider.stream(request, config, new AbortController().signal),
    )
    expect(deltas).toEqual([{ text: '', done: true, stopReason }])
  })

  it('skips malformed frames instead of crashing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        sseResponse([
          'not-json',
          '{"choices":[{"delta":{"content":"ok"}}]}',
          '[DONE]',
        ]),
      ),
    )

    const deltas = await collect(() =>
      openAIProvider.stream(request, config, new AbortController().signal),
    )
    expect(deltas).toEqual([{ text: 'ok' }])
  })

  it('requires an API key', () => {
    expect(() =>
      openAIProvider.stream(request, { ...config, apiKey: '' }, new AbortController().signal),
    ).toThrow(ProviderError)
  })
})
