import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ANTHROPIC_BASE_URL,
  ANTHROPIC_DEFAULT_MAX_TOKENS,
  anthropicProvider,
  splitAnthropicMessages,
} from '@/services/llm/anthropic'
import { ProviderError, type ChatRequest, type StreamDelta } from '@/services/llm/types'

const config = { apiKey: 'sk-ant-test', model: 'claude-3-5-sonnet-latest' }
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

describe('anthropic adapter', () => {
  it('sends the browser CORS opt-in header', async () => {
    const fetchMock = vi.fn(async () =>
      sseResponse(['{"type":"message_stop"}']),
    )
    vi.stubGlobal('fetch', fetchMock)

    await collect(() => anthropicProvider.stream(request, config, new AbortController().signal))

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    const headers = init.headers as Record<string, string>
    expect(headers['anthropic-dangerous-direct-browser-access']).toBe('true')
    expect(headers['anthropic-version']).toBe('2023-06-01')
    expect(headers['x-api-key']).toBe('sk-ant-test')
    expect(headers['authorization']).toBeUndefined()
  })

  it('posts to the messages endpoint with a default max_tokens', async () => {
    const fetchMock = vi.fn(async () => sseResponse(['{"type":"message_stop"}']))
    vi.stubGlobal('fetch', fetchMock)

    await collect(() => anthropicProvider.stream(request, config, new AbortController().signal))

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`${ANTHROPIC_BASE_URL}/messages`)
    expect(JSON.parse(init.body as string).max_tokens).toBe(ANTHROPIC_DEFAULT_MAX_TOKENS)
  })

  it('honours a custom base URL and maxTokens', async () => {
    const fetchMock = vi.fn(async () => sseResponse(['{"type":"message_stop"}']))
    vi.stubGlobal('fetch', fetchMock)

    await collect(() =>
      anthropicProvider.stream(
        { ...request, maxTokens: 256 },
        { ...config, baseUrl: 'https://proxy.test/anthropic/v1/' },
        new AbortController().signal,
      ),
    )

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://proxy.test/anthropic/v1/messages')
    expect(JSON.parse(init.body as string).max_tokens).toBe(256)
  })

  it('hoists system messages to the top-level system field', async () => {
    const fetchMock = vi.fn(async () => sseResponse(['{"type":"message_stop"}']))
    vi.stubGlobal('fetch', fetchMock)

    await collect(() =>
      anthropicProvider.stream(
        {
          messages: [
            { role: 'system', content: 'be terse' },
            { role: 'user', content: 'hi' },
          ],
        },
        config,
        new AbortController().signal,
      ),
    )

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    const body = JSON.parse(init.body as string)
    expect(body.system).toBe('be terse')
    expect(body.messages).toEqual([{ role: 'user', content: 'hi' }])
  })

  it('yields text deltas and a terminal done delta carrying the stop reason', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        sseResponse([
          '{"type":"content_block_delta","delta":{"type":"text_delta","text":"Hel"}}',
          '{"type":"content_block_delta","delta":{"type":"text_delta","text":"lo"}}',
          '{"type":"message_delta","delta":{"stop_reason":"end_turn"}}',
          '{"type":"message_stop"}',
        ]),
      ),
    )

    const deltas = await collect(() =>
      anthropicProvider.stream(request, config, new AbortController().signal),
    )
    expect(deltas).toEqual([
      { text: 'Hel' },
      { text: 'lo' },
      { text: '', done: true, stopReason: 'stop' },
    ])
  })

  it.each([
    ['end_turn', 'stop'],
    ['stop_sequence', 'stop'],
    ['max_tokens', 'length'],
    ['tool_use', 'tool_call'],
    ['something_new', 'other'],
  ])('maps stop_reason %s to stopReason %s', async (stopReason, normalized) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        sseResponse([
          `{"type":"message_delta","delta":{"stop_reason":${JSON.stringify(stopReason)}}}`,
          '{"type":"message_stop"}',
        ]),
      ),
    )

    const deltas = await collect(() =>
      anthropicProvider.stream(request, config, new AbortController().signal),
    )
    expect(deltas).toEqual([{ text: '', done: true, stopReason: normalized }])
  })

  it('defaults to the other stop reason when message_stop carries none', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sseResponse(['{"type":"message_stop"}'])))

    const deltas = await collect(() =>
      anthropicProvider.stream(request, config, new AbortController().signal),
    )
    expect(deltas).toEqual([{ text: '', done: true, stopReason: 'other' }])
  })

  it('surfaces a stream error event as a typed provider error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        sseResponse(['{"type":"error","error":{"type":"overloaded_error","message":"overloaded"}}']),
      ),
    )

    await expect(
      collect(() => anthropicProvider.stream(request, config, new AbortController().signal)),
    ).rejects.toMatchObject({ code: 'provider' })
  })

  it('requires an API key', () => {
    expect(() =>
      anthropicProvider.stream(request, { ...config, apiKey: '' }, new AbortController().signal),
    ).toThrow(ProviderError)
  })
})

describe('splitAnthropicMessages', () => {
  it('separates and joins system messages', () => {
    const { system, messages } = splitAnthropicMessages([
      { role: 'system', content: 'a' },
      { role: 'user', content: 'b' },
      { role: 'system', content: 'c' },
    ])
    expect(system).toBe('a\n\nc')
    expect(messages).toEqual([{ role: 'user', content: 'b' }])
  })
})
