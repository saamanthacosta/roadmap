import { describe, expect, it } from 'vitest'
import type { ChatMessage } from '../llm/types'
import {
  applyStreamUpdate,
  buildRequestMessages,
  finalizeRoadmap,
  toProviderConfig,
} from './use-chat-stream'

const assistant = (content: string): ChatMessage => ({ role: 'assistant', content })
const user = (content: string): ChatMessage => ({ role: 'user', content })

const ROADMAP_JSON = JSON.stringify({
  title: 'Learn TypeScript',
  topic: 'TypeScript',
  nodes: [
    {
      id: 'basics',
      title: 'Basics',
      summary: 'Types and syntax.',
      duration: '2 hours',
      difficulty: 'beginner',
      resources: [],
      prerequisites: [],
    },
  ],
})

describe('toProviderConfig', () => {
  it('maps only the provider-call fields, dropping providerId', () => {
    expect(
      toProviderConfig({ providerId: 'openai', apiKey: 'k', baseUrl: 'http://x', model: 'm' }),
    ).toEqual({ apiKey: 'k', baseUrl: 'http://x', model: 'm' })
  })
})

describe('buildRequestMessages', () => {
  const history = [user('first'), assistant('answer'), user('second')]

  it('prepends the system prompt as the first message', () => {
    expect(buildRequestMessages(history, 'SYSTEM')).toEqual([
      { role: 'system', content: 'SYSTEM' },
      ...history,
    ])
  })

  it('never mutates the visible history', () => {
    const copy = [...history]
    buildRequestMessages(history, 'SYSTEM')
    expect(history).toEqual(copy)
  })

  it('returns the history untouched when no prompt is configured', () => {
    expect(buildRequestMessages(history)).toBe(history)
    expect(buildRequestMessages(history, '   ')).toBe(history)
  })

  it('keeps earlier turns and the new user turn in order', () => {
    const request = buildRequestMessages(history, 'SYSTEM')
    expect(request.map((message) => message.role)).toEqual([
      'system',
      'user',
      'assistant',
      'user',
    ])
  })
})

describe('finalizeRoadmap', () => {
  it('returns the parsed roadmap for a valid done reply', () => {
    expect(finalizeRoadmap({ status: 'done', text: ROADMAP_JSON })).toEqual({
      roadmap: {
        title: 'Learn TypeScript',
        topic: 'TypeScript',
        nodes: [
          {
            id: 'basics',
            title: 'Basics',
            summary: 'Types and syntax.',
            duration: '2 hours',
            difficulty: 'beginner',
            resources: [],
            prerequisites: [],
          },
        ],
      },
    })
  })

  it('parses a fenced or prose-wrapped done reply', () => {
    const fenced = finalizeRoadmap({
      status: 'done',
      text: `\`\`\`json\n${ROADMAP_JSON}\n\`\`\``,
    })
    expect(fenced.roadmap?.nodes).toHaveLength(1)
    expect(fenced.roadmapError).toBeUndefined()

    const prose = finalizeRoadmap({ status: 'done', text: `Here you go: ${ROADMAP_JSON} Enjoy.` })
    expect(prose.roadmap?.title).toBe('Learn TypeScript')
    expect(prose.roadmapError).toBeUndefined()
  })

  it('returns a roadmapError for a prose reply', () => {
    const result = finalizeRoadmap({ status: 'done', text: 'Sorry, I cannot help with that.' })

    expect(result.roadmap).toBeUndefined()
    expect(result.roadmapError).toMatch(/does not contain a JSON object/i)
  })

  it('returns a roadmapError for malformed JSON', () => {
    const result = finalizeRoadmap({ status: 'done', text: '{"title":"x",}' })

    expect(result.roadmap).toBeUndefined()
    expect(result.roadmapError).toMatch(/malformed JSON/i)
  })

  it('returns a roadmapError for JSON that violates the contract', () => {
    const result = finalizeRoadmap({
      status: 'done',
      text: JSON.stringify({ title: 'x', topic: 'y', nodes: [] }),
    })

    expect(result.roadmap).toBeUndefined()
    expect(result.roadmapError).toMatch(/at least one node/i)
  })

  it.each(['stopped', 'error', 'idle', 'streaming'] as const)(
    'produces neither a roadmap nor an error on %s',
    (status) => {
      expect(finalizeRoadmap({ status, text: ROADMAP_JSON })).toEqual({})
    },
  )
})

describe('applyStreamUpdate — token-by-token rendering', () => {
  it('grows the trailing assistant content to the accumulated text', () => {
    const history = [user('hi'), assistant('')]

    expect(applyStreamUpdate(history, { status: 'streaming', text: 'R' })).toEqual([
      user('hi'),
      assistant('R'),
    ])
    // The second flush replaces the content with the fuller accumulation.
    expect(applyStreamUpdate([user('hi'), assistant('R')], { status: 'streaming', text: 'Road' })).toEqual([
      user('hi'),
      assistant('Road'),
    ])
  })

  it('leaves the loading placeholder untouched until the first token', () => {
    const history = [user('hi'), assistant('')]
    expect(applyStreamUpdate(history, { status: 'streaming', text: '' })).toBe(history)
  })

  it('returns the same reference when the text has not changed (skips a render)', () => {
    const history = [user('hi'), assistant('Road')]
    expect(applyStreamUpdate(history, { status: 'streaming', text: 'Road' })).toBe(history)
  })

  it('only rewrites the trailing assistant turn, keeping prior turns intact', () => {
    const history = [user('first'), assistant('first answer'), user('second'), assistant('')]
    expect(applyStreamUpdate(history, { status: 'streaming', text: 'partial' })).toEqual([
      user('first'),
      assistant('first answer'),
      user('second'),
      assistant('partial'),
    ])
  })
})

describe('applyStreamUpdate — settle', () => {
  it.each(['stopped', 'error', 'done'] as const)(
    'keeps the partial reply on %s',
    (status) => {
      const history = [user('hi'), assistant('partial')]
      expect(applyStreamUpdate(history, { status, text: 'partial' })).toEqual([
        user('hi'),
        assistant('partial'),
      ])
    },
  )

  it.each(['stopped', 'error', 'done'] as const)(
    'drops the empty placeholder on %s so history stays clean',
    (status) => {
      const history = [user('hi'), assistant('')]
      expect(applyStreamUpdate(history, { status, text: '' })).toEqual([user('hi')])
    },
  )

  it('ignores updates when there is no trailing assistant turn', () => {
    const history = [user('hi')]
    expect(applyStreamUpdate(history, { status: 'streaming', text: 'x' })).toBe(history)
  })
})
