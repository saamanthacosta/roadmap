/**
 * The roadmap structured-output contract.
 *
 * A chat reply becomes a `Roadmap` only after `parseRoadmap()` accepts it.
 * There is no separate edge list: a node's `prerequisites` name the nodes that
 * must come first, and `roadmapEdges()` derives the renderable edges from them,
 * so the two can never drift out of sync.
 */

/** Difficulty levels a node may carry. Referenced by the prompt and the validator. */
export type RoadmapDifficulty = 'beginner' | 'intermediate' | 'advanced'

/** A reading/watching suggestion attached to a node. The URL is optional. */
export interface RoadmapResource {
  title: string
  url?: string
}

/** One step of the roadmap. */
export interface RoadmapNode {
  /** Unique, kebab-case identifier referenced by other nodes' prerequisites. */
  id: string
  title: string
  summary: string
  /** Free text such as `"2 hours"` or `"1 week"`. */
  duration: string
  difficulty: RoadmapDifficulty
  resources: RoadmapResource[]
  /** Ids of nodes that must be completed first; may be empty. */
  prerequisites: string[]
}

/** A validated study roadmap, ready for rendering. */
export interface Roadmap {
  title: string
  topic: string
  summary?: string
  /** Non-empty: an empty roadmap is not renderable. */
  nodes: RoadmapNode[]
}

/** Why a reply could not be turned into a roadmap. */
export type RoadmapParseErrorReason = 'no-json' | 'invalid-json' | 'schema'

export interface RoadmapParseSuccess {
  ok: true
  roadmap: Roadmap
}

export interface RoadmapParseFailure {
  ok: false
  /**
   * `no-json` — no JSON object was found (prose or a refusal);
   * `invalid-json` — an object was found but `JSON.parse` rejected it;
   * `schema` — parsed JSON that violates the contract or graph invariants.
   */
  reason: RoadmapParseErrorReason
  /** Plain-language summary, safe to show in the UI. */
  message: string
  /** Per-field / per-invariant details, when the validator found them. */
  errors?: string[]
}

/** Discriminated result of `parseRoadmap()`; `ok` narrows the shape. */
export type RoadmapParseResult = RoadmapParseSuccess | RoadmapParseFailure

/** A directed dependency: complete `from` before `to`. */
export interface RoadmapEdge {
  from: string
  to: string
}

/**
 * Derive graph edges from node prerequisites (`prerequisite → node`).
 *
 * Duplicate prerequisite entries collapse to one edge so a sloppy payload
 * cannot draw the same arrow twice. This is the complete prerequisite list: the
 * layout may reduce the set it renders (an edge already implied by another path
 * is not drawn), but the payload and the details dialog keep every direct
 * prerequisite.
 */
export function roadmapEdges(roadmap: Roadmap): RoadmapEdge[] {
  const seen = new Set<string>()
  const edges: RoadmapEdge[] = []

  for (const node of roadmap.nodes) {
    for (const from of node.prerequisites) {
      const key = `${from}\u0000${node.id}`
      if (seen.has(key)) continue
      seen.add(key)
      edges.push({ from, to: node.id })
    }
  }

  return edges
}
