import { describe, expect, it } from 'vitest'
import { detectOffTopic } from '@/utils/roadmap/off-topic'

describe('detectOffTopic', () => {
  it('returns the sentence after the sentinel', () => {
    expect(detectOffTopic('OFF_TOPIC: I can only build study roadmaps.')).toBe(
      'I can only build study roadmaps.',
    )
  })

  it('returns undefined when there is no sentinel', () => {
    expect(detectOffTopic('Here is your roadmap: {"title":"Rust"}')).toBeUndefined()
    expect(detectOffTopic('')).toBeUndefined()
    expect(detectOffTopic('   \n  ')).toBeUndefined()
  })

  it('is case-insensitive and tolerates leading whitespace', () => {
    expect(detectOffTopic('  \n\toff_topic: I can help with study topics.')).toBe(
      'I can help with study topics.',
    )
    expect(detectOffTopic('Off_Topic:  Try a study topic.')).toBe('Try a study topic.')
  })

  it('returns an empty string for a present but empty sentinel', () => {
    expect(detectOffTopic('OFF_TOPIC:')).toBe('')
    expect(detectOffTopic('OFF_TOPIC:   ')).toBe('')
    expect(detectOffTopic('  \nOFF_TOPIC:\n')).toBe('')
  })

  it('strips wrapping quotes and backticks', () => {
    expect(detectOffTopic('OFF_TOPIC: "I only do study roadmaps."')).toBe(
      'I only do study roadmaps.',
    )
    expect(detectOffTopic("OFF_TOPIC: 'I only do study roadmaps.'")).toBe(
      'I only do study roadmaps.',
    )
    expect(detectOffTopic('OFF_TOPIC: `I only do study roadmaps.`')).toBe(
      'I only do study roadmaps.',
    )
    expect(detectOffTopic('OFF_TOPIC: “Só roteiros de estudo.”')).toBe('Só roteiros de estudo.')
  })

  it('never matches the token inside a JSON reply', () => {
    expect(
      detectOffTopic('{"title":"OFF_TOPIC: not a refusal","topic":"x","nodes":[]}'),
    ).toBeUndefined()
    expect(
      detectOffTopic('```json\n{"title":"OFF_TOPIC: inside"}\n```'),
    ).toBeUndefined()
  })

  it('only matches at the start of the reply', () => {
    expect(detectOffTopic('Sure! OFF_TOPIC: not a refusal')).toBeUndefined()
    expect(detectOffTopic('{"x":1} OFF_TOPIC: not a refusal')).toBeUndefined()
  })

  it('uses the first non-empty line of a multi-line refusal', () => {
    expect(detectOffTopic('OFF_TOPIC:\nI can only build study roadmaps.\nAsk about a topic.')).toBe(
      'I can only build study roadmaps.',
    )
  })

  it('treats a sentinel mixed with JSON as malformed', () => {
    expect(detectOffTopic('OFF_TOPIC: {"title":"not a refusal"}')).toBeUndefined()
    expect(detectOffTopic('OFF_TOPIC:\n[{"title":"not a refusal"}]')).toBeUndefined()
  })

  it('does not treat a bare mention of the word as a sentinel', () => {
    expect(detectOffTopic('OFF_TOPIC is not a sentinel without a colon')).toBeUndefined()
  })
})
