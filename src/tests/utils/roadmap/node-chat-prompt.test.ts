import { describe, expect, it } from 'vitest'
import { buildNodeChatSystemPrompt } from '@/utils/roadmap/node-chat-prompt'
import type { Roadmap } from '@/types/roadmap'

const ROADMAP: Roadmap = {
  title: 'Learn FastAPI',
  topic: 'FastAPI',
  summary: 'A practical path to async Python APIs.',
  nodes: [
    {
      id: 'python-basics',
      title: 'Python basics',
      summary: 'Variables, functions and classes.',
      duration: '1 week',
      difficulty: 'beginner',
      resources: [],
      prerequisites: [],
    },
    {
      id: 'async-runtimes',
      title: 'Async runtimes',
      summary: 'Understand the event loop and async Python.',
      duration: '2 hours',
      difficulty: 'intermediate',
      resources: [
        { title: 'FastAPI docs', url: 'https://fastapi.tiangolo.com' },
        { title: 'asyncio primer' },
      ],
      prerequisites: ['python-basics'],
    },
  ],
}

const NODE = ROADMAP.nodes[1]

function promptForNode(node = NODE): string {
  return buildNodeChatSystemPrompt({ roadmap: ROADMAP, node })
}

describe('buildNodeChatSystemPrompt', () => {
  it('includes the roadmap title, topic and summary', () => {
    const prompt = promptForNode()
    expect(prompt).toContain('Roadmap: Learn FastAPI')
    expect(prompt).toContain('Topic: FastAPI')
    expect(prompt).toContain('Roadmap summary: A practical path to async Python APIs.')
  })

  it('includes the whole node: title, summary, duration and difficulty', () => {
    const prompt = promptForNode()
    expect(prompt).toContain('Title: Async runtimes')
    expect(prompt).toContain('Summary: Understand the event loop and async Python.')
    expect(prompt).toContain('Duration: 2 hours')
    expect(prompt).toContain('Difficulty: intermediate')
  })

  it('lists resources with their optional URLs', () => {
    const prompt = promptForNode()
    expect(prompt).toContain('- FastAPI docs (https://fastapi.tiangolo.com)')
    expect(prompt).toContain('- asyncio primer')
  })

  it('resolves prerequisite ids to their roadmap titles', () => {
    expect(promptForNode()).toContain('- Python basics')
    expect(promptForNode()).not.toContain('- python-basics')
  })

  it('marks a starting step as having no prerequisites and no resources', () => {
    const prompt = promptForNode(ROADMAP.nodes[0])
    expect(prompt).toContain('- None — this is a starting step.')
    expect(prompt).toContain('- None')
  })

  it('asks for prose only and forbids the roadmap JSON contract', () => {
    const prompt = promptForNode()
    expect(prompt).toContain('Reply in plain prose.')
    expect(prompt).toContain('Do not return JSON')
    expect(prompt).toContain('roadmap object')
  })

  it('forbids the off-topic sentinel so prose is never classified as a refusal', () => {
    const prompt = promptForNode()
    expect(prompt).toContain('Never emit an OFF_TOPIC: sentinel.')
  })
})
