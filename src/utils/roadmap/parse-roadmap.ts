/**
 * Tolerant, hand-rolled roadmap parsing.
 *
 * Models are not reliable JSON generators: a reply may be a bare object, a
 * markdown-fenced block, or an object wrapped in prose. `extractJsonCandidate()`
 * finds the payload without a dependency, and `parseRoadmap()` validates it
 * against the contract. Neither function throws — every failure is a typed
 * `RoadmapParseFailure`, so the caller can keep the raw text on screen.
 */
import type {
  Roadmap,
  RoadmapDifficulty,
  RoadmapNode,
  RoadmapParseResult,
  RoadmapResource,
} from '@/types/roadmap'

const DIFFICULTIES: readonly RoadmapDifficulty[] = ['beginner', 'intermediate', 'advanced']
const KEBAB_CASE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** A fenced block, optionally tagged with a language (` ```json `). */
const FENCE = /```[^\S\n]*[A-Za-z0-9_-]*[^\S\n]*\r?\n?([\s\S]*?)```/

/** A JSON scalar that stands alone as the whole reply (never wrapped in prose). */
const JSON_SCALAR = /^(?:true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|"(?:[^"\\]|\\.)*")$/

function isParsableJson(text: string): boolean {
  try {
    JSON.parse(text)
    return true
  } catch {
    return false
  }
}

/**
 * Slice a balanced JSON structure starting at `start`.
 *
 * Braces/brackets inside strings and escaped quotes are ignored. Returns
 * `undefined` when the structure never closes.
 */
function scanBalanced(source: string, start: number, open: string, close: string): string | undefined {
  let depth = 0
  let inString = false
  let escaped = false

  for (let i = start; i < source.length; i += 1) {
    const char = source[i]

    if (inString) {
      if (escaped) {
        escaped = false
      } else if (char === '\\') {
        escaped = true
      } else if (char === '"') {
        inString = false
      }
      continue
    }

    if (char === '"') {
      inString = true
    } else if (char === open) {
      depth += 1
    } else if (char === close) {
      depth -= 1
      if (depth === 0) return source.slice(start, i + 1)
    }
  }

  return undefined
}

/**
 * Find the JSON payload in a reply.
 *
 * Markdown fences are stripped first. A genuine JSON array that starts before
 * the first object is returned as-is, so a top-level array is rejected by the
 * validator instead of being mistaken for its first node. Arrays that do not
 * parse (prose such as `[docs]`) fall through to the first balanced object.
 * Braces inside strings and escaped quotes are ignored. When an object starts
 * but never closes, the truncated tail is returned so `JSON.parse` reports it
 * as malformed rather than as "no JSON".
 */
export function extractJsonCandidate(text: string): string | undefined {
  const fenced = FENCE.exec(text)
  const source = fenced?.[1] ?? text
  const trimmed = source.trim()

  const objectStart = source.indexOf('{')
  const arrayStart = source.indexOf('[')

  if (arrayStart !== -1 && (objectStart === -1 || arrayStart < objectStart)) {
    const arrayCandidate = scanBalanced(source, arrayStart, '[', ']')
    if (arrayCandidate !== undefined && isParsableJson(arrayCandidate)) return arrayCandidate
  }

  if (objectStart !== -1) {
    return scanBalanced(source, objectStart, '{', '}') ?? source.slice(objectStart)
  }

  return JSON_SCALAR.test(trimmed) ? trimmed : undefined
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isDifficulty(value: unknown): value is RoadmapDifficulty {
  return typeof value === 'string' && (DIFFICULTIES as readonly string[]).includes(value)
}

/** Read a required, non-blank string; record an error and return `undefined` otherwise. */
function readString(value: unknown, field: string, errors: string[]): string | undefined {
  if (typeof value !== 'string') {
    errors.push(`${field} must be a string`)
    return undefined
  }
  const trimmed = value.trim()
  if (trimmed.length === 0) {
    errors.push(`${field} must not be blank`)
    return undefined
  }
  return trimmed
}

function validateResources(
  raw: unknown,
  at: string,
  errors: string[],
): RoadmapResource[] | undefined {
  if (!Array.isArray(raw)) {
    errors.push(`${at}.resources must be an array`)
    return undefined
  }

  const resources: RoadmapResource[] = []
  let ok = true

  raw.forEach((item, index) => {
    const path = `${at}.resources[${index}]`
    if (!isPlainObject(item)) {
      errors.push(`${path} must be an object`)
      ok = false
      return
    }

    const title = readString(item.title, `${path}.title`, errors)
    let url: string | undefined
    if (item.url !== undefined) {
      if (typeof item.url !== 'string') {
        errors.push(`${path}.url must be a string when present`)
        ok = false
      } else {
        url = item.url.trim()
      }
    }

    if (title === undefined) {
      ok = false
      return
    }
    resources.push(url ? { title, url } : { title })
  })

  return ok ? resources : undefined
}

function validatePrerequisites(
  raw: unknown,
  at: string,
  errors: string[],
): string[] | undefined {
  if (!Array.isArray(raw)) {
    errors.push(`${at}.prerequisites must be an array`)
    return undefined
  }

  const prerequisites: string[] = []
  let ok = true

  raw.forEach((item, index) => {
    const value = readString(item, `${at}.prerequisites[${index}]`, errors)
    if (value === undefined) {
      ok = false
      return
    }
    if (!prerequisites.includes(value)) prerequisites.push(value)
  })

  return ok ? prerequisites : undefined
}

function validateNode(raw: unknown, index: number, errors: string[]): RoadmapNode | undefined {
  const at = `nodes[${index}]`
  if (!isPlainObject(raw)) {
    errors.push(`${at} must be an object`)
    return undefined
  }

  const id = readString(raw.id, `${at}.id`, errors)
  if (id !== undefined && !KEBAB_CASE.test(id)) {
    errors.push(`${at}.id "${id}" must be kebab-case`)
  }

  const title = readString(raw.title, `${at}.title`, errors)
  const summary = readString(raw.summary, `${at}.summary`, errors)
  const duration = readString(raw.duration, `${at}.duration`, errors)

  let difficulty: RoadmapDifficulty | undefined
  if (!isDifficulty(raw.difficulty)) {
    errors.push(`${at}.difficulty must be one of ${DIFFICULTIES.join(', ')}`)
  } else {
    difficulty = raw.difficulty
  }

  const resources = validateResources(raw.resources, at, errors)
  const prerequisites = validatePrerequisites(raw.prerequisites, at, errors)

  if (
    id === undefined ||
    title === undefined ||
    summary === undefined ||
    duration === undefined ||
    difficulty === undefined ||
    resources === undefined ||
    prerequisites === undefined
  ) {
    return undefined
  }

  return { id, title, summary, duration, difficulty, resources, prerequisites }
}

/** Dedupe key for a cycle, independent of where the walk entered it. */
function cycleKey(cycle: string[]): string {
  return cycle.slice(0, -1).slice().sort().join('\u0000')
}

/** Report prerequisite cycles once each, as a closed path (`a → b → a`). */
function findCycles(nodes: RoadmapNode[]): string[][] {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const state = new Map<string, 'visiting' | 'done'>()
  const stack: string[] = []
  const cycles: string[][] = []
  const seen = new Set<string>()

  const visit = (id: string): void => {
    const current = state.get(id)
    if (current === 'done') return
    if (current === 'visiting') {
      const start = stack.indexOf(id)
      const cycle = [...stack.slice(start), id]
      const key = cycleKey(cycle)
      if (!seen.has(key)) {
        seen.add(key)
        cycles.push(cycle)
      }
      return
    }

    state.set(id, 'visiting')
    stack.push(id)
    for (const prerequisite of byId.get(id)?.prerequisites ?? []) {
      // Self-prerequisites are reported separately; only follow real edges.
      if (prerequisite !== id && byId.has(prerequisite)) visit(prerequisite)
    }
    stack.pop()
    state.set(id, 'done')
  }

  for (const node of nodes) visit(node.id)
  return cycles
}

function validateGraph(nodes: RoadmapNode[], errors: string[]): void {
  const ids = new Set<string>()
  const duplicates = new Set<string>()

  for (const node of nodes) {
    if (ids.has(node.id)) duplicates.add(node.id)
    ids.add(node.id)
  }

  for (const id of duplicates) {
    errors.push(`duplicate node id "${id}"`)
  }

  for (const node of nodes) {
    for (const prerequisite of node.prerequisites) {
      if (prerequisite === node.id) {
        errors.push(`node "${node.id}" cannot list itself as a prerequisite`)
      } else if (!ids.has(prerequisite)) {
        errors.push(`node "${node.id}" references unknown prerequisite "${prerequisite}"`)
      }
    }
  }

  // Duplicate ids make the id → node map ambiguous, so cycle checks wait.
  if (duplicates.size > 0) return

  for (const cycle of findCycles(nodes)) {
    errors.push(`prerequisite cycle: ${cycle.join(' → ')}`)
  }
}

type ValidationResult = { roadmap: Roadmap } | { errors: string[] }

function validateRoadmap(candidate: unknown): ValidationResult {
  const errors: string[] = []

  if (!isPlainObject(candidate)) {
    return { errors: ['the roadmap must be a JSON object'] }
  }

  const title = readString(candidate.title, 'title', errors)
  const topic = readString(candidate.topic, 'topic', errors)

  let summary: string | undefined
  if (candidate.summary !== undefined) {
    if (typeof candidate.summary !== 'string') {
      errors.push('summary must be a string when present')
    } else {
      summary = candidate.summary.trim()
    }
  }

  if (!Array.isArray(candidate.nodes)) {
    errors.push('nodes must be an array')
    return { errors }
  }
  if (candidate.nodes.length === 0) {
    errors.push('nodes must contain at least one node')
    return { errors }
  }

  const nodes: RoadmapNode[] = []
  candidate.nodes.forEach((raw, index) => {
    const node = validateNode(raw, index, errors)
    if (node !== undefined) nodes.push(node)
  })

  // Graph checks only make sense on a complete node set.
  if (errors.length === 0) validateGraph(nodes, errors)

  if (errors.length > 0) return { errors }
  if (title === undefined || topic === undefined) {
    return { errors: ['title and topic are required'] }
  }

  return {
    roadmap: {
      title,
      topic,
      ...(summary !== undefined ? { summary } : {}),
      nodes,
    },
  }
}

/**
 * Turn an assistant reply into a `Roadmap`.
 *
 * Never throws: extraction, `JSON.parse` and validation failures all become
 * `{ ok: false }` with a reason, a plain-language message and, where useful,
 * per-field errors.
 */
export function parseRoadmap(text: string): RoadmapParseResult {
  try {
    const candidate = extractJsonCandidate(text)

    if (candidate === undefined) {
      return {
        ok: false,
        reason: 'no-json',
        message: 'The reply does not contain a JSON object.',
      }
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(candidate)
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'unknown parse error'
      return {
        ok: false,
        reason: 'invalid-json',
        message: `The reply contains malformed JSON: ${detail}`,
        errors: [detail],
      }
    }

    const result = validateRoadmap(parsed)
    if ('errors' in result) {
      return {
        ok: false,
        reason: 'schema',
        message:
          result.errors.length === 1
            ? result.errors[0]
            : `The roadmap JSON has ${result.errors.length} problems.`,
        errors: result.errors,
      }
    }

    return { ok: true, roadmap: result.roadmap }
  } catch (error) {
    // Defensive: nothing above is expected to throw, but a parse must never
    // take the chat down with it.
    const detail = error instanceof Error ? error.message : 'unknown validation error'
    return {
      ok: false,
      reason: 'schema',
      message: `The roadmap could not be validated: ${detail}`,
      errors: [detail],
    }
  }
}
