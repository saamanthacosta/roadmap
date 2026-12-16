import { describe, expect, it } from 'vitest'
import { studyProgress, weakSpotCount, weakSpots } from '@/utils/study/progress'
import type { StudyKit } from '@/types/study'

const kit: StudyKit = {
  questionCards: {
    cards: [
      { id: 'q1', prompt: 'q1', kind: 'input', answer: 'a' },
      { id: 'q2', prompt: 'q2', kind: 'input', answer: 'a' },
      { id: 'q3', prompt: 'q3', kind: 'input', answer: 'a' },
    ],
    attempts: {
      q1: { answer: 'a', correct: true },
      q2: { answer: 'b', correct: false },
    },
  },
  studyCards: {
    cards: [
      { id: 's1', front: 'f1', back: 'b' },
      { id: 's2', front: 'f2', back: 'b' },
      { id: 's3', front: 'f3', back: 'b' },
    ],
    marks: { s1: 'known', s2: 'review' },
  },
  interviewQuestions: {
    questions: [
      { id: 'i1', question: 'i1', answer: 'a', tips: [] },
      { id: 'i2', question: 'i2', answer: 'a', tips: [] },
    ],
    marks: { i1: 'confident', i2: 'review' },
  },
}

describe('studyProgress', () => {
  it('counts question attempts and latest results', () => {
    expect(studyProgress(kit).questionCards).toEqual({
      total: 3,
      attempted: 2,
      correct: 1,
      incorrect: 1,
    })
  })

  it('counts known, review and unmarked study cards', () => {
    expect(studyProgress(kit).studyCards).toEqual({
      total: 3,
      known: 1,
      review: 1,
      unmarked: 1,
    })
  })

  it('counts confident, review and unmarked interview questions', () => {
    expect(studyProgress(kit).interviewQuestions).toEqual({
      total: 2,
      confident: 1,
      review: 1,
      unmarked: 0,
    })
  })

  it('reports zeros for a missing artifact instead of throwing', () => {
    expect(studyProgress({})).toEqual({
      questionCards: { total: 0, attempted: 0, correct: 0, incorrect: 0 },
      studyCards: { total: 0, known: 0, review: 0, unmarked: 0 },
      interviewQuestions: { total: 0, confident: 0, review: 0, unmarked: 0 },
    })
  })

  it('ignores attempts that point at unknown ids', () => {
    const progress = studyProgress({
      questionCards: {
        cards: [{ id: 'q', prompt: 'q', kind: 'input', answer: 'a' }],
        attempts: { ghost: { answer: 'x', correct: false } },
      },
    })
    expect(progress.questionCards.attempted).toBe(0)
  })
})

describe('weakSpots', () => {
  it('groups incorrect questions and review marks by artifact', () => {
    expect(weakSpots(kit)).toEqual({
      questionCards: ['q2'],
      studyCards: ['s2'],
      interviewQuestions: ['i2'],
    })
  })

  it('treats an updated correct attempt as mastered', () => {
    const spots = weakSpots({
      ...kit,
      questionCards: {
        cards: kit.questionCards?.cards ?? [],
        attempts: { q2: { answer: 'a', correct: true } },
      },
    })
    expect(spots.questionCards).toEqual([])
  })

  it('returns empty groups for an empty kit', () => {
    expect(weakSpots({})).toEqual({
      questionCards: [],
      studyCards: [],
      interviewQuestions: [],
    })
  })

  it('counts every weak item', () => {
    expect(weakSpotCount(weakSpots(kit))).toBe(3)
    expect(weakSpotCount(weakSpots({}))).toBe(0)
  })
})
