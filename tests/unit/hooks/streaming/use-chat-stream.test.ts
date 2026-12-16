import { describe, expect, it } from 'vitest'
import type { ChatMessage } from '@/services/llm/types'
import {
  applyRoadmapFinalization,
  applyStreamUpdate,
  buildRequestMessages,
  finalizeRoadmap,
  toProviderConfig,
  type RoadmapChatMessage,
} from '@/hooks/streaming/use-chat-stream'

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

  it('strips UI-only roadmap fields from every message', () => {
    const withRoadmaps: RoadmapChatMessage[] = [
      user('first'),
      {
        role: 'assistant',
        content: ROADMAP_JSON,
        roadmap: { title: 'Learn TypeScript', topic: 'TypeScript', nodes: [] },
      },
      user('second'),
      { role: 'assistant', content: 'prose', roadmapError: 'not a roadmap' },
    ]

    const request = buildRequestMessages(withRoadmaps, 'SYSTEM')

    expect(request).toEqual([
      { role: 'system', content: 'SYSTEM' },
      { role: 'user', content: 'first' },
      { role: 'assistant', content: ROADMAP_JSON },
      { role: 'user', content: 'second' },
      { role: 'assistant', content: 'prose' },
    ])
    for (const message of request) {
      expect(Object.keys(message).sort()).toEqual(['content', 'role'])
    }
  })

  it('strips UI fields even when no system prompt is configured', () => {
    const withRoadmap: RoadmapChatMessage[] = [
      user('hi'),
      {
        role: 'assistant',
        content: ROADMAP_JSON,
        roadmap: { title: 'Learn TypeScript', topic: 'TypeScript', nodes: [] },
      },
    ]

    const request = buildRequestMessages(withRoadmap)

    expect(request).toEqual([
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: ROADMAP_JSON },
    ])
    expect('roadmap' in request[1]).toBe(false)
  })

  it('strips the UI-only streamStatus from every message', () => {
    const withStatus: RoadmapChatMessage[] = [
      user('hi'),
      { role: 'assistant', content: 'partial', streamStatus: 'stopped' },
    ]

    const request = buildRequestMessages(withStatus, 'SYSTEM')

    expect(request).toEqual([
      { role: 'system', content: 'SYSTEM' },
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: 'partial' },
    ])
    for (const message of request) {
      expect(Object.keys(message).sort()).toEqual(['content', 'role'])
    }
  })

  it('strips the per-turn error metadata from every message', () => {    const withError: RoadmapChatMessage[] = [
      user('hi'),
      {
        role: 'assistant',
        content: '',
        streamStatus: 'error',
        errorCode: 'auth',
        errorDetail: '{"error":"invalid key"}',
        errorMessage: 'Provider request failed with HTTP 401',
        errorStatus: 401,
      },
    ]

    const request = buildRequestMessages(withError, 'SYSTEM')

    expect(request).toEqual([
      { role: 'system', content: 'SYSTEM' },
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: '' },
    ])
    for (const message of request) {
      expect(Object.keys(message).sort()).toEqual(['content', 'role'])
    }
  })
  it('strips the UI-only offTopic field from every message', () => {
    const withOffTopic: RoadmapChatMessage[] = [
      user('weather?'),
      {
        role: 'assistant',
        content: 'OFF_TOPIC: I only build study roadmaps.',
        offTopic: 'I only build study roadmaps.',
      },
    ]

    const request = buildRequestMessages(withOffTopic, 'SYSTEM')

    expect(request).toEqual([
      { role: 'system', content: 'SYSTEM' },
      { role: 'user', content: 'weather?' },
      { role: 'assistant', content: 'OFF_TOPIC: I only build study roadmaps.' },
    ])
    for (const message of request) {
      expect(Object.keys(message).sort()).toEqual(['content', 'role'])
    }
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

  it('returns offTopic instead of a roadmap error for a sentinel reply', () => {
    expect(
      finalizeRoadmap({ status: 'done', text: 'OFF_TOPIC: I only build study roadmaps.' }),
    ).toEqual({ offTopic: 'I only build study roadmaps.' })
  })

  it('keeps an empty sentinel as a refusal', () => {
    expect(finalizeRoadmap({ status: 'done', text: 'OFF_TOPIC:' })).toEqual({ offTopic: '' })
  })

  it('does not classify a roadmap whose JSON contains the token', () => {
    const text = JSON.stringify({
      title: 'OFF_TOPIC: inside a title',
      topic: 'TypeScript',
      nodes: [
        {
          id: 'basics',
          title: 'Basics',
          summary: 'Types.',
          duration: '1 hour',
          difficulty: 'beginner',
          resources: [],
          prerequisites: [],
        },
      ],
    })

    const result = finalizeRoadmap({ status: 'done', text })

    expect(result.offTopic).toBeUndefined()
    expect(result.roadmap?.title).toBe('OFF_TOPIC: inside a title')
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

describe('applyRoadmapFinalization — per-turn roadmaps', () => {
  const settled = (messages: RoadmapChatMessage[], state: { status: 'done'; text: string }) =>
    applyRoadmapFinalization(messages, state)

  it('attaches a valid roadmap to the assistant turn that produced it', () => {
    const history: RoadmapChatMessage[] = [user('plan me'), assistant(ROADMAP_JSON)]

    const next = settled(history, { status: 'done', text: ROADMAP_JSON })

    expect(next[1].roadmap?.title).toBe('Learn TypeScript')
    expect(next[1].roadmapError).toBeUndefined()
    expect(next[0]).toBe(history[0])
  })

  it.each([
    ['prose', 'Sorry, I cannot help with that.'],
    ['malformed JSON', '{"title":"x",}'],
    [
      'schema violation',
      JSON.stringify({ title: 'x', topic: 'y', nodes: [] }),
    ],
  ])('attaches only roadmapError for %s', (_label, text) => {
    const history: RoadmapChatMessage[] = [user('plan me'), assistant(text)]

    const next = settled(history, { status: 'done', text })

    expect(next[1].roadmap).toBeUndefined()
    expect(next[1].roadmapError).toBeTruthy()
  })

  it.each(['stopped', 'error', 'streaming', 'idle'] as const)(
    'attaches neither field on %s',
    (status) => {
      const history: RoadmapChatMessage[] = [user('plan me'), assistant(ROADMAP_JSON)]

      const next = applyRoadmapFinalization(history, { status, text: ROADMAP_JSON })

      expect(next[1].roadmap).toBeUndefined()
      expect(next[1].roadmapError).toBeUndefined()
    },
  )

  it('keeps an earlier graph after a follow-up turn settles', () => {
    // Turn 1: a valid roadmap.
    let messages: RoadmapChatMessage[] = [user('plan me'), assistant(ROADMAP_JSON)]
    messages = settled(messages, { status: 'done', text: ROADMAP_JSON })

    // Turn 2: a prose reply streams in and settles.
    messages = [...messages, user('thanks'), assistant('')]
    messages = applyStreamUpdate(messages, { status: 'streaming', text: 'You are welcome' })
    messages = applyStreamUpdate(messages, { status: 'done', text: 'You are welcome' })
    messages = settled(messages, { status: 'done', text: 'You are welcome' })

    expect(messages).toHaveLength(4)
    expect(messages[1].roadmap?.title).toBe('Learn TypeScript')
    expect(messages[3].content).toBe('You are welcome')
    expect(messages[3].roadmap).toBeUndefined()
    expect(messages[3].roadmapError).toBeTruthy()
  })

  it('gives each of two valid turns its own roadmap', () => {
    const secondJson = ROADMAP_JSON.replace('Learn TypeScript', 'Learn CSS')
    let messages: RoadmapChatMessage[] = [user('one'), assistant(ROADMAP_JSON)]
    messages = settled(messages, { status: 'done', text: ROADMAP_JSON })
    messages = [...messages, user('two'), assistant(secondJson)]
    messages = settled(messages, { status: 'done', text: secondJson })

    expect(messages[1].roadmap?.title).toBe('Learn TypeScript')
    expect(messages[3].roadmap?.title).toBe('Learn CSS')
  })

  it('returns the same reference when there is nothing to finalize', () => {
    const history: RoadmapChatMessage[] = [user('hi')]
    expect(applyRoadmapFinalization(history, { status: 'done', text: ROADMAP_JSON })).toBe(history)

    const already: RoadmapChatMessage[] = [
      { role: 'assistant', content: 'text', streamStatus: 'stopped' },
    ]
    expect(applyRoadmapFinalization(already, { status: 'stopped', text: 'text' })).toBe(already)
  })

  it('clears a stale result when a turn settles without one', () => {
    const stale: RoadmapChatMessage[] = [
      { role: 'assistant', content: 'text', roadmapError: 'nope' },
    ]

    const next = applyRoadmapFinalization(stale, { status: 'stopped', text: 'text' })

    expect(next[0].roadmapError).toBeUndefined()
    expect(next[0].roadmap).toBeUndefined()
  })

  it('attaches offTopic to the assistant turn that refused', () => {
    const text = 'OFF_TOPIC: I only build study roadmaps.'
    const history: RoadmapChatMessage[] = [user('weather?'), assistant(text)]

    const next = settled(history, { status: 'done', text })

    expect(next[1].offTopic).toBe('I only build study roadmaps.')
    expect(next[1].roadmap).toBeUndefined()
    expect(next[1].roadmapError).toBeUndefined()
  })

  it('keeps an empty sentinel as a refusal on the turn', () => {
    const history: RoadmapChatMessage[] = [user('weather?'), assistant('OFF_TOPIC:')]

    const next = settled(history, { status: 'done', text: 'OFF_TOPIC:' })

    expect(next[1].offTopic).toBe('')
    expect(next[1].roadmapError).toBeUndefined()
  })

  it('preserves an earlier refusal after a follow-up turn settles', () => {
    let messages: RoadmapChatMessage[] = [user('weather?'), assistant('OFF_TOPIC: nope')]
    messages = settled(messages, { status: 'done', text: 'OFF_TOPIC: nope' })
    messages = [...messages, user('learn Rust'), assistant(ROADMAP_JSON)]
    messages = settled(messages, { status: 'done', text: ROADMAP_JSON })

    expect(messages[1].offTopic).toBe('nope')
    expect(messages[3].offTopic).toBeUndefined()
    expect(messages[3].roadmap?.title).toBe('Learn TypeScript')
  })

  it('returns the same reference when an off-topic result is already applied', () => {
    const text = 'OFF_TOPIC: nope'
    const history: RoadmapChatMessage[] = [user('weather?'), assistant(text)]
    const once = settled(history, { status: 'done', text })

    expect(settled(once, { status: 'done', text })).toBe(once)
  })

  it('clears a stale offTopic when a turn settles as invalid', () => {
    const stale: RoadmapChatMessage[] = [
      { role: 'assistant', content: 'prose', offTopic: 'stale' },
    ]

    const next = applyRoadmapFinalization(stale, { status: 'done', text: 'prose' })

    expect(next[0].offTopic).toBeUndefined()
    expect(next[0].roadmapError).toBeTruthy()
  })

  it('records the terminal status on the turn it finalizes', () => {
    const history: RoadmapChatMessage[] = [user('plan me'), assistant(ROADMAP_JSON)]

    const next = settled(history, { status: 'done', text: ROADMAP_JSON })

    expect(next[1].streamStatus).toBe('done')
  })

  it.each(['stopped', 'error'] as const)(
    'preserves the %s status after a follow-up turn starts',
    (status) => {
      let messages: RoadmapChatMessage[] = [user('one'), assistant('partial')]
      messages = applyStreamUpdate(messages, { status: 'streaming', text: 'partial' })
      messages = applyStreamUpdate(messages, { status, text: 'partial' })
      messages = applyRoadmapFinalization(messages, { status, text: 'partial' })

      // A follow-up reserves a new trailing assistant turn.
      messages = [...messages, user('two'), assistant('')]
      messages = applyStreamUpdate(messages, { status: 'streaming', text: 'next' })

      expect(messages[1]).toEqual({
        role: 'assistant',
        content: 'partial',
        streamStatus: status,
      })
    },
  )

  it('preserves terminal error metadata through finalization and a follow-up', () => {
    let messages: RoadmapChatMessage[] = [user('one'), assistant('')]
    messages = applyStreamUpdate(messages, {
      status: 'error',
      text: '',
      errorCode: 'auth',
      errorMessage: 'Provider request failed with HTTP 401',
      errorStatus: 401,
    })
    messages = applyRoadmapFinalization(messages, { status: 'error', text: '' })

    expect(messages[1]).toMatchObject({
      streamStatus: 'error',
      errorCode: 'auth',
      errorStatus: 401,
    })

    // A follow-up reserves a new trailing turn and must not erase the old card.
    messages = [...messages, user('two'), assistant('')]
    messages = applyStreamUpdate(messages, { status: 'streaming', text: 'next' })

    expect(messages[1]).toMatchObject({
      streamStatus: 'error',
      errorCode: 'auth',
      errorStatus: 401,
    })
  })
})

describe('controlled history composition', () => {
  it('composes coalesced flushes against the latest emitted array', () => {
    // Mirrors the controlled hook: each flush folds into the previous emitted
    // array rather than into the caller's original prop.
    let working: RoadmapChatMessage[] = [user('hi'), assistant('')]
    working = applyStreamUpdate(working, { status: 'streaming', text: '' })
    working = applyStreamUpdate(working, { status: 'streaming', text: 'Hel' })
    working = applyStreamUpdate(working, { status: 'streaming', text: 'Hello' })

    expect(working).toEqual([
      user('hi'),
      { role: 'assistant', content: 'Hello', streamStatus: 'streaming' },
    ])
  })

  it('finalizes onto the composed array without losing the terminal status', () => {
    let working: RoadmapChatMessage[] = [user('plan me'), assistant('')]
    working = applyStreamUpdate(working, { status: 'streaming', text: ROADMAP_JSON })
    working = applyRoadmapFinalization(
      applyStreamUpdate(working, { status: 'done', text: ROADMAP_JSON }),
      { status: 'done', text: ROADMAP_JSON },
    )

    expect(working).toHaveLength(2)
    expect(working[1].streamStatus).toBe('done')
    expect(working[1].roadmap?.title).toBe('Learn TypeScript')
  })
})

describe('applyStreamUpdate — token-by-token rendering', () => {
  it('grows the trailing assistant content to the accumulated text', () => {
    const history = [user('hi'), assistant('')]

    expect(applyStreamUpdate(history, { status: 'streaming', text: 'R' })).toEqual([
      user('hi'),
      { role: 'assistant', content: 'R', streamStatus: 'streaming' },
    ])
    // The second flush replaces the content with the fuller accumulation.
    expect(
      applyStreamUpdate([user('hi'), assistant('R')], { status: 'streaming', text: 'Road' }),
    ).toEqual([
      user('hi'),
      { role: 'assistant', content: 'Road', streamStatus: 'streaming' },
    ])
  })

  it('records the status on the empty loading placeholder', () => {
    const history = [user('hi'), assistant('')]
    expect(applyStreamUpdate(history, { status: 'streaming', text: '' })).toEqual([
      user('hi'),
      { role: 'assistant', content: '', streamStatus: 'streaming' },
    ])
  })

  it('returns the same reference when neither text nor status changed', () => {
    const history: RoadmapChatMessage[] = [
      user('hi'),
      { role: 'assistant', content: 'Road', streamStatus: 'streaming' },
    ]
    expect(applyStreamUpdate(history, { status: 'streaming', text: 'Road' })).toBe(history)
  })

  it('only rewrites the trailing assistant turn, keeping prior turns intact', () => {
    const history = [user('first'), assistant('first answer'), user('second'), assistant('')]
    expect(applyStreamUpdate(history, { status: 'streaming', text: 'partial' })).toEqual([
      user('first'),
      assistant('first answer'),
      user('second'),
      { role: 'assistant', content: 'partial', streamStatus: 'streaming' },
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
        { role: 'assistant', content: 'partial', streamStatus: status },
      ])
    },
  )

  it.each(['stopped', 'error', 'done'] as const)(
    'records %s even when the text did not change',
    (status) => {
      const history: RoadmapChatMessage[] = [
        user('hi'),
        { role: 'assistant', content: 'partial', streamStatus: 'streaming' },
      ]

      expect(applyStreamUpdate(history, { status, text: 'partial' })).toEqual([
        user('hi'),
        { role: 'assistant', content: 'partial', streamStatus: status },
      ])
    },
  )

  it.each(['stopped', 'done'] as const)(
    'drops the empty %s placeholder so history stays clean',
    (status) => {
      const history = [user('hi'), assistant('')]
      expect(applyStreamUpdate(history, { status, text: '' })).toEqual([user('hi')])
    },
  )

  it('keeps the empty error placeholder and attaches its metadata', () => {
    const history = [user('hi'), assistant('')]

    expect(
      applyStreamUpdate(history, {
        status: 'error',
        text: '',
        errorCode: 'auth',
        errorDetail: 'bad key',
        errorMessage: 'Provider request failed with HTTP 401',
        errorStatus: 401,
      }),
    ).toEqual([
      user('hi'),
      {
        role: 'assistant',
        content: '',
        streamStatus: 'error',
        errorCode: 'auth',
        errorDetail: 'bad key',
        errorMessage: 'Provider request failed with HTTP 401',
        errorStatus: 401,
      },
    ])
  })

  it('attaches error metadata to a terminal error that kept partial text', () => {
    const history = [user('hi'), assistant('partial')]

    expect(
      applyStreamUpdate(history, {
        status: 'error',
        text: 'partial',
        errorCode: 'network',
        errorMessage: 'Network request failed',
      }),
    ).toEqual([
      user('hi'),
      {
        role: 'assistant',
        content: 'partial',
        streamStatus: 'error',
        errorCode: 'network',
        errorMessage: 'Network request failed',
      },
    ])
  })

  it('does not attach error metadata to a non-error update', () => {
    const history = [user('hi'), assistant('')]
    const next = applyStreamUpdate(history, {
      status: 'streaming',
      text: 'partial',
      errorCode: 'auth',
    })

    expect(next[1]).toEqual({
      role: 'assistant',
      content: 'partial',
      streamStatus: 'streaming',
    })
  })

  it('ignores updates when there is no trailing assistant turn', () => {
    const history = [user('hi')]
    expect(applyStreamUpdate(history, { status: 'streaming', text: 'x' })).toBe(history)
  })
})

describe('applyRoadmapFinalization — node-chat mode', () => {
  it('keeps a prose reply without roadmap, roadmapError or offTopic', () => {
    const history: RoadmapChatMessage[] = [user('explain'), assistant('A short prose answer.')]

    const next = applyRoadmapFinalization(
      history,
      { status: 'done', text: 'A short prose answer.' },
      'node-chat',
    )

    expect(next[1]).toEqual({
      role: 'assistant',
      content: 'A short prose answer.',
      streamStatus: 'done',
    })
    expect(next[1].roadmap).toBeUndefined()
    expect(next[1].roadmapError).toBeUndefined()
    expect(next[1].offTopic).toBeUndefined()
  })

  it('does not parse roadmap JSON in a node conversation', () => {
    const history: RoadmapChatMessage[] = [user('plan me'), assistant(ROADMAP_JSON)]

    const next = applyRoadmapFinalization(
      history,
      { status: 'done', text: ROADMAP_JSON },
      'node-chat',
    )

    expect(next[1].roadmap).toBeUndefined()
    expect(next[1].roadmapError).toBeUndefined()
  })

  it('does not treat an OFF_TOPIC sentinel as a refusal', () => {
    const text = 'OFF_TOPIC: mentioned while explaining the step'
    const history: RoadmapChatMessage[] = [user('explain'), assistant(text)]

    const next = applyRoadmapFinalization(history, { status: 'done', text }, 'node-chat')

    expect(next[1].offTopic).toBeUndefined()
    expect(next[1].roadmapError).toBeUndefined()
  })

  it('still records a stopped status without a parse error', () => {
    const history: RoadmapChatMessage[] = [
      user('explain'),
      { role: 'assistant', content: 'partial', streamStatus: 'streaming' },
    ]

    const next = applyRoadmapFinalization(
      history,
      { status: 'stopped', text: 'partial' },
      'node-chat',
    )

    expect(next[1]).toEqual({
      role: 'assistant',
      content: 'partial',
      streamStatus: 'stopped',
    })
    expect(next[1].roadmapError).toBeUndefined()
  })

  it('clears stale graph fields from a turn in node-chat mode', () => {
    const history: RoadmapChatMessage[] = [
      {
        role: 'assistant',
        content: 'prose',
        roadmapError: 'stale',
        offTopic: 'stale',
      },
    ]

    const next = applyRoadmapFinalization(history, { status: 'done', text: 'prose' }, 'node-chat')

    expect(next[0].roadmapError).toBeUndefined()
    expect(next[0].offTopic).toBeUndefined()
    expect(next[0].streamStatus).toBe('done')
  })
})
