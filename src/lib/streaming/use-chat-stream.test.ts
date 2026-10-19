import { describe, expect, it } from 'vitest'
import type { ChatMessage } from '../llm/types'
import { applyStreamUpdate, toProviderConfig } from './use-chat-stream'

const assistant = (content: string): ChatMessage => ({ role: 'assistant', content })
const user = (content: string): ChatMessage => ({ role: 'user', content })

describe('toProviderConfig', () => {
  it('maps only the provider-call fields, dropping providerId', () => {
    expect(
      toProviderConfig({ providerId: 'openai', apiKey: 'k', baseUrl: 'http://x', model: 'm' }),
    ).toEqual({ apiKey: 'k', baseUrl: 'http://x', model: 'm' })
  })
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
