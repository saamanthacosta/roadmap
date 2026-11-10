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
/** Vertical space between two levels (room for the connector lanes). */
export const VERTICAL_GAP = 64
/** Distance between a card corner and its outermost connector port. */
export const PORT_INSET = 24
/** Horizontal spacing between the side channels used by multi-level edges. */
export const LANE_SPACING = 12
/** Width of the side margin reserved for multi-level routing channels. */
export const ROUTING_GUTTER = 24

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

/** One point of an orthogonal connector route. */
export interface RoadmapRoutePoint {
  x: number
  y: number
}

/**
 * A prerequisite edge with its distinct card ports and orthogonal route.
 *
 * `points` is the full polyline, starting on the source card's bottom edge and
 * ending on the target card's top edge. Adjacent levels route through a lane in
 * the inter-level gutter; edges spanning two or more levels detour through a
 * side channel so they never pass under an unrelated card.
 */
export interface RoadmapEdgeRoute {
  from: string
  to: string
  points: RoadmapRoutePoint[]
  /** True when the edge spans more than one level and uses a side channel. */
  multiLevel: boolean
}

/** A fully positioned roadmap: nodes, derived edges, routes and the canvas size. */
export interface RoadmapLayout {
  nodes: RoadmapLayoutNode[]
  /** Same edges as `roadmapEdges()`, restricted to ids present in the roadmap. */
  edges: RoadmapEdge[]
  /** One routed connector per edge, in the same order as `edges`. */
  routes: RoadmapEdgeRoute[]
  /** Canvas width; the widest level plus centring and routing margins. */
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

/** Locale-independent string order, so routes are deterministic everywhere. */
function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

/**
 * Distinct attachment offsets along a card edge for `count` connectors.
 *
 * A single connector is centred; two or more spread evenly between the card
 * corners (inset by `PORT_INSET`), so no two edges share a port.
 */
function portOffsets(count: number): number[] {
  if (count <= 1) return [CARD_WIDTH / 2]

  const first = PORT_INSET
  const last = CARD_WIDTH - PORT_INSET
  return Array.from({ length: count }, (_, index) => first + (index * (last - first)) / (count - 1))
}

/**
 * Assign ports and orthogonal routes to the deduplicated edge list.
 *
 * Ports are ordered by the opposite endpoint's x position, which keeps short
 * edges from crossing near the cards. Every edge gets a lane inside the gutter
 * it crosses; multi-level edges additionally get a dedicated side channel in
 * the right margin, so their vertical run stays outside every card rectangle.
 */
function routeEdges(
  nodes: RoadmapLayoutNode[],
  edges: RoadmapEdge[],
  cardAreaWidth: number,
): { routes: RoadmapEdgeRoute[]; width: number } {
  const placed = new Map(nodes.map((entry) => [entry.id, entry]))
  const outgoing = new Map<string, number[]>()
  const incoming = new Map<string, number[]>()

  edges.forEach((edge, index) => {
    const fromList = outgoing.get(edge.from)
    if (fromList) fromList.push(index)
    else outgoing.set(edge.from, [index])

    const toList = incoming.get(edge.to)
    if (toList) toList.push(index)
    else incoming.set(edge.to, [index])
  })

  const sourcePortX = new Array<number>(edges.length)
  const targetPortX = new Array<number>(edges.length)

  for (const [id, list] of outgoing) {
    list.sort((a, b) => {
      const edgeA = edges[a]
      const edgeB = edges[b]
      return (
        placed.get(edgeA.to)!.x - placed.get(edgeB.to)!.x ||
        compareText(edgeA.to, edgeB.to) ||
        compareText(edgeA.from, edgeB.from)
      )
    })
    const offsets = portOffsets(list.length)
    const origin = placed.get(id)!
    list.forEach((index, port) => {
      sourcePortX[index] = origin.x + offsets[port]
    })
  }

  for (const [id, list] of incoming) {
    list.sort((a, b) => {
      const edgeA = edges[a]
      const edgeB = edges[b]
      return (
        placed.get(edgeA.from)!.x - placed.get(edgeB.from)!.x ||
        compareText(edgeA.from, edgeB.from) ||
        compareText(edgeA.to, edgeB.to)
      )
    })
    const offsets = portOffsets(list.length)
    const origin = placed.get(id)!
    list.forEach((index, port) => {
      targetPortX[index] = origin.x + offsets[port]
    })
  }

  // Group the horizontal runs that share an inter-level gutter, so each run
  // gets its own lane and no two connectors overlap along the same line.
  const gapSegments = new Map<number, number[]>()
  const addSegment = (gap: number, index: number) => {
    const list = gapSegments.get(gap)
    if (list) list.push(index)
    else gapSegments.set(gap, [index])
  }

  const levelGap = (from: RoadmapLayoutNode, to: RoadmapLayoutNode): number => to.level - from.level

  edges.forEach((edge, index) => {
    const from = placed.get(edge.from)!
    const to = placed.get(edge.to)!
    const diff = levelGap(from, to)

    if (diff >= 2) {
      addSegment(from.level, index)
      addSegment(to.level - 1, index)
    } else if (diff === 1) {
      addSegment(from.level, index)
    }
  })

  const laneY = new Map<string, number>()
  for (const [gap, list] of [...gapSegments.entries()].sort((a, b) => a[0] - b[0])) {
    list.sort((a, b) => {
      const edgeA = edges[a]
      const edgeB = edges[b]
      return (
        sourcePortX[a] - sourcePortX[b] ||
        targetPortX[a] - targetPortX[b] ||
        compareText(edgeA.from, edgeB.from) ||
        compareText(edgeA.to, edgeB.to)
      )
    })

    const gutterTop = gap * (CARD_HEIGHT + VERTICAL_GAP) + CARD_HEIGHT
    list.forEach((index, position) => {
      laneY.set(
        `${gap}:${index}`,
        gutterTop + ((position + 1) * VERTICAL_GAP) / (list.length + 1),
      )
    })
  }

  const channelX = new Map<number, number>()
  edges.forEach((edge, index) => {
    const from = placed.get(edge.from)!
    const to = placed.get(edge.to)!
    if (to.level - from.level < 2) return
    channelX.set(index, cardAreaWidth + ROUTING_GUTTER + channelX.size * LANE_SPACING)
  })

  const channelCount = channelX.size
  const width =
    channelCount === 0
      ? cardAreaWidth
      : cardAreaWidth + 2 * ROUTING_GUTTER + (channelCount - 1) * LANE_SPACING

  const routes = edges.map((edge, index): RoadmapEdgeRoute => {
    const from = placed.get(edge.from)!
    const to = placed.get(edge.to)!
    const start: RoadmapRoutePoint = {
      x: sourcePortX[index],
      y: from.y + from.height,
    }
    const end: RoadmapRoutePoint = { x: targetPortX[index], y: to.y }
    const diff = levelGap(from, to)

    if (diff === 1) {
      const y = laneY.get(`${from.level}:${index}`)!
      return {
        from: edge.from,
        to: edge.to,
        multiLevel: false,
        points: [start, { x: start.x, y }, { x: end.x, y }, end],
      }
    }

    if (diff >= 2) {
      const outY = laneY.get(`${from.level}:${index}`)!
      const inY = laneY.get(`${to.level - 1}:${index}`)!
      const x = channelX.get(index)!
      return {
        from: edge.from,
        to: edge.to,
        multiLevel: true,
        points: [
          start,
          { x: start.x, y: outY },
          { x, y: outY },
          { x, y: inY },
          { x: end.x, y: inY },
          end,
        ],
      }
    }

    // Defensive same-level edge (only possible with a malformed cycle): draw a
    // direct segment so the renderer never produces NaN geometry.
    return { from: edge.from, to: edge.to, multiLevel: false, points: [start, end] }
  })

  return { routes, width }
}

/**
 * Lay a validated roadmap out as a top-down layered DAG.
 *
 * Nodes keep `roadmap.nodes` order within their level, every level is centred
 * on the widest one, `edges` is the deduplicated `roadmapEdges()` list, and
 * `routes` holds one orthogonal connector per edge with its own card ports.
 */
export function layoutRoadmap(roadmap: Roadmap): RoadmapLayout {
  const edges = roadmapEdges(roadmap).filter(
    (edge) =>
      roadmap.nodes.some((node) => node.id === edge.from) &&
      roadmap.nodes.some((node) => node.id === edge.to),
  )

  if (roadmap.nodes.length === 0) {
    return { nodes: [], edges: [], routes: [], width: 0, height: 0 }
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

  const cardAreaWidth = Math.max(
    ...orderedLevels.map((level) => levelWidth(byLevel.get(level)!.length)),
  )

  const nodes: RoadmapLayoutNode[] = []
  for (const level of orderedLevels) {
    const levelNodes = byLevel.get(level)!
    const rowWidth = levelWidth(levelNodes.length)
    const startX = (cardAreaWidth - rowWidth) / 2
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
  const { routes, width } = routeEdges(nodes, edges, cardAreaWidth)

  return { nodes, edges, routes, width, height }
}
