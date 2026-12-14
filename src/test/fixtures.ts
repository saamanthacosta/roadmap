/**
 * Shared fixtures for component, accessibility and E2E seed data.
 *
 * Everything is plain JSON matching the persisted shapes, so a fixture can be
 * dropped into `localStorage` or passed straight into a component without
 * normalization surprises.
 */
import { createSession, type ChatSession } from '../lib/chat/sessions'
import type { Roadmap } from '../lib/roadmap/types'
import type { LlmSettings } from '../lib/settings/llm-settings'
import type { StudyKit } from '../lib/study/types'

/** Small valid DAG: basics → ownership → async, with one optional resource. */
export const sampleRoadmap: Roadmap = {
  title: 'Rust Foundations',
  topic: 'Rust',
  summary: 'A three-step path from syntax to safe concurrency.',
  nodes: [
    {
      id: 'rust-basics',
      title: 'Rust basics',
      summary: 'Variables, functions and the module system.',
      duration: '2 hours',
      difficulty: 'beginner',
      resources: [{ title: 'The Rust Book', url: 'https://doc.rust-lang.org/book/' }],
      prerequisites: [],
    },
    {
      id: 'ownership',
      title: 'Ownership and borrowing',
      summary: 'Move semantics, references and lifetimes.',
      duration: '4 hours',
      difficulty: 'intermediate',
      resources: [],
      prerequisites: ['rust-basics'],
    },
    {
      id: 'async-rust',
      title: 'Async Rust',
      summary: 'Futures, executors and shared state.',
      duration: '1 week',
      difficulty: 'advanced',
      resources: [{ title: 'Async Book' }],
      prerequisites: ['ownership'],
    },
  ],
}

/** Every study artifact populated, with no learner progress yet. */
export const sampleStudyKit: StudyKit = {
  questionCards: {
    cards: [
      {
        id: 'question-ownership',
        prompt: 'Which value is moved when a String is assigned?',
        kind: 'input',
        answer: 'own',
        explanation: 'Assigning a String moves ownership to the new binding.',
      },
      {
        id: 'question-borrowing',
        prompt: 'What does &T create?',
        kind: 'choice',
        choices: ['A borrow', 'A copy', 'A clone'],
        answer: 'A borrow',
      },
    ],
    attempts: {},
  },
  interviewQuestions: {
    questions: [
      {
        id: 'interview-1',
        question: 'Explain the borrow checker in one minute.',
        answer: 'It enforces aliasing XOR mutability at compile time.',
        tips: ['Mention lifetimes', 'Give an example'],
      },
    ],
    marks: {},
  },
  studyCards: {
    cards: [
      { id: 'card-ownership', front: 'What is ownership?', back: 'One owner per value.' },
      { id: 'card-borrowing', front: 'What is a borrow?', back: 'A temporary reference.' },
    ],
    marks: {},
  },
  mindMap: {
    root: {
      id: 'root',
      label: 'Rust',
      children: [
        {
          id: 'child-a',
          label: 'Ownership',
          children: [{ id: 'grand-a', label: 'Borrowing', children: [] }],
        },
        { id: 'child-b', label: 'Async', children: [] },
      ],
    },
  },
  cheatSheet: {
    sections: [
      { title: 'Ownership', points: ['A value has one owner.', 'Dropping frees it.'] },
      { title: 'Borrowing', points: ['Use &T for shared reads.'] },
    ],
  },
}

/** The base kit plus one weak item per study artifact. */
export const sampleStudyKitWithProgress: StudyKit = {
  ...sampleStudyKit,
  questionCards: {
    cards: sampleStudyKit.questionCards?.cards ?? [],
    attempts: { 'question-borrowing': { answer: 'A copy', correct: false } },
  },
  studyCards: {
    cards: sampleStudyKit.studyCards?.cards ?? [],
    marks: { 'card-ownership': 'review' },
  },
  interviewQuestions: {
    questions: sampleStudyKit.interviewQuestions?.questions ?? [],
    marks: { 'interview-1': 'review' },
  },
}

/** Key-required provider, with a saved key for the masked-key UI. */
export const sampleSettings: LlmSettings = {
  providerId: 'openai',
  apiKey: 'sk-test-1234',
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
}

/** Keyless local provider: `isConfigured` is true without an API key. */
export const compatibleSettings: LlmSettings = {
  providerId: 'openai-compatible',
  apiKey: '',
  baseUrl: 'http://localhost:11434/v1',
  model: 'llama3.1',
}

/** A listed session with a settled roadmap and the full study kit. */
export const sampleChatSession: ChatSession = createSession({
  id: 'session-rust',
  title: 'Learn Rust',
  createdAt: 1_700_000_000_000,
  updatedAt: 1_700_000_100_000,
  messages: [
    { role: 'user', content: 'Learn Rust' },
    { role: 'assistant', content: '{"title":"Rust Foundations"}', streamStatus: 'done', roadmap: sampleRoadmap },
  ],
  studyKit: sampleStudyKit,
})

/** Serialize settings in the versioned payload the store persists. */
export function settingsPayload(settings: LlmSettings): string {
  return JSON.stringify({ version: 1, ...settings })
}
