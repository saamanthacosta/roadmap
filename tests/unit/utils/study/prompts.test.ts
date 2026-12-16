import { describe, expect, it } from 'vitest'
import type { Roadmap } from '@/types/roadmap'
import type { RoadmapChatMessage } from '@/hooks/streaming/use-chat-stream'
import {
  ANSWER_FEEDBACK_SYSTEM_PROMPT,
  STUDY_TRANSCRIPT_TURNS,
  buildAnswerFeedbackPrompt,
  buildStudySystemPrompt,
  buildStudyUserPrompt,
} from '@/utils/study/prompts'
import { STUDY_ARTIFACT_IDS } from '@/types/study'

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

describe('buildStudySystemPrompt', () => {
  it.each(STUDY_ARTIFACT_IDS)('is JSON-only and names its schema (%s)', (artifact) => {
    const prompt = buildStudySystemPrompt(artifact)

    expect(prompt).toContain('Reply with JSON only')
    expect(prompt).toContain('Schema:')
    expect(prompt).not.toMatch(/```/)
  })

  it('asks for the right collection per artifact', () => {
    expect(buildStudySystemPrompt('question-cards')).toContain('"cards"')
    expect(buildStudySystemPrompt('interview-questions')).toContain('"questions"')
    expect(buildStudySystemPrompt('study-cards')).toContain('"cards"')
    expect(buildStudySystemPrompt('mind-map')).toContain('"root"')
    expect(buildStudySystemPrompt('cheat-sheet')).toContain('"sections"')
  })

  it('describes the cheat-sheet section shape and non-empty points', () => {
    const prompt = buildStudySystemPrompt('cheat-sheet')
    expect(prompt).toContain('"title"')
    expect(prompt).toContain('"points"')
    expect(prompt).toContain('non-empty array')
  })
})

describe('buildStudyUserPrompt', () => {
  const transcript: RoadmapChatMessage[] = [
    { role: 'user', content: 'Learn Rust' },
    { role: 'assistant', content: 'Here is your roadmap.' },
  ]

  it('includes the roadmap and the transcript', () => {
    const prompt = buildStudyUserPrompt({
      artifact: 'study-cards',
      roadmap,
      transcript,
    })

    expect(prompt).toContain(JSON.stringify(roadmap))
    expect(prompt).toContain('Learner: Learn Rust')
    expect(prompt).toContain('Assistant: Here is your roadmap.')
  })

  it('handles an empty transcript', () => {
    expect(
      buildStudyUserPrompt({ artifact: 'mind-map', roadmap, transcript: [] }),
    ).toContain('(no conversation yet)')
  })

  it('keeps only the most recent turns', () => {
    const many: RoadmapChatMessage[] = Array.from(
      { length: STUDY_TRANSCRIPT_TURNS + 4 },
      (_, index) => ({ role: 'user', content: `turn ${index}` }),
    )
    const prompt = buildStudyUserPrompt({
      artifact: 'question-cards',
      roadmap,
      transcript: many,
    })

    expect(prompt).not.toContain('turn 0')
    expect(prompt).toContain(`turn ${many.length - 1}`)
  })

  it('truncates very long turns', () => {
    const prompt = buildStudyUserPrompt({
      artifact: 'question-cards',
      roadmap,
      transcript: [{ role: 'user', content: 'x'.repeat(5000) }],
    })
    expect(prompt.length).toBeLessThan(5000)
  })

  it('names the cheat-sheet goal instead of falling back to the mind map', () => {
    const prompt = buildStudyUserPrompt({
      artifact: 'cheat-sheet',
      roadmap,
      transcript: [],
    })
    expect(prompt).toContain('cheat sheet')
    expect(prompt).not.toContain('single-root mind map')
  })

  it('keeps the mind-map goal on the mind-map branch', () => {
    expect(
      buildStudyUserPrompt({ artifact: 'mind-map', roadmap, transcript: [] }),
    ).toContain('single-root mind map')
  })
})

describe('answer feedback prompt', () => {
  it('is plain text and never asks for JSON', () => {
    expect(ANSWER_FEEDBACK_SYSTEM_PROMPT).toContain('plain text only')
    expect(ANSWER_FEEDBACK_SYSTEM_PROMPT).toContain('Never change')
    expect(ANSWER_FEEDBACK_SYSTEM_PROMPT).not.toContain('JSON object')
  })

  it('carries the question, answer and local verdict', () => {
    const prompt = buildAnswerFeedbackPrompt({
      roadmap,
      question: {
        id: 'q',
        prompt: 'What is ownership?',
        kind: 'input',
        answer: 'One owner at a time.',
      },
      answer: 'A value has one owner.',
      correct: true,
    })

    expect(prompt).toContain('Roadmap topic: Rust')
    expect(prompt).toContain('Question: What is ownership?')
    expect(prompt).toContain('Learner answer: A value has one owner.')
    expect(prompt).toContain('marked this correct')
  })
})
