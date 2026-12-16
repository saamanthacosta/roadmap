import { describe, expect, it } from 'vitest'
import type { Roadmap } from '@/types/roadmap'
import {
  deriveStreamPhase,
  isStreamProgressPhase,
  REFINING_CHARACTER_THRESHOLD,
} from '@/utils/streaming/stream-phase'

const ROADMAP: Roadmap = {
  title: 'Learn TypeScript',
  topic: 'TypeScript',
  nodes: [],
}

describe('deriveStreamPhase — in-flight progress', () => {
  it('shows thinking before the first token', () => {
    expect(deriveStreamPhase({ status: 'streaming', text: '' })).toBe('thinking')
    expect(deriveStreamPhase({ status: 'idle', text: '' })).toBe('thinking')
    // Whitespace is not a usable token yet.
    expect(deriveStreamPhase({ status: 'streaming', text: '  \n ' })).toBe('thinking')
  })

  it('shows drafting once content arrives', () => {
    expect(deriveStreamPhase({ status: 'streaming', text: '{' })).toBe('drafting')
    expect(
      deriveStreamPhase({
        status: 'streaming',
        text: 'x'.repeat(REFINING_CHARACTER_THRESHOLD - 1),
      }),
    ).toBe('drafting')
  })

  it('moves to refining at the 800-character threshold', () => {
    expect(REFINING_CHARACTER_THRESHOLD).toBe(800)
    expect(
      deriveStreamPhase({
        status: 'streaming',
        text: 'x'.repeat(REFINING_CHARACTER_THRESHOLD),
      }),
    ).toBe('refining')
    expect(
      deriveStreamPhase({
        status: 'streaming',
        text: 'x'.repeat(REFINING_CHARACTER_THRESHOLD + 1),
      }),
    ).toBe('refining')
  })
})

describe('deriveStreamPhase — terminal states', () => {
  it('shows the graph phase for a done reply with a roadmap', () => {
    expect(deriveStreamPhase({ status: 'done', text: '{}', roadmap: ROADMAP })).toBe('ready')
  })

  it('shows the invalid phase for a done reply with a roadmap error', () => {
    expect(
      deriveStreamPhase({ status: 'done', text: 'prose', roadmapError: 'not a roadmap' }),
    ).toBe('invalid')
  })

  it('shows the invalid phase for a done reply with no graph at all', () => {
    expect(deriveStreamPhase({ status: 'done', text: 'prose' })).toBe('invalid')
  })

  it('prefers the roadmap over a stale error on done', () => {
    expect(
      deriveStreamPhase({
        status: 'done',
        text: '{}',
        roadmap: ROADMAP,
        roadmapError: 'stale',
      }),
    ).toBe('ready')
  })

  it('shows the off-topic phase for a refusal sentinel', () => {
    expect(
      deriveStreamPhase({
        status: 'done',
        text: 'OFF_TOPIC: I only build study roadmaps.',
        offTopic: 'I only build study roadmaps.',
      }),
    ).toBe('off-topic')
  })

  it('treats an empty sentinel as a refusal, not as invalid', () => {
    expect(deriveStreamPhase({ status: 'done', text: 'OFF_TOPIC:', offTopic: '' })).toBe(
      'off-topic',
    )
  })

  it('prefers off-topic over ready and invalid on done', () => {
    expect(
      deriveStreamPhase({
        status: 'done',
        text: 'OFF_TOPIC:',
        roadmap: ROADMAP,
        roadmapError: 'stale',
        offTopic: 'nope',
      }),
    ).toBe('off-topic')
  })

  it.each(['stopped', 'error'] as const)(
    'keeps %s ahead of an off-topic result',
    (status) => {
      expect(
        deriveStreamPhase({
          status,
          text: 'OFF_TOPIC: I only build study roadmaps.',
          offTopic: 'I only build study roadmaps.',
        }),
      ).toBe(status)
    },
  )

  it.each(['stopped', 'error'] as const)('keeps the %s phase regardless of text size', (status) => {
    expect(
      deriveStreamPhase({
        status,
        text: 'x'.repeat(REFINING_CHARACTER_THRESHOLD + 100),
      }),
    ).toBe(status)
    expect(deriveStreamPhase({ status, text: '' })).toBe(status)
  })
})

describe('isStreamProgressPhase', () => {
  it('accepts only the phases rendered by the progress indicator', () => {
    for (const phase of ['thinking', 'drafting', 'refining', 'stopped'] as const) {
      expect(isStreamProgressPhase(phase)).toBe(true)
    }
    for (const phase of ['ready', 'off-topic', 'invalid', 'error'] as const) {
      expect(isStreamProgressPhase(phase)).toBe(false)
    }
  })
})
