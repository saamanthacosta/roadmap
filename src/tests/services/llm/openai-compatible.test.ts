import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_OPENAI_COMPATIBLE_BASE_URL,
  openAICompatibleProvider,
} from '@/services/llm/openai-compatible'
import type { ChatRequest, StreamDelta } from '@/services/llm/types'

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

describe('openai-compatible adapter', () => {
  it('works against a keyless local endpoint with a custom base URL', async () => {
    const fetchMock = vi.fn(async () =>
      sseResponse(['{"choices":[{"delta":{"content":"Hi"}}]}', '[DONE]']),
    )
    vi.stubGlobal('fetch', fetchMock)

    const deltas = await collect(() =>
      openAICompatibleProvider.stream(
        request,
        { model: 'llama3', baseUrl: 'http://localhost:11434/v1' },
        new AbortController().signal,
      ),
    )
    expect(deltas).toEqual([{ text: 'Hi' }])

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('http://localhost:11434/v1/chat/completions')
    const headers = init.headers as Record<string, string>
    expect(headers['authorization']).toBeUndefined()
  })

  it('falls back to the Ollama default base URL and model', async () => {
    const fetchMock = vi.fn(async () => sseResponse(['[DONE]']))
    vi.stubGlobal('fetch', fetchMock)

    await collect(() => openAICompatibleProvider.stream(request, {}, new AbortController().signal))

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`${DEFAULT_OPENAI_COMPATIBLE_BASE_URL}/chat/completions`)
    expect(JSON.parse(init.body as string).model).toBe('llama3.1')
  })

  it('adds a bearer token when a key is supplied', async () => {
    const fetchMock = vi.fn(async () => sseResponse(['[DONE]']))
    vi.stubGlobal('fetch', fetchMock)

    await collect(() =>
      openAICompatibleProvider.stream(
        request,
        { model: 'mixtral', baseUrl: 'https://api.groq.com/openai/v1', apiKey: 'gsk-test' },
        new AbortController().signal,
      ),
    )

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions')
    expect((init.headers as Record<string, string>)['authorization']).toBe('Bearer gsk-test')
  })

  it('normalizes a trailing slash on the base URL', async () => {
    const fetchMock = vi.fn(async () => sseResponse(['[DONE]']))
    vi.stubGlobal('fetch', fetchMock)

    await collect(() =>
      openAICompatibleProvider.stream(
        request,
        { model: 'llama3', baseUrl: 'http://localhost:1234/v1/' },
        new AbortController().signal,
      ),
    )

    const [url] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('http://localhost:1234/v1/chat/completions')
  })
})
