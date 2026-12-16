import { describe, expect, it } from 'vitest'
import { FALLBACK_FILENAME_SLUG } from '@/utils/roadmap/export-file'
import type { Roadmap } from '@/types/roadmap'
import {
  buildStudyPlanLines,
  paginateStudyPlan,
  studyPlanFilename,
  type StudyPlanLine,
} from '@/services/study/export-session-pdf'
import type { StudyKit } from '@/types/study'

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
    {
      id: 'borrowing',
      title: 'Borrowing',
      summary: 'References without ownership transfer.',
      duration: '3 hours',
      difficulty: 'intermediate',
      resources: [],
      prerequisites: ['ownership'],
    },
  ],
}

const kit: StudyKit = {
  questionCards: {
    cards: [
      {
        id: 'q',
        prompt: 'Which trait owns a value?',
        kind: 'choice',
        choices: ['Copy', 'Sized'],
        answer: 'Sized',
        explanation: 'Sized types have a known size.',
      },
    ],
    attempts: {},
  },
  interviewQuestions: {
    questions: [
      {
        id: 'i',
        question: 'Why does Rust need ownership?',
        answer: 'To manage memory without a GC.',
        tips: ['Mention determinism.'],
      },
    ],
    marks: {},
  },
  studyCards: {
    cards: [{ id: 's', front: 'Ownership', back: 'One owner at a time.' }],
    marks: {},
  },
  mindMap: {
    root: {
      id: 'root',
      label: 'Rust',
      children: [
        {
          id: 'child',
          label: 'Ownership',
          children: [{ id: 'grandchild', label: 'Borrowing', children: [] }],
        },
      ],
    },
  },
  cheatSheet: {
    sections: [
      {
        title: 'Borrowing rules',
        points: ['One mutable borrow at a time.', 'Shared borrows are read-only.'],
      },
    ],
  },
}

function text(lines: StudyPlanLine[]): string {
  return lines.map((line) => line.text).join('\n')
}

describe('studyPlanFilename', () => {
  it('names the file from the session title', () => {
    expect(studyPlanFilename({ title: 'Learn Rust in 30 days' })).toBe(
      'study-plan-learn-rust-in-30-days.pdf',
    )
  })

  it('folds accents and drops unusable characters', () => {
    expect(studyPlanFilename({ title: 'Francês: do zero ao B1!' })).toBe(
      'study-plan-frances-do-zero-ao-b1.pdf',
    )
  })

  it('falls back to the roadmap topic', () => {
    expect(studyPlanFilename({ title: '🚀', topic: 'AWS SAA' })).toBe(
      'study-plan-aws-saa.pdf',
    )
  })

  it('falls back to the shared untitled slug', () => {
    expect(studyPlanFilename({})).toBe(`study-plan-${FALLBACK_FILENAME_SLUG}.pdf`)
  })
})

describe('buildStudyPlanLines', () => {
  it('includes the roadmap and every generated artifact', () => {
    const lines = buildStudyPlanLines({ title: 'Rust plan', roadmap, kit })
    const content = text(lines)

    expect(content).toContain('Rust plan')
    expect(content).toContain('Ownership')
    expect(content).toContain('Question cards')
    expect(content).toContain('Interview questions')
    expect(content).toContain('Study cards')
    expect(content).toContain('Mind map')
    expect(content).toContain('Cheat sheet')
    expect(content).toContain('One mutable borrow at a time.')
  })

  it('skips artifacts that are empty', () => {
    const lines = buildStudyPlanLines({
      roadmap,
      kit: { questionCards: { cards: [], attempts: {} } },
    })
    const content = text(lines)

    expect(content).not.toContain('Question cards')
    expect(content).not.toContain('Interview questions')
    expect(content).not.toContain('Mind map')
    expect(content).not.toContain('Cheat sheet')
  })

  it('renders cheat-sheet sections with indented bullet points', () => {
    const lines = buildStudyPlanLines({ roadmap, kit: { cheatSheet: kit.cheatSheet } })
    const heading = lines.find((line) => line.text === 'Cheat sheet')
    const title = lines.find((line) => line.text === 'Borrowing rules')
    const point = lines.find((line) => line.text === '• One mutable borrow at a time.')

    expect(heading?.kind).toBe('heading')
    expect(title?.indent).toBe(0)
    expect(point?.indent).toBe(1)
  })

  it('indents mind-map nodes by depth', () => {
    const lines = buildStudyPlanLines({ roadmap, kit: { mindMap: kit.mindMap } })
    const root = lines.find((line) => line.text === 'Rust')
    const child = lines.find((line) => line.text === 'Ownership')
    const grandchild = lines.find((line) => line.text === 'Borrowing')

    expect(root?.indent).toBe(0)
    expect(child?.indent).toBe(1)
    expect(grandchild?.indent).toBe(2)
  })

  it('falls back to the roadmap title when the session has none', () => {
    expect(buildStudyPlanLines({ roadmap, kit: {} })[0].text).toBe('Learn Rust')
  })
})

describe('paginateStudyPlan', () => {
  const lines: StudyPlanLine[] = Array.from({ length: 25 }, (_, index) => ({
    text: `line ${index}`,
    kind: 'body',
    indent: 0,
  }))

  it('splits long content into pages', () => {
    const pages = paginateStudyPlan(lines, 10)

    expect(pages).toHaveLength(3)
    expect(pages[0]).toHaveLength(10)
    expect(pages[2]).toHaveLength(5)
  })

  it('keeps one page when the limit is not positive', () => {
    expect(paginateStudyPlan(lines, 0)).toEqual([lines])
  })
})
