import { describe, expect, it } from 'vitest'
import {
  acceptedAnswersFor,
  isCorrectAnswer,
  normalizeAnswer,
} from '@/utils/study/validate-answer'
import type { QuestionCard } from '@/types/study'

function card(overrides: Partial<QuestionCard> = {}): QuestionCard {
  return {
    id: 'card',
    prompt: 'Which trait owns a value at compile time?',
    kind: 'input',
    answer: 'Sized',
    ...overrides,
  }
}

describe('normalizeAnswer', () => {
  it('folds case and surrounding whitespace', () => {
    expect(normalizeAnswer('  Sized  ')).toBe('sized')
  })

  it('collapses repeated whitespace', () => {
    expect(normalizeAnswer('rust   basics')).toBe('rust basics')
  })

  it('strips accents', () => {
    expect(normalizeAnswer('Francês')).toBe('frances')
    expect(normalizeAnswer('Programação')).toBe('programacao')
  })

  it('keeps an empty submission empty', () => {
    expect(normalizeAnswer('   ')).toBe('')
  })
})

describe('acceptedAnswersFor', () => {
  it('lists the canonical answer first, then alternates', () => {
    expect(
      acceptedAnswersFor(card({ acceptedAnswers: ['sized trait', 'size'] })),
    ).toEqual(['Sized', 'sized trait', 'size'])
  })

  it('returns only the canonical answer when there are no alternates', () => {
    expect(acceptedAnswersFor(card())).toEqual(['Sized'])
  })
})

describe('isCorrectAnswer', () => {
  it('accepts an exact answer regardless of case and whitespace', () => {
    expect(isCorrectAnswer(card(), '  sized ')).toBe(true)
  })

  it('accepts an accented variant of an unaccented answer', () => {
    expect(isCorrectAnswer(card({ answer: 'frances' }), 'Francês')).toBe(true)
  })

  it('accepts an alternate answer', () => {
    const value = card({ acceptedAnswers: ['Sized trait'] })
    expect(isCorrectAnswer(value, 'sized   trait')).toBe(true)
  })

  it('rejects a wrong answer', () => {
    expect(isCorrectAnswer(card(), 'Copy')).toBe(false)
  })

  it('rejects a blank submission', () => {
    expect(isCorrectAnswer(card({ answer: '' }), '   ')).toBe(false)
  })
})
