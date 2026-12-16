import { describe, expect, it } from 'vitest'
import {
  MAX_CHEAT_SHEET_SECTIONS,
  MAX_INTERVIEW_QUESTIONS,
  MAX_MIND_MAP_DEPTH,
  MAX_MIND_MAP_LABEL,
  MAX_STUDY_TEXT,
  normalizeStudyKit,
  parseStudyArtifact,
  studyKitPatchFromArtifact,
} from '@/utils/study/parse-study'

function json(value: unknown): string {
  return JSON.stringify(value)
}

describe('parseStudyArtifact — question cards', () => {
  const valid = {
    cards: [
      {
        id: 'owned-value',
        prompt: 'Which trait owns a value at compile time?',
        kind: 'choice',
        choices: ['Copy', 'Sized', 'Clone'],
        answer: 'Sized',
        explanation: 'Sized marks types with a known size.',
      },
      {
        id: 'borrow-checker',
        prompt: 'What enforces borrow rules?',
        kind: 'input',
        answer: 'the borrow checker',
        acceptedAnswers: ['borrow checker'],
      },
    ],
  }

  it('accepts a bare array or a wrapped collection', () => {
    expect(parseStudyArtifact('question-cards', json(valid)).ok).toBe(true)
    expect(parseStudyArtifact('question-cards', json(valid.cards)).ok).toBe(true)
  })

  it('extracts JSON from a fenced reply', () => {
    const result = parseStudyArtifact(
      'question-cards',
      `\`\`\`json\n${json(valid)}\n\`\`\``,
    )
    expect(result.ok).toBe(true)
    if (result.ok && result.artifact.kind === 'question-cards') {
      expect(result.artifact.cards).toHaveLength(2)
      expect(result.artifact.cards[0].choices).toEqual(['Copy', 'Sized', 'Clone'])
    }
  })

  it('rejects a reply with no JSON', () => {
    const result = parseStudyArtifact('question-cards', 'I cannot help with that.')
    expect(result).toMatchObject({ ok: false, reason: 'no-json' })
  })

  it('rejects malformed JSON', () => {
    const result = parseStudyArtifact('question-cards', '{"cards": [')
    expect(result).toMatchObject({ ok: false, reason: 'invalid-json' })
  })

  it('rejects an empty collection', () => {
    const result = parseStudyArtifact('question-cards', json({ cards: [] }))
    expect(result).toMatchObject({ ok: false, reason: 'schema' })
  })

  it('rejects a choice card whose answer is not one of its choices', () => {
    const result = parseStudyArtifact(
      'question-cards',
      json({
        cards: [
          {
            id: 'x',
            prompt: 'Pick one',
            kind: 'choice',
            choices: ['A', 'B'],
            answer: 'C',
          },
        ],
      }),
    )
    expect(result).toMatchObject({ ok: false, reason: 'schema' })
    if (!result.ok) expect(result.errors?.join(' ')).toContain('one of the choices')
  })

  it('rejects duplicate ids', () => {
    const duplicate = {
      cards: [valid.cards[0], { ...valid.cards[1], id: valid.cards[0].id }],
    }
    const result = parseStudyArtifact('question-cards', json(duplicate))
    expect(result).toMatchObject({ ok: false, reason: 'schema' })
    if (!result.ok) expect(result.errors?.join(' ')).toContain('duplicated')
  })

  it('rejects a blank prompt', () => {
    const result = parseStudyArtifact(
      'question-cards',
      json({ cards: [{ ...valid.cards[0], prompt: '   ' }] }),
    )
    expect(result).toMatchObject({ ok: false, reason: 'schema' })
  })
})

describe('parseStudyArtifact — interview questions', () => {
  const valid = {
    questions: [
      {
        id: 'tradeoffs',
        question: 'When would you reach for an Arc?',
        answer: 'When ownership must be shared across threads.',
        tips: ['Mention Send and Sync.'],
      },
    ],
  }

  it('accepts valid questions and defaults missing tips', () => {
    const result = parseStudyArtifact('interview-questions', json(valid))
    expect(result.ok).toBe(true)
    if (result.ok && result.artifact.kind === 'interview-questions') {
      expect(result.artifact.questions[0].tips).toEqual(['Mention Send and Sync.'])
    }

    const withoutTips = parseStudyArtifact(
      'interview-questions',
      json({ questions: [{ ...valid.questions[0], tips: undefined }] }),
    )
    expect(withoutTips.ok).toBe(true)
    if (withoutTips.ok && withoutTips.artifact.kind === 'interview-questions') {
      expect(withoutTips.artifact.questions[0].tips).toEqual([])
    }
  })

  it('rejects more questions than the cap', () => {
    const questions = Array.from({ length: MAX_INTERVIEW_QUESTIONS + 1 }, (_, index) => ({
      id: `q${index}`,
      question: `Question ${index}`,
      answer: 'Answer',
      tips: [],
    }))
    const result = parseStudyArtifact('interview-questions', json({ questions }))
    expect(result).toMatchObject({ ok: false, reason: 'schema' })
  })
})

describe('parseStudyArtifact — study cards', () => {
  it('accepts a valid deck', () => {
    const result = parseStudyArtifact(
      'study-cards',
      json({ cards: [{ id: 'ownership', front: 'Ownership', back: 'One owner at a time.' }] }),
    )
    expect(result.ok).toBe(true)
    if (result.ok && result.artifact.kind === 'study-cards') {
      expect(result.artifact.cards[0]).toEqual({
        id: 'ownership',
        front: 'Ownership',
        back: 'One owner at a time.',
      })
    }
  })

  it('rejects a card missing its back', () => {
    const result = parseStudyArtifact(
      'study-cards',
      json({ cards: [{ id: 'x', front: 'Front', back: '  ' }] }),
    )
    expect(result).toMatchObject({ ok: false, reason: 'schema' })
  })
})

describe('parseStudyArtifact — mind map', () => {
  const root = {
    id: 'rust',
    label: 'Rust',
    children: [
      {
        id: 'ownership',
        label: 'Ownership',
        children: [{ id: 'borrowing', label: 'Borrowing', children: [] }],
      },
    ],
  }

  it('accepts a wrapped root and a bare root', () => {
    expect(parseStudyArtifact('mind-map', json({ root })).ok).toBe(true)
    expect(parseStudyArtifact('mind-map', json(root)).ok).toBe(true)
  })

  it('rejects a duplicated node id', () => {
    const duplicate = {
      root: {
        ...root,
        children: [root.children[0], { ...root.children[0], label: 'Again' }],
      },
    }
    const result = parseStudyArtifact('mind-map', json(duplicate))
    expect(result).toMatchObject({ ok: false, reason: 'schema' })
    if (!result.ok) expect(result.errors?.join(' ')).toContain('duplicated')
  })

  it('rejects a map deeper than the cap', () => {
    let node: Record<string, unknown> = { id: 'leaf', label: 'Leaf', children: [] }
    for (let depth = 0; depth <= MAX_MIND_MAP_DEPTH; depth += 1) {
      node = { id: `n${depth}`, label: `Level ${depth}`, children: [node] }
    }
    const result = parseStudyArtifact('mind-map', json({ root: node }))
    expect(result).toMatchObject({ ok: false, reason: 'schema' })
    if (!result.ok) expect(result.errors?.join(' ')).toContain('maximum mind-map depth')
  })
})

describe('parseStudyArtifact — cheat sheet', () => {
  const valid = {
    sections: [
      { title: 'Borrowing', points: ['Only one mutable borrow at a time.'] },
      { title: 'Ownership', points: ['A value has exactly one owner.'] },
    ],
  }

  it('accepts a bare array or a wrapped collection', () => {
    expect(parseStudyArtifact('cheat-sheet', json(valid)).ok).toBe(true)
    expect(parseStudyArtifact('cheat-sheet', json(valid.sections)).ok).toBe(true)
  })

  it('rejects an empty section list', () => {
    expect(parseStudyArtifact('cheat-sheet', json({ sections: [] }))).toMatchObject({
      ok: false,
      reason: 'schema',
    })
  })

  it('rejects a blank title', () => {
    const result = parseStudyArtifact(
      'cheat-sheet',
      json({ sections: [{ title: '  ', points: ['a point'] }] }),
    )
    expect(result).toMatchObject({ ok: false, reason: 'schema' })
  })

  it('rejects a section with no bullet points', () => {
    const result = parseStudyArtifact(
      'cheat-sheet',
      json({ sections: [{ title: 'Borrowing', points: [] }] }),
    )
    expect(result).toMatchObject({ ok: false, reason: 'schema' })
    if (!result.ok) expect(result.errors?.join(' ')).toContain('at least one point')
  })

  it('rejects a non-string bullet point', () => {
    const result = parseStudyArtifact(
      'cheat-sheet',
      json({ sections: [{ title: 'Borrowing', points: ['ok', 42] }] }),
    )
    expect(result).toMatchObject({ ok: false, reason: 'schema' })
  })

  it('rejects more sections than the cap', () => {
    const sections = Array.from({ length: MAX_CHEAT_SHEET_SECTIONS + 1 }, (_, index) => ({
      title: `Section ${index}`,
      points: ['a point'],
    }))
    expect(parseStudyArtifact('cheat-sheet', json({ sections }))).toMatchObject({
      ok: false,
      reason: 'schema',
    })
  })
})

describe('studyKitPatchFromArtifact', () => {
  it('creates an empty progress map for each artifact', () => {
    expect(
      studyKitPatchFromArtifact({
        kind: 'question-cards',
        cards: [{ id: 'a', prompt: 'p', kind: 'input', answer: 'a' }],
      }),
    ).toEqual({
      questionCards: { cards: [{ id: 'a', prompt: 'p', kind: 'input', answer: 'a' }], attempts: {} },
    })

    expect(
      studyKitPatchFromArtifact({
        kind: 'interview-questions',
        questions: [{ id: 'q', question: 'q', answer: 'a', tips: [] }],
      }),
    ).toEqual({
      interviewQuestions: {
        questions: [{ id: 'q', question: 'q', answer: 'a', tips: [] }],
        marks: {},
      },
    })

    expect(
      studyKitPatchFromArtifact({
        kind: 'study-cards',
        cards: [{ id: 'c', front: 'f', back: 'b' }],
      }),
    ).toEqual({ studyCards: { cards: [{ id: 'c', front: 'f', back: 'b' }], marks: {} } })

    expect(
      studyKitPatchFromArtifact({
        kind: 'mind-map',
        mindMap: { root: { id: 'r', label: 'R', children: [] } },
      }),
    ).toEqual({ mindMap: { root: { id: 'r', label: 'R', children: [] } } })

    expect(
      studyKitPatchFromArtifact({
        kind: 'cheat-sheet',
        cheatSheet: { sections: [{ title: 'T', points: ['p'] }] },
      }),
    ).toEqual({ cheatSheet: { sections: [{ title: 'T', points: ['p'] }] } })
  })
})

describe('normalizeStudyKit', () => {
  it('returns an empty kit for anything that is not an object', () => {
    expect(normalizeStudyKit(undefined)).toEqual({})
    expect(normalizeStudyKit('nope')).toEqual({})
    expect(normalizeStudyKit([])).toEqual({})
  })

  it('drops invalid artifacts while keeping valid siblings', () => {
    const kit = normalizeStudyKit({
      questionCards: { cards: [] },
      studyCards: { cards: [{ id: 'ok', front: 'Front', back: 'Back' }] },
    })

    expect(kit.questionCards).toBeUndefined()
    expect(kit.studyCards?.cards).toHaveLength(1)
  })

  it('truncates over-long text instead of trusting storage', () => {
    const kit = normalizeStudyKit({
      studyCards: {
        cards: [{ id: 'c', front: 'x'.repeat(MAX_STUDY_TEXT + 50), back: 'b' }],
      },
    })
    expect(kit.studyCards?.cards[0].front).toHaveLength(MAX_STUDY_TEXT)
  })

  it('truncates a long mind-map label', () => {
    const kit = normalizeStudyKit({
      mindMap: { root: { id: 'r', label: 'x'.repeat(MAX_MIND_MAP_LABEL + 20), children: [] } },
    })
    expect(kit.mindMap?.root.label).toHaveLength(MAX_MIND_MAP_LABEL)
  })

  it('drops attempts and marks that point at unknown ids or bad values', () => {
    const kit = normalizeStudyKit({
      questionCards: {
        cards: [{ id: 'a', prompt: 'p', kind: 'input', answer: 'a' }],
        attempts: {
          a: { answer: 'a', correct: true },
          ghost: { answer: 'x', correct: true },
          a2: { answer: 42, correct: true },
        },
      },
      interviewQuestions: {
        questions: [{ id: 'q', question: 'q', answer: 'a', tips: [] }],
        marks: { q: 'review', ghost: 'confident' },
      },
      studyCards: {
        cards: [{ id: 'c', front: 'f', back: 'b' }],
        marks: { c: 'known' },
      },
    })

    expect(kit.questionCards?.attempts).toEqual({ a: { answer: 'a', correct: true } })
    expect(kit.interviewQuestions?.marks).toEqual({ q: 'review' })
    expect(kit.studyCards?.marks).toEqual({ c: 'known' })
  })

  it('drops a choice card whose answer no longer matches its choices', () => {
    const kit = normalizeStudyKit({
      questionCards: {
        cards: [
          { id: 'bad', prompt: 'p', kind: 'choice', choices: ['A', 'B'], answer: 'C' },
        ],
      },
    })
    expect(kit.questionCards).toBeUndefined()
  })

  it('drops duplicate ids while keeping the first card', () => {
    const kit = normalizeStudyKit({
      studyCards: {
        cards: [
          { id: 'same', front: 'first', back: 'b' },
          { id: 'same', front: 'second', back: 'b' },
        ],
      },
    })
    expect(kit.studyCards?.cards).toEqual([{ id: 'same', front: 'first', back: 'b' }])
  })

  it('accepts a bare mind-map root', () => {
    const kit = normalizeStudyKit({
      mindMap: { id: 'r', label: 'Root', children: [] },
    })
    expect(kit.mindMap).toEqual({ root: { id: 'r', label: 'Root', children: [] } })
  })

  it('normalizes a persisted cheat sheet and drops blank points', () => {
    const kit = normalizeStudyKit({
      cheatSheet: {
        sections: [{ title: '  Borrowing  ', points: [' point ', '', 42, 'second'] }],
      },
    })
    expect(kit.cheatSheet).toEqual({
      sections: [{ title: 'Borrowing', points: ['point', 'second'] }],
    })
  })

  it('drops a malformed persisted cheat sheet while keeping siblings and marks', () => {
    const kit = normalizeStudyKit({
      cheatSheet: {
        sections: [
          { title: '  ', points: ['orphan'] },
          { title: 'Empty', points: [] },
        ],
      },
      studyCards: {
        cards: [{ id: 's', front: 'Front', back: 'Back' }],
        marks: { s: 'known' },
      },
    })

    expect(kit.cheatSheet).toBeUndefined()
    expect(kit.studyCards?.cards).toHaveLength(1)
    expect(kit.studyCards?.marks).toEqual({ s: 'known' })
  })

  it('caps persisted cheat-sheet sections and points', () => {
    const kit = normalizeStudyKit({
      cheatSheet: {
        sections: Array.from({ length: MAX_CHEAT_SHEET_SECTIONS + 10 }, (_, index) => ({
          title: `Section ${index}`,
          points: ['p'],
        })),
      },
    })
    expect(kit.cheatSheet?.sections).toHaveLength(MAX_CHEAT_SHEET_SECTIONS)
  })
})
