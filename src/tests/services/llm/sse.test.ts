import { describe, expect, it } from 'vitest'
import { parseFrame, parseSSE } from '@/services/llm/sse'

function streamOf(...chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder()
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    },
  })
}

async function collect(stream: ReadableStream<Uint8Array>, signal?: AbortSignal): Promise<string[]> {
  const frames: string[] = []
  for await (const frame of parseSSE(stream, signal)) frames.push(frame)
  return frames
}

describe('parseFrame', () => {
  it('reads a single data field and strips one leading space', () => {
    expect(parseFrame('data: {"a":1}')).toBe('{"a":1}')
  })

  it('joins multiple data lines with newlines', () => {
    expect(parseFrame('data: one\ndata: two')).toBe('one\ntwo')
  })

  it('ignores comments and non-data fields', () => {
    expect(parseFrame(': keep-alive\nevent: message\ndata: payload')).toBe('payload')
  })

  it('returns null for a frame with no data', () => {
    expect(parseFrame('event: ping')).toBeNull()
  })
})

describe('parseSSE', () => {
  it('yields the payload of each frame', async () => {
    const frames = await collect(streamOf('data: a\n\ndata: b\n\n'))
    expect(frames).toEqual(['a', 'b'])
  })

  it('reassembles a frame split across chunk boundaries', async () => {
    const frames = await collect(streamOf('da', 'ta: hel', 'lo\n', '\n'))
    expect(frames).toEqual(['hello'])
  })

  it('handles CRLF line endings', async () => {
    const frames = await collect(streamOf('data: a\r\n\r\ndata: b\r\n\r\n'))
    expect(frames).toEqual(['a', 'b'])
  })

  it('stops at the [DONE] sentinel', async () => {
    const frames = await collect(streamOf('data: a\n\ndata: [DONE]\n\ndata: b\n\n'))
    expect(frames).toEqual(['a'])
  })

  it('passes a non-JSON payload through untouched', async () => {
    const frames = await collect(streamOf('data: not-json\n\n'))
    expect(frames).toEqual(['not-json'])
  })

  it('tolerates a trailing partial frame without crashing', async () => {
    const frames = await collect(streamOf('data: a\n\ndata: {"partial"'))
    expect(frames).toEqual(['a', '{"partial"'])
  })

  it('returns immediately for an already-aborted signal', async () => {
    const controller = new AbortController()
    controller.abort()
    const frames = await collect(streamOf('data: a\n\n'), controller.signal)
    expect(frames).toEqual([])
  })
})
