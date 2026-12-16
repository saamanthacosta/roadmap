import { describe, expect, it } from 'vitest'
import { extractJsonCandidate, parseRoadmap } from '@/utils/roadmap/parse-roadmap'
import { roadmapEdges, type Roadmap } from '@/types/roadmap'

const VALID = {
  title: 'Learn TypeScript',
  topic: 'TypeScript',
  summary: 'From the basics to type-level programming.',
  nodes: [
    {
      id: 'basics',
      title: 'Language basics',
      summary: 'Types, narrowing and modules.',
      duration: '2 hours',
      difficulty: 'beginner',
      resources: [{ title: 'TypeScript Handbook', url: 'https://www.typescriptlang.org/docs/' }],
      prerequisites: [],
    },
    {
      id: 'generics',
      title: 'Generics',
      summary: 'Write reusable, type-safe abstractions.',
      duration: '1 week',
      difficulty: 'intermediate',
      resources: [],
      prerequisites: ['basics'],
    },
    {
      id: 'type-level',
      title: 'Type-level programming',
      summary: 'Conditional and mapped types.',
      duration: '2 weeks',
      difficulty: 'advanced',
      resources: [{ title: 'Type Challenges' }],
      prerequisites: ['generics'],
    },
  ],
}

/** A serialized payload, optionally mutated to exercise one failure. */
// Tests deliberately mutate the fixture with arbitrary shapes to exercise validation.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function payload(mutate?: (raw: Record<string, any>) => void): string {
  const copy = JSON.parse(JSON.stringify(VALID))
  mutate?.(copy)
  return JSON.stringify(copy)
}

describe('extractJsonCandidate', () => {
  it('returns the bare object unchanged', () => {
    const text = payload()
    expect(extractJsonCandidate(text)).toBe(text)
  })

  it('strips a ```json fence', () => {
    const text = `\`\`\`json\n${payload()}\n\`\`\``
    expect(extractJsonCandidate(text)).toBe(payload())
  })

  it('strips a bare fence', () => {
    const text = `\`\`\`\n${payload()}\n\`\`\``
    expect(extractJsonCandidate(text)).toBe(payload())
  })

  it('finds the first balanced object inside prose', () => {
    const text = `Here is your roadmap:\n${payload()}\nEnjoy!`
    expect(extractJsonCandidate(text)).toBe(payload())
  })

  it('is not fooled by braces or escaped quotes inside strings', () => {
    const text = 'prefix {"summary":"a { brace and a \\" quote","ok":true} suffix {ignored}'
    expect(extractJsonCandidate(text)).toBe('{"summary":"a { brace and a \\" quote","ok":true}')
  })

  it('returns the truncated tail when an object never closes', () => {
    expect(extractJsonCandidate('prose {"title": "x"')).toBe('{"title": "x"')
  })

  it('returns undefined when there is no object at all', () => {
    expect(extractJsonCandidate('Sorry, I cannot help with that.')).toBeUndefined()
  })
})

describe('parseRoadmap — accepted payloads', () => {
  it('accepts a bare JSON object', () => {
    const result = parseRoadmap(payload())

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.roadmap.title).toBe('Learn TypeScript')
      expect(result.roadmap.nodes).toHaveLength(3)
      expect(result.roadmap.nodes[2]?.prerequisites).toEqual(['generics'])
    }
  })

  it('accepts a fenced payload', () => {
    expect(parseRoadmap(`\`\`\`json\n${payload()}\n\`\`\``)).toEqual(parseRoadmap(payload()))
  })

  it('accepts a prose-wrapped payload', () => {
    expect(parseRoadmap(`Here is your roadmap: ${payload()} Enjoy!`)).toEqual(parseRoadmap(payload()))
  })

  it('trims strings and drops an empty optional url', () => {
    const result = parseRoadmap(
      payload((raw) => {
        raw.title = '  Padded title  '
        raw.nodes[0].resources[0].url = '   '
      }),
    )

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.roadmap.title).toBe('Padded title')
      expect(result.roadmap.nodes[0]?.resources[0]).toEqual({ title: 'TypeScript Handbook' })
    }
  })

  it('allows an omitted summary and an empty resources array', () => {
    const result = parseRoadmap(
      payload((raw) => {
        delete raw.summary
        raw.nodes[0].resources = []
      }),
    )

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.roadmap.summary).toBeUndefined()
      expect(result.roadmap.nodes[0]?.resources).toEqual([])
    }
  })
})

describe('parseRoadmap — extraction failures', () => {
  it('reports no-json for a refusal', () => {
    const result = parseRoadmap('I am sorry, but I cannot help with that request.')

    expect(result).toMatchObject({ ok: false, reason: 'no-json' })
    if (!result.ok) expect(result.message).toMatch(/does not contain a JSON object/i)
  })

  it('reports invalid-json for a trailing comma', () => {
    const result = parseRoadmap('{"title":"x","topic":"y","nodes":[],}')

    expect(result).toMatchObject({ ok: false, reason: 'invalid-json' })
    if (!result.ok) expect(result.message).toMatch(/malformed JSON/i)
  })

  it('reports invalid-json for unbalanced braces instead of throwing', () => {
    const result = parseRoadmap('Here you go: {"title":"x","topic":"y","nodes":[')

    expect(result).toMatchObject({ ok: false, reason: 'invalid-json' })
  })

  it('never throws on hostile input', () => {
    const inputs = ['', '   ', '{', '}', '[]', 'null', '```json\n```', '{"a":1}{"b":2}', '💥']
    for (const input of inputs) {
      expect(() => parseRoadmap(input)).not.toThrow()
    }
  })
})

describe('parseRoadmap — schema failures', () => {
  it.each([
    ['a top-level array', (raw: unknown) => [raw]],
    ['a null root', () => null],
    ['a scalar root', () => 'roadmap'],
  ])('rejects %s', (_label, make) => {
    const candidate = make(JSON.parse(JSON.stringify(VALID)))
    const result = parseRoadmap(JSON.stringify(candidate))

    expect(result).toMatchObject({ ok: false, reason: 'schema' })
    if (!result.ok) expect(result.errors?.length).toBeGreaterThan(0)
  })

  it('rejects a missing title', () => {
    const result = parseRoadmap(payload((raw) => delete raw.title))

    expect(result).toMatchObject({ ok: false, reason: 'schema' })
    if (!result.ok) expect(result.errors).toContain('title must be a string')
  })

  it('rejects a blank topic', () => {
    const result = parseRoadmap(payload((raw) => (raw.topic = '   ')))

    expect(result).toMatchObject({ ok: false, reason: 'schema' })
    if (!result.ok) expect(result.errors).toContain('topic must not be blank')
  })

  it('rejects a non-string summary', () => {
    const result = parseRoadmap(payload((raw) => (raw.summary = 42)))

    expect(result).toMatchObject({ ok: false, reason: 'schema' })
    if (!result.ok) expect(result.errors).toContain('summary must be a string when present')
  })

  it('rejects a non-array nodes field', () => {
    const result = parseRoadmap(payload((raw) => (raw.nodes = {})))

    expect(result).toMatchObject({ ok: false, reason: 'schema' })
    if (!result.ok) expect(result.errors).toContain('nodes must be an array')
  })

  it('rejects empty nodes', () => {
    const result = parseRoadmap(payload((raw) => (raw.nodes = [])))

    expect(result).toMatchObject({ ok: false, reason: 'schema' })
    if (!result.ok) expect(result.errors).toContain('nodes must contain at least one node')
  })

  it('rejects a non-object node', () => {
    const result = parseRoadmap(payload((raw) => (raw.nodes[1] = 'generics')))

    expect(result).toMatchObject({ ok: false, reason: 'schema' })
    if (!result.ok) expect(result.errors).toContain('nodes[1] must be an object')
  })

  it('rejects a blank node title', () => {
    const result = parseRoadmap(payload((raw) => (raw.nodes[0].title = ' ')))

    expect(result).toMatchObject({ ok: false, reason: 'schema' })
    if (!result.ok) expect(result.errors).toContain('nodes[0].title must not be blank')
  })

  it('rejects a missing duration', () => {
    const result = parseRoadmap(payload((raw) => delete raw.nodes[0].duration))

    expect(result).toMatchObject({ ok: false, reason: 'schema' })
    if (!result.ok) expect(result.errors).toContain('nodes[0].duration must be a string')
  })

  it('rejects a non-kebab-case id', () => {
    const result = parseRoadmap(payload((raw) => (raw.nodes[0].id = 'Language Basics')))

    expect(result).toMatchObject({ ok: false, reason: 'schema' })
    if (!result.ok) expect(result.errors?.join(' ')).toMatch(/nodes\[0\]\.id .* must be kebab-case/)
  })

  it('rejects an unknown difficulty', () => {
    const result = parseRoadmap(payload((raw) => (raw.nodes[0].difficulty = 'expert')))

    expect(result).toMatchObject({ ok: false, reason: 'schema' })
    if (!result.ok) {
      expect(result.errors).toContain('nodes[0].difficulty must be one of beginner, intermediate, advanced')
    }
  })

  it('rejects a non-array resources field', () => {
    const result = parseRoadmap(payload((raw) => (raw.nodes[0].resources = 'handbook')))

    expect(result).toMatchObject({ ok: false, reason: 'schema' })
    if (!result.ok) expect(result.errors).toContain('nodes[0].resources must be an array')
  })

  it('rejects a resource without a title', () => {
    const result = parseRoadmap(payload((raw) => (raw.nodes[0].resources[0].title = '')))

    expect(result).toMatchObject({ ok: false, reason: 'schema' })
    if (!result.ok) expect(result.errors).toContain('nodes[0].resources[0].title must not be blank')
  })

  it('rejects a non-string resource url', () => {
    const result = parseRoadmap(payload((raw) => (raw.nodes[0].resources[0].url = 42)))

    expect(result).toMatchObject({ ok: false, reason: 'schema' })
    if (!result.ok) {
      expect(result.errors).toContain('nodes[0].resources[0].url must be a string when present')
    }
  })

  it('rejects a non-array prerequisites field', () => {
    const result = parseRoadmap(payload((raw) => (raw.nodes[1].prerequisites = 'basics')))

    expect(result).toMatchObject({ ok: false, reason: 'schema' })
    if (!result.ok) expect(result.errors).toContain('nodes[1].prerequisites must be an array')
  })

  it('rejects a non-string prerequisite', () => {
    const result = parseRoadmap(payload((raw) => (raw.nodes[1].prerequisites = [1])))

    expect(result).toMatchObject({ ok: false, reason: 'schema' })
    if (!result.ok) expect(result.errors).toContain('nodes[1].prerequisites[0] must be a string')
  })

  it('collects every problem rather than stopping at the first', () => {
    const result = parseRoadmap(
      payload((raw) => {
        raw.title = ''
        raw.nodes[0].difficulty = 'expert'
      }),
    )

    expect(result).toMatchObject({ ok: false, reason: 'schema' })
    if (!result.ok) expect(result.errors?.length).toBeGreaterThanOrEqual(2)
  })
})

describe('parseRoadmap — graph invariants', () => {
  it('rejects duplicate node ids', () => {
    const result = parseRoadmap(payload((raw) => (raw.nodes[1].id = 'basics')))

    expect(result).toMatchObject({ ok: false, reason: 'schema' })
    if (!result.ok) expect(result.errors).toContain('duplicate node id "basics"')
  })

  it('rejects a self-prerequisite', () => {
    const result = parseRoadmap(payload((raw) => raw.nodes[0].prerequisites.push('basics')))

    expect(result).toMatchObject({ ok: false, reason: 'schema' })
    if (!result.ok) {
      expect(result.errors).toContain('node "basics" cannot list itself as a prerequisite')
    }
  })

  it('rejects a prerequisite that references an unknown id', () => {
    const result = parseRoadmap(payload((raw) => raw.nodes[2].prerequisites.push('missing')))

    expect(result).toMatchObject({ ok: false, reason: 'schema' })
    if (!result.ok) {
      expect(result.errors).toContain('node "type-level" references unknown prerequisite "missing"')
    }
  })

  it('rejects a cycle and names the nodes', () => {
    const result = parseRoadmap(
      payload((raw) => {
        raw.nodes[0].prerequisites = ['type-level']
      }),
    )

    expect(result).toMatchObject({ ok: false, reason: 'schema' })
    if (!result.ok) {
      const cycleError = result.errors?.find((error) => error.startsWith('prerequisite cycle:'))
      expect(cycleError).toBeDefined()
      expect(cycleError).toContain('basics')
      expect(cycleError).toContain('generics')
      expect(cycleError).toContain('type-level')
    }
  })

  it('rejects a two-node cycle', () => {
    const result = parseRoadmap(payload((raw) => (raw.nodes[0].prerequisites = ['generics'])))

    expect(result).toMatchObject({ ok: false, reason: 'schema' })
    if (!result.ok) expect(result.errors?.join(' ')).toMatch(/prerequisite cycle: .*generics/)
  })

  it('accepts a diamond (two nodes sharing a prerequisite)', () => {
    const result = parseRoadmap(
      payload((raw) => {
        raw.nodes[1].prerequisites = ['basics']
        raw.nodes[2].prerequisites = ['basics', 'generics']
      }),
    )

    expect(result.ok).toBe(true)
  })
})

describe('roadmapEdges', () => {
  const roadmap: Roadmap = {
    title: 't',
    topic: 't',
    nodes: [
      { id: 'a', title: 'A', summary: 'a', duration: '1h', difficulty: 'beginner', resources: [], prerequisites: [] },
      { id: 'b', title: 'B', summary: 'b', duration: '1h', difficulty: 'beginner', resources: [], prerequisites: ['a'] },
      {
        id: 'c',
        title: 'C',
        summary: 'c',
        duration: '1h',
        difficulty: 'beginner',
        resources: [],
        prerequisites: ['a', 'b', 'a'],
      },
    ],
  }

  it('maps prerequisites to prerequisite → node edges', () => {
    expect(roadmapEdges(roadmap)).toEqual([
      { from: 'a', to: 'b' },
      { from: 'a', to: 'c' },
      { from: 'b', to: 'c' },
    ])
  })

  it('returns no edges when no node has prerequisites', () => {
    expect(roadmapEdges({ ...roadmap, nodes: [roadmap.nodes[0]!] })).toEqual([])
  })
})
