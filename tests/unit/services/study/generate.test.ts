import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Roadmap } from '@/types/roadmap'
import type { LlmSettings } from '@/services/settings/llm-settings'
import type { FrameScheduler } from '@/services/streaming/chat-stream'
import { generateAnswerFeedback, generateStudyArtifact } from '@/services/study/generate'

const roadmap: Roadmap = {
  title: 'Learn Rust',
  topic: 'Rust',
  summary: 'Ownership first.',
  nodes: [
    {
      id: 'ownership',
      title: 'Ownership',
      summary: 'One owner at a time.',
      duration: '2 hours',
      difficulty: 'beginner',
      resources: [],
      prerequisites: [],
    },
  ],
}

const settings: LlmSettings = {
  providerId: 'openai-compatible',
  apiKey: '',
  baseUrl: 'http://localhost:11434/v1',
  model: 'llama3',
}

const syncScheduler: FrameScheduler = (callback) => callback()

function sseResponse(content: string, finish = true): Response {
  const frames = [JSON.stringify({ choices: [{ delta: { content } }] })]
  if (finish) frames.push(JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] }))
  const body = frames.map((frame) => `data: ${frame}\n\n`).join('')
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
}

const questionCards = JSON.stringify({
  cards: [
    {
      id: 'owned-value',
      prompt: 'Which trait owns a value at compile time?',
      kind: 'choice',
      choices: ['Copy', 'Sized', 'Clone'],
      answer: 'Sized',
    },
  ],
})

const cheatSheet = JSON.stringify({
  sections: [{ title: 'Ownership', points: ['One owner at a time.'] }],
})

afterEach(() => vi.unstubAllGlobals())

describe('generateStudyArtifact', () => {
  it('returns a typed failure when the provider is not configured', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const result = await generateStudyArtifact({
      artifact: 'question-cards',
      settings: { ...settings, providerId: 'openai', apiKey: '' },
      roadmap,
      transcript: [],
    })

    expect(result).toMatchObject({ ok: false, reason: 'not-configured' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('streams a JSON reply and returns the validated artifact', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sseResponse(questionCards)))

    const result = await generateStudyArtifact({
      artifact: 'question-cards',
      settings,
      roadmap,
      transcript: [{ role: 'user', content: 'Learn Rust' }],
      scheduler: syncScheduler,
    })

    expect(result.ok).toBe(true)
    if (result.ok && result.artifact.kind === 'question-cards') {
      expect(result.artifact.cards[0].answer).toBe('Sized')
    }
  })

  it('generates a validated cheat sheet through the same stream path', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sseResponse(cheatSheet)))

    const result = await generateStudyArtifact({
      artifact: 'cheat-sheet',
      settings,
      roadmap,
      transcript: [],
      scheduler: syncScheduler,
    })

    expect(result.ok).toBe(true)
    if (result.ok && result.artifact.kind === 'cheat-sheet') {
      expect(result.artifact.cheatSheet.sections[0].title).toBe('Ownership')
    }
  })

  it('keeps a malformed reply as a parse failure', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sseResponse('not json at all')))

    const result = await generateStudyArtifact({
      artifact: 'study-cards',
      settings,
      roadmap,
      transcript: [],
      scheduler: syncScheduler,
    })

    expect(result).toMatchObject({ ok: false, reason: 'parse' })
  })

  it('maps a provider HTTP failure to a plain-language error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('nope', { status: 500 })),
    )

    const result = await generateStudyArtifact({
      artifact: 'mind-map',
      settings,
      roadmap,
      transcript: [],
      scheduler: syncScheduler,
    })

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.reason).toBe('error')
      expect(result.message.length).toBeGreaterThan(0)
    }
  })

  it('reports an aborted run as stopped', async () => {
    const controller = new AbortController()
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((_resolve, reject) => {
            controller.signal.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError')),
            )
          }),
      ),
    )

    const pending = generateStudyArtifact({
      artifact: 'interview-questions',
      settings,
      roadmap,
      transcript: [],
      signal: controller.signal,
      scheduler: syncScheduler,
    })
    controller.abort()

    expect(await pending).toMatchObject({ ok: false, reason: 'aborted' })
  })
})

describe('generateAnswerFeedback', () => {
  it('returns the trimmed coaching note', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sseResponse('  Good start. Add an example.  ')))

    const result = await generateAnswerFeedback({
      settings,
      roadmap,
      question: {
        id: 'q',
        prompt: 'What is ownership?',
        kind: 'input',
        answer: 'One owner at a time.',
      },
      answer: 'A value has one owner.',
      correct: true,
      scheduler: syncScheduler,
    })

    expect(result).toEqual({ ok: true, feedback: 'Good start. Add an example.' })
  })

  it('fails when the provider is not configured', async () => {
    const result = await generateAnswerFeedback({
      settings: { ...settings, providerId: 'openai', apiKey: '' },
      roadmap,
      question: { id: 'q', prompt: 'p', kind: 'input', answer: 'a' },
      answer: 'a',
      correct: true,
    })

    expect(result).toMatchObject({ ok: false, reason: 'not-configured' })
  })

  it('fails when the reply is empty', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sseResponse('   ')))

    const result = await generateAnswerFeedback({
      settings,
      roadmap,
      question: { id: 'q', prompt: 'p', kind: 'input', answer: 'a' },
      answer: 'a',
      correct: false,
      scheduler: syncScheduler,
    })

    expect(result).toMatchObject({ ok: false, reason: 'error' })
  })
})
