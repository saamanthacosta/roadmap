/**
 * Deterministic top-down layout for a validated roadmap.
 *
 * The graph is layered by dependency depth: a node with no prerequisites sits
 * in level 0 and every other node sits one level below its deepest
 * prerequisite. Levels are rendered top-to-bottom; nodes within a level keep
 * the order of `roadmap.nodes` and the level is centred horizontally. Positions
 * are pure arithmetic, so the same roadmap always produces the same layout —
 * no randomness, no measurements, no graph library.
 *
 * Input is assumed to have passed `parseRoadmap()` (unique ids, existing
 * prerequisites, acyclic). The functions below are still defensive: unknown
 * prerequisite ids are ignored and a cycle cannot cause an infinite loop.
 */
import { roadmapEdges, type Roadmap, type RoadmapEdge, type RoadmapNode } from './types'

/** Card width used for positioning and rendered by the graph component. */
export const CARD_WIDTH = 208
/** Card height used for positioning and rendered by the graph component. */
export const CARD_HEIGHT = 96
/** Horizontal space between two cards in the same level. */
export const HORIZONTAL_GAP = 32
/** Vertical space between two levels (room for the connector curves). */
export const VERTICAL_GAP = 64

/** One node placed on the canvas. */
export interface RoadmapLayoutNode {
  id: string
  node: RoadmapNode
  /** 0 for roots; a node's level is one below its deepest prerequisite. */
  level: number
  /** Left edge, in canvas pixels. */
  x: number
  /** Top edge, in canvas pixels. */
  y: number
  width: number
  height: number
}

/** A fully positioned roadmap: nodes, derived edges and the canvas size. */
export interface RoadmapLayout {
  nodes: RoadmapLayoutNode[]
  /** Same edges as `roadmapEdges()`, restricted to ids present in the roadmap. */
  edges: RoadmapEdge[]
  /** Canvas width; the widest level plus centring margins. */
  width: number
  /** Canvas height; grows with the number of levels. */
  height: number
}

/**
 * Compute the level of every node with a longest-path walk.
 *
 * Nodes whose prerequisites are all resolved are placed first, so a node is
 * always one deeper than its deepest prerequisite. If a pass resolves nothing,
 * the remaining nodes form a cycle (or reference a cycle); they are placed at
 * level 0 so the renderer still produces something and never hangs.
 */
function assignLevels(roadmap: Roadmap, edges: RoadmapEdge[]): Map<string, number> {
  const known = new Set(roadmap.nodes.map((node) => node.id))
  const prerequisites = new Map<string, string[]>()

  for (const edge of edges) {
    if (!known.has(edge.from) || !known.has(edge.to)) continue
    const list = prerequisites.get(edge.to)
    if (list) list.push(edge.from)
    else prerequisites.set(edge.to, [edge.from])
  }

  const levels = new Map<string, number>()
  const remaining = new Set(known)

  while (remaining.size > 0) {
    const ready = [...remaining].filter((id) =>
      (prerequisites.get(id) ?? []).every((from) => levels.has(from)),
    )

    if (ready.length === 0) {
      // Defensive cycle guard: the parser rejects cycles, but never loop.
      for (const id of remaining) levels.set(id, 0)
      break
    }

    for (const id of ready) {
      const parents = prerequisites.get(id) ?? []
      const level =
        parents.length === 0
          ? 0
          : Math.max(...parents.map((from) => levels.get(from) ?? 0)) + 1
      levels.set(id, level)
      remaining.delete(id)
    }
  }

  return levels
}

/**
 * Lay a validated roadmap out as a top-down layered DAG.
 *
 * Nodes keep `roadmap.nodes` order within their level, every level is centred
 * on the widest one, and `edges` is the deduplicated `roadmapEdges()` list.
 */
export function layoutRoadmap(roadmap: Roadmap): RoadmapLayout {
  const edges = roadmapEdges(roadmap).filter(
    (edge) =>
      roadmap.nodes.some((node) => node.id === edge.from) &&
      roadmap.nodes.some((node) => node.id === edge.to),
  )

  if (roadmap.nodes.length === 0) {
    return { nodes: [], edges: [], width: 0, height: 0 }
  }

  const levels = assignLevels(roadmap, edges)
  const byLevel = new Map<number, RoadmapNode[]>()

  for (const node of roadmap.nodes) {
    const level = levels.get(node.id) ?? 0
    const list = byLevel.get(level)
    if (list) list.push(node)
    else byLevel.set(level, [node])
  }

  const orderedLevels = [...byLevel.keys()].sort((a, b) => a - b)
  const levelWidth = (count: number): number =>
    count * CARD_WIDTH + Math.max(0, count - 1) * HORIZONTAL_GAP

  const width = Math.max(...orderedLevels.map((level) => levelWidth(byLevel.get(level)!.length)))

  const nodes: RoadmapLayoutNode[] = []
  for (const level of orderedLevels) {
    const levelNodes = byLevel.get(level)!
    const rowWidth = levelWidth(levelNodes.length)
    const startX = (width - rowWidth) / 2
    const y = level * (CARD_HEIGHT + VERTICAL_GAP)

    levelNodes.forEach((node, index) => {
      nodes.push({
        id: node.id,
        node,
        level,
        x: startX + index * (CARD_WIDTH + HORIZONTAL_GAP),
        y,
        width: CARD_WIDTH,
        height: CARD_HEIGHT,
      })
    })
  }

  const levelCount = orderedLevels.length
  const height = levelCount * CARD_HEIGHT + Math.max(0, levelCount - 1) * VERTICAL_GAP

  return { nodes, edges, width, height }
}
