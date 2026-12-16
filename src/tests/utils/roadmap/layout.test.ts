import { describe, expect, it } from 'vitest'
import {
  CARD_HEIGHT,
  CARD_WIDTH,
  HORIZONTAL_GAP,
  VERTICAL_GAP,
  layoutRoadmap,
  routeMidpoint,
  type RoadmapEdgeRoute,
  type RoadmapLayout,
  type RoadmapLayoutNode,
  type RoadmapRoutePoint,
} from '@/utils/roadmap/layout'
import type { Roadmap, RoadmapEdge, RoadmapNode } from '@/types/roadmap'

const node = (
  id: string,
  prerequisites: string[] = [],
  overrides: Partial<RoadmapNode> = {},
): RoadmapNode => ({
  id,
  title: `Title ${id}`,
  summary: `Summary ${id}`,
  duration: '1 hour',
  difficulty: 'beginner',
  resources: [],
  prerequisites,
  ...overrides,
})

const roadmap = (nodes: RoadmapNode[]): Roadmap => ({
  title: 'Test roadmap',
  topic: 'Testing',
  nodes,
})

const byId = (nodes: RoadmapLayoutNode[]): Map<string, RoadmapLayoutNode> =>
  new Map(nodes.map((placed) => [placed.id, placed]))

/** Rectangle overlap test, inclusive of edges so touching cards fail too. */
const overlaps = (a: RoadmapLayoutNode, b: RoadmapLayoutNode): boolean =>
  a.x < b.x + b.width &&
  a.x + a.width > b.x &&
  a.y < b.y + b.height &&
  a.y + a.height > b.y

/**
 * Does a route segment cross the card's interior?
 *
 * Touching a card edge is allowed (a port sits on it), so the comparison is
 * strict on every side. Routes are axis-aligned; the sampled fallback keeps
 * the helper honest for the defensive same-level segment.
 */
const segmentIntersectsCard = (
  a: RoadmapRoutePoint,
  b: RoadmapRoutePoint,
  card: RoadmapLayoutNode,
): boolean => {
  const inside = (x: number, y: number): boolean =>
    card.x < x && x < card.x + card.width && card.y < y && y < card.y + card.height

  const minX = Math.min(a.x, b.x)
  const maxX = Math.max(a.x, b.x)
  const minY = Math.min(a.y, b.y)
  const maxY = Math.max(a.y, b.y)

  if (minY === maxY) {
    return card.y < minY && minY < card.y + card.height && card.x < maxX && card.x + card.width > minX
  }
  if (minX === maxX) {
    return card.x < minX && minX < card.x + card.width && card.y < maxY && card.y + card.height > minY
  }

  for (let step = 0; step <= 100; step += 1) {
    const t = step / 100
    if (inside(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)) return true
  }
  return false
}

const routeIntersectsCard = (route: RoadmapEdgeRoute, card: RoadmapLayoutNode): boolean =>
  route.points.some((point, index) => {
    const next = route.points[index + 1]
    return next ? segmentIntersectsCard(point, next, card) : false
  })

/** Every route starts on its source's bottom edge and ends on its target's top edge. */
const expectRoutePorts = (layout: RoadmapLayout, route: RoadmapEdgeRoute): void => {
  const placed = byId(layout.nodes)
  const from = placed.get(route.from)
  const to = placed.get(route.to)
  expect(from).toBeDefined()
  expect(to).toBeDefined()

  const start = route.points[0]
  const end = route.points[route.points.length - 1]
  expect(start.y).toBe(from!.y + from!.height)
  expect(start.x).toBeGreaterThanOrEqual(from!.x)
  expect(start.x).toBeLessThanOrEqual(from!.x + from!.width)
  expect(end.y).toBe(to!.y)
  expect(end.x).toBeGreaterThanOrEqual(to!.x)
  expect(end.x).toBeLessThanOrEqual(to!.x + to!.width)
}

describe('layoutRoadmap — levels', () => {
  it('places a linear roadmap one card per level', () => {
    const layout = layoutRoadmap(
      roadmap([node('a'), node('b', ['a']), node('c', ['b'])]),
    )
    const placed = byId(layout.nodes)

    expect(placed.get('a')?.level).toBe(0)
    expect(placed.get('b')?.level).toBe(1)
    expect(placed.get('c')?.level).toBe(2)
    expect(layout.edges).toEqual([
      { from: 'a', to: 'b' },
      { from: 'b', to: 'c' },
    ])
    // One card per level: every card is on its own row.
    expect(new Set(layout.nodes.map((entry) => entry.y)).size).toBe(3)
  })

  it('puts every root in level 0, side by side on the same row', () => {
    const layout = layoutRoadmap(roadmap([node('a'), node('b'), node('c')]))
    const placed = byId(layout.nodes)

    for (const id of ['a', 'b', 'c']) {
      expect(placed.get(id)?.level).toBe(0)
      expect(placed.get(id)?.y).toBe(0)
    }
    expect(placed.get('a')!.x).toBeLessThan(placed.get('b')!.x)
    expect(placed.get('b')!.x).toBeLessThan(placed.get('c')!.x)
    expect(layout.edges).toEqual([])
  })

  it('places a diamond one level below its deepest prerequisite', () => {
    const layout = layoutRoadmap(
      roadmap([node('a'), node('b', ['a']), node('c', ['a']), node('d', ['b', 'c'])]),
    )
    const placed = byId(layout.nodes)

    expect(placed.get('a')?.level).toBe(0)
    expect(placed.get('b')?.level).toBe(1)
    expect(placed.get('c')?.level).toBe(1)
    expect(placed.get('d')?.level).toBe(2)
    expect(layout.edges).toHaveLength(4)
    expect(layout.edges).toContainEqual({ from: 'a', to: 'b' })
    expect(layout.edges).toContainEqual({ from: 'a', to: 'c' })
    expect(layout.edges).toContainEqual({ from: 'b', to: 'd' })
    expect(layout.edges).toContainEqual({ from: 'c', to: 'd' })
  })

  it('places an isolated node in level 0 with no edges', () => {
    const layout = layoutRoadmap(roadmap([node('root'), node('loner'), node('child', ['root'])]))
    const placed = byId(layout.nodes)

    expect(placed.get('loner')?.level).toBe(0)
    expect(layout.edges).toEqual([{ from: 'root', to: 'child' }])
  })

  it('renders a single-node roadmap as one card and no edges', () => {
    const layout = layoutRoadmap(roadmap([node('only')]))

    expect(layout.nodes).toHaveLength(1)
    expect(layout.edges).toEqual([])
    expect(layout.width).toBe(CARD_WIDTH)
    expect(layout.height).toBe(CARD_HEIGHT)
    expect(layout.nodes[0]).toMatchObject({ x: 0, y: 0, width: CARD_WIDTH, height: CARD_HEIGHT })
  })
})

describe('layoutRoadmap — geometry', () => {
  it('keeps roadmap.nodes order within a level', () => {
    const layout = layoutRoadmap(
      roadmap([
        node('third', [], { title: 'Third' }),
        node('first', [], { title: 'First' }),
        node('second', [], { title: 'Second' }),
      ]),
    )

    expect(layout.nodes.map((entry) => entry.id)).toEqual(['third', 'first', 'second'])
  })

  it('centres each level on the widest one', () => {
    const layout = layoutRoadmap(
      roadmap([node('a'), node('b', ['a']), node('c', ['a']), node('d', ['a'])]),
    )
    const placed = byId(layout.nodes)
    const widest = 3 * CARD_WIDTH + 2 * HORIZONTAL_GAP

    expect(layout.width).toBe(widest)
    // Level 0 holds one card, so it sits centred over the three-card level.
    expect(placed.get('a')!.x).toBe((widest - CARD_WIDTH) / 2)
    // Level 1 starts at the left edge of the canvas.
    expect(placed.get('b')!.x).toBe(0)
  })

  it('grows the canvas with every level and gap', () => {
    const layout = layoutRoadmap(roadmap([node('a'), node('b', ['a']), node('c', ['b'])]))
    expect(layout.height).toBe(3 * CARD_HEIGHT + 2 * VERTICAL_GAP)
    expect(byId(layout.nodes).get('b')!.y).toBe(CARD_HEIGHT + VERTICAL_GAP)
  })

  it('never overlaps two cards in the same level', () => {
    const layout = layoutRoadmap(
      roadmap([
        node('a'),
        node('b'),
        node('c'),
        node('d', ['a', 'b']),
        node('e', ['c']),
        node('f', ['d', 'e']),
      ]),
    )

    expect(layout.nodes.length).toBe(6)
    for (let i = 0; i < layout.nodes.length; i += 1) {
      for (let j = i + 1; j < layout.nodes.length; j += 1) {
        expect(overlaps(layout.nodes[i], layout.nodes[j])).toBe(false)
      }
    }
  })

  it('is deterministic: the same roadmap yields identical positions', () => {
    const input = roadmap([
      node('a'),
      node('b'),
      node('c', ['a']),
      node('d', ['a', 'b']),
      node('e', ['d', 'c']),
    ])

    const first = layoutRoadmap(input)
    const second = layoutRoadmap(input)

    expect(second).toEqual(first)
    expect(JSON.stringify(second.nodes)).toBe(JSON.stringify(first.nodes))
  })

  it('handles a 12-node roadmap without overlap', () => {
    const nodes = [
      node('n1'),
      node('n2'),
      node('n3'),
      node('n4', ['n1']),
      node('n5', ['n1']),
      node('n6', ['n2']),
      node('n7', ['n3']),
      node('n8', ['n4', 'n5']),
      node('n9', ['n6', 'n7']),
      node('n10', ['n8']),
      node('n11', ['n9']),
      node('n12', ['n10', 'n11']),
    ]
    const layout = layoutRoadmap(roadmap(nodes))

    expect(layout.nodes).toHaveLength(12)
    for (let i = 0; i < layout.nodes.length; i += 1) {
      for (let j = i + 1; j < layout.nodes.length; j += 1) {
        expect(overlaps(layout.nodes[i], layout.nodes[j])).toBe(false)
      }
    }
    expect(layout.height).toBeGreaterThan(0)
    expect(layout.width).toBeGreaterThan(CARD_WIDTH)
  })
})

describe('layoutRoadmap — defensive edges', () => {
  it('still terminates and places every node when the input contains a cycle', () => {
    const cyclic = roadmap([node('a', ['b']), node('b', ['a']), node('c', ['a'])])

    const layout = layoutRoadmap(cyclic)

    expect(layout.nodes.map((entry) => entry.id).sort()).toEqual(['a', 'b', 'c'])
    expect(Number.isFinite(layout.width)).toBe(true)
    expect(Number.isFinite(layout.height)).toBe(true)
    expect(layout.nodes.every((entry) => Number.isFinite(entry.x) && Number.isFinite(entry.y))).toBe(
      true,
    )
  })

  it('ignores prerequisites that point at unknown nodes', () => {
    const layout = layoutRoadmap(roadmap([node('a', ['ghost']), node('b', ['a'])]))

    expect(layout.edges).toEqual([{ from: 'a', to: 'b' }])
    expect(byId(layout.nodes).get('a')?.level).toBe(0)
    expect(byId(layout.nodes).get('b')?.level).toBe(1)
  })

  it('collapses duplicate prerequisite entries into one edge', () => {
    const layout = layoutRoadmap(roadmap([node('a'), node('b', ['a', 'a'])]))

    expect(layout.edges).toEqual([{ from: 'a', to: 'b' }])
    expect(byId(layout.nodes).get('b')?.level).toBe(1)
  })
})

describe('layoutRoadmap — connector routes', () => {
  it('gives Containers with Docker one tail per outgoing edge at distinct ports', () => {
    const layout = layoutRoadmap(
      roadmap([
        node('docker', [], { title: 'Containers with Docker' }),
        node('kubernetes', ['docker'], { title: 'Container Orchestration with Kubernetes' }),
        node('cicd', ['docker'], { title: 'CI/CD Pipelines' }),
      ]),
    )

    const tails = layout.routes.filter((route) => route.from === 'docker')
    expect(tails).toHaveLength(2)
    expect(new Set(tails.map((route) => route.points[0].x)).size).toBe(2)
    expect(tails.map((route) => route.to).sort()).toEqual(['cicd', 'kubernetes'])
    for (const route of layout.routes) expectRoutePorts(layout, route)
  })

  it('renders exactly 0 / 1 / 2 / 3 distinct tails from one card', () => {
    for (const count of [0, 1, 2, 3]) {
      const targets = Array.from({ length: count }, (_, index) => node(`target-${index}`, ['source']))
      const layout = layoutRoadmap(roadmap([node('source'), ...targets]))

      const tails = layout.routes.filter((route) => route.from === 'source')
      expect(tails).toHaveLength(count)
      expect(new Set(tails.map((route) => route.points[0].x)).size).toBe(count)
      for (const route of layout.routes) expectRoutePorts(layout, route)
    }
  })

  it('uses distinct target ports when two cards feed the same target', () => {
    const layout = layoutRoadmap(roadmap([node('a'), node('b'), node('c', ['a', 'b'])]))

    const heads = layout.routes.filter((route) => route.to === 'c')
    expect(heads).toHaveLength(2)
    expect(new Set(heads.map((route) => route.points.at(-1)!.x)).size).toBe(2)
    for (const route of layout.routes) expectRoutePorts(layout, route)
  })

  it('routes a genuine multi-level edge through a local corridor', () => {
    // `a → c` is genuine: `a` has no path to `b`, so the edge is not implied.
    const layout = layoutRoadmap(
      roadmap([node('a'), node('x'), node('b', ['x']), node('c', ['a', 'b'])]),
    )

    const spanning = layout.routes.find((route) => route.from === 'a' && route.to === 'c')
    expect(spanning).toBeDefined()
    expect(spanning!.multiLevel).toBe(true)
    // `b` sits between `a` and `c`; the long edge must not pass beneath it.
    expect(routeIntersectsCard(spanning!, byId(layout.nodes).get('b')!)).toBe(false)
    // The free side margin is enough, so the canvas must not grow a gutter.
    expect(layout.width).toBe(2 * CARD_WIDTH + HORIZONTAL_GAP)

    for (const route of layout.routes) {
      for (const card of layout.nodes) {
        if (card.id === route.from || card.id === route.to) continue
        expect(routeIntersectsCard(route, card)).toBe(false)
      }
      expectRoutePorts(layout, route)
      // The arrow lands on the target's top edge from above.
      const last = route.points[route.points.length - 1]
      const beforeLast = route.points[route.points.length - 2]
      expect(beforeLast.x).toBe(last.x)
      expect(beforeLast.y).toBeLessThan(last.y)
    }
  })

  it('is deterministic for routes as well as nodes', () => {
    const input = roadmap([
      node('a'),
      node('b', ['a']),
      node('c', ['a', 'b']),
      node('d', ['b', 'c']),
    ])

    const first = layoutRoadmap(input)
    const second = layoutRoadmap(input)

    expect(second.routes).toEqual(first.routes)
    expect(JSON.stringify(second.routes)).toBe(JSON.stringify(first.routes))
  })

  it('returns no routes and a zero canvas for an empty roadmap', () => {
    const layout = layoutRoadmap(roadmap([]))

    expect(layout.nodes).toEqual([])
    expect(layout.edges).toEqual([])
    expect(layout.routes).toEqual([])
    expect(layout.width).toBe(0)
    expect(layout.height).toBe(0)
  })

  it('keeps every endpoint on its card in a wide 12-node roadmap', () => {
    const layout = layoutRoadmap(
      roadmap([
        node('n1'),
        node('n2'),
        node('n3'),
        node('n4', ['n1']),
        node('n5', ['n1']),
        node('n6', ['n2']),
        node('n7', ['n3']),
        node('n8', ['n4', 'n5']),
        node('n9', ['n6', 'n7']),
        node('n10', ['n8']),
        node('n11', ['n9']),
        node('n12', ['n10', 'n11']),
      ]),
    )

    expect(layout.routes).toHaveLength(layout.edges.length)
    for (const route of layout.routes) expectRoutePorts(layout, route)
  })
})

/** Does a directed path connect `from` to `to` without using `skip`? */
const hasAlternatePath = (edges: RoadmapEdge[], skip: RoadmapEdge): boolean => {
  const adjacency = new Map<string, string[]>()
  for (const edge of edges) {
    if (edge === skip) continue
    const list = adjacency.get(edge.from)
    if (list) list.push(edge.to)
    else adjacency.set(edge.from, [edge.to])
  }

  const visited = new Set<string>([skip.from])
  const queue = [skip.from]
  while (queue.length > 0) {
    const current = queue.shift()!
    for (const next of adjacency.get(current) ?? []) {
      if (next === skip.to) return true
      if (visited.has(next)) continue
      visited.add(next)
      queue.push(next)
    }
  }
  return false
}

/** Every rendered edge is essential and every suppressed edge was implied. */
const expectEssentialEdges = (layout: RoadmapLayout): void => {
  for (const edge of layout.edges) {
    expect(hasAlternatePath(layout.allEdges, edge)).toBe(false)
  }

  for (const edge of layout.allEdges) {
    const rendered = layout.edges.some(
      (candidate) => candidate.from === edge.from && candidate.to === edge.to,
    )
    if (!rendered) expect(hasAlternatePath(layout.allEdges, edge)).toBe(true)
  }
}

/** Ten cards from the report: 13 raw prerequisites, 3 of them implied. */
const reportedFixture = (): Roadmap =>
  roadmap([
    node('html-basics'),
    node('version-control'),
    node('css-fundamentals', ['html-basics']),
    node('javascript-core', ['version-control']),
    node('responsive-design', ['css-fundamentals']),
    node('dom-manipulation', ['javascript-core', 'html-basics']),
    node('async-javascript', ['javascript-core']),
    node('package-managers', ['javascript-core', 'version-control']),
    node('react', ['dom-manipulation', 'async-javascript', 'javascript-core']),
    node('deployment-basics', ['version-control', 'package-managers']),
  ])

describe('layoutRoadmap — implied edge reduction', () => {
  it('renders the minimum edge set for the reported roadmap', () => {
    const layout = layoutRoadmap(reportedFixture())

    expect(layout.allEdges).toHaveLength(13)
    expect(layout.edges).toHaveLength(10)
    expect(layout.routes).toHaveLength(10)

    expect(layout.edges).not.toContainEqual({
      from: 'version-control',
      to: 'package-managers',
    })
    expect(layout.edges).not.toContainEqual({ from: 'javascript-core', to: 'react' })
    expect(layout.edges).not.toContainEqual({
      from: 'version-control',
      to: 'deployment-basics',
    })
    expect(layout.routes.some((route) => route.to === 'react' && route.from === 'javascript-core')).toBe(
      false,
    )

    // The payload and dialog keep every direct prerequisite.
    const packageManagers = layout.nodes.find((entry) => entry.id === 'package-managers')
    expect(packageManagers?.node.prerequisites).toEqual(['javascript-core', 'version-control'])
    expectEssentialEdges(layout)
  })

  it('keeps the reported canvas at the four-card row and routes through the CSS/JS corridor', () => {
    const layout = layoutRoadmap(reportedFixture())

    expect(layout.width).toBe(4 * CARD_WIDTH + 3 * HORIZONTAL_GAP)
    expect(layout.height).toBe(4 * CARD_HEIGHT + 3 * VERTICAL_GAP)
    expect(layout.width).toBe(928)
    expect(layout.height).toBe(576)

    const multiLevel = layout.routes.filter((route) => route.multiLevel)
    expect(multiLevel).toHaveLength(1)
    expect(multiLevel[0]).toMatchObject({
      from: 'html-basics',
      to: 'dom-manipulation',
    })

    const channelX = multiLevel[0].points[2].x
    expect(channelX).toBeGreaterThan(448)
    expect(channelX).toBeLessThan(480)

    for (const route of layout.routes) {
      expectRoutePorts(layout, route)
      for (const card of layout.nodes) {
        if (card.id === route.from || card.id === route.to) continue
        expect(routeIntersectsCard(route, card)).toBe(false)
      }
    }
  })

  it('suppresses an implied chain edge and a three-level shortcut', () => {
    const layout = layoutRoadmap(
      roadmap([node('a'), node('b', ['a']), node('c', ['b']), node('d', ['c', 'a'])]),
    )

    expect(layout.allEdges).toHaveLength(4)
    expect(layout.edges).toEqual([
      { from: 'a', to: 'b' },
      { from: 'b', to: 'c' },
      { from: 'c', to: 'd' },
    ])
    expectEssentialEdges(layout)
  })

  it('keeps both edges of an alternative path and suppresses the shortcut once', () => {
    const layout = layoutRoadmap(
      roadmap([
        node('js'),
        node('dom', ['js']),
        node('async', ['js']),
        node('react', ['dom', 'async', 'js']),
      ]),
    )

    expect(layout.allEdges).toHaveLength(5)
    expect(layout.edges).toEqual([
      { from: 'js', to: 'dom' },
      { from: 'js', to: 'async' },
      { from: 'dom', to: 'react' },
      { from: 'async', to: 'react' },
    ])
    expect(layout.routes.filter((route) => route.to === 'react')).toHaveLength(2)
    expectEssentialEdges(layout)
  })

  it('keeps only the closer direct prerequisite when an ancestor is listed too', () => {
    const layout = layoutRoadmap(
      roadmap([node('a'), node('b', ['a']), node('c', ['a', 'b'])]),
    )

    expect(layout.allEdges).toHaveLength(3)
    expect(layout.edges).toEqual([
      { from: 'a', to: 'b' },
      { from: 'b', to: 'c' },
    ])
    expect(layout.nodes.find((entry) => entry.id === 'c')?.node.prerequisites).toEqual([
      'a',
      'b',
    ])
    expectEssentialEdges(layout)
  })

  it('is idempotent when the layout is fed its own reduced edges', () => {
    const input = reportedFixture()
    const first = layoutRoadmap(input)
    const reduced: Roadmap = {
      ...input,
      nodes: input.nodes.map((entry) => ({
        ...entry,
        prerequisites: first.edges
          .filter((edge) => edge.to === entry.id)
          .map((edge) => edge.from),
      })),
    }

    const second = layoutRoadmap(reduced)

    expect(second.allEdges).toEqual(first.edges)
    expect(second.edges).toEqual(first.edges)
    expectEssentialEdges(second)
  })

  it('keeps edges in a defensive cycle and still terminates', () => {
    const layout = layoutRoadmap(roadmap([node('a', ['b']), node('b', ['a'])]))

    expect(layout.allEdges).toHaveLength(2)
    expect(layout.edges).toHaveLength(2)
    expect(Number.isFinite(layout.width)).toBe(true)
    expect(Number.isFinite(layout.height)).toBe(true)
  })
})

describe('routeMidpoint', () => {
  const route = (...points: RoadmapRoutePoint[]): RoadmapEdgeRoute => ({
    from: 'a',
    to: 'b',
    points,
    multiLevel: false,
  })

  it('returns the middle of a straight vertical edge', () => {
    expect(routeMidpoint(route({ x: 0, y: 0 }, { x: 0, y: 100 }))).toEqual({ x: 0, y: 50 })
  })

  it('lands on the corner of an L-shaped detour at 50% of its length', () => {
    // Two equal 100 px legs: the midpoint is exactly the corner.
    expect(
      routeMidpoint(route({ x: 0, y: 0 }, { x: 0, y: 100 }, { x: 100, y: 100 })),
    ).toEqual({ x: 0, y: 100 })
  })

  it('walks a multi-segment corridor detour by Euclidean length', () => {
    // Legs of 100 + 100 + 100 px; 150 px in is halfway along the horizontal run.
    const midpoint = routeMidpoint(
      route(
        { x: 0, y: 0 },
        { x: 0, y: 100 },
        { x: 100, y: 100 },
        { x: 100, y: 200 },
      ),
    )
    expect(midpoint).toEqual({ x: 50, y: 100 })
  })

  it('interpolates within a segment for an odd length distribution', () => {
    // Legs of 10 + 20 + 30 px: 30 px in is exactly the second corner.
    expect(
      routeMidpoint(
        route({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 20 }, { x: 40, y: 20 }),
      ),
    ).toEqual({ x: 10, y: 20 })

    // Legs of 10 + 40 px: 25 px in is 15 px along the second leg.
    expect(
      routeMidpoint(route({ x: 0, y: 0 }, { x: 0, y: 10 }, { x: 0, y: 50 })),
    ).toEqual({ x: 0, y: 25 })
  })

  it('skips duplicate zero-length points', () => {
    expect(
      routeMidpoint(route({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 10 })),
    ).toEqual({ x: 0, y: 5 })
    expect(
      routeMidpoint(
        route({ x: 0, y: 0 }, { x: 0, y: 5 }, { x: 0, y: 5 }, { x: 0, y: 10 }),
      ),
    ).toEqual({ x: 0, y: 5 })
  })

  it('returns the first point for a zero-length route', () => {
    expect(
      routeMidpoint(route({ x: 7, y: 3 }, { x: 7, y: 3 }, { x: 7, y: 3 })),
    ).toEqual({ x: 7, y: 3 })
  })

  it('handles a degenerate single-point or empty route without NaN', () => {
    expect(routeMidpoint(route({ x: 5, y: 9 }))).toEqual({ x: 5, y: 9 })
    const empty = routeMidpoint(route())
    expect(Number.isFinite(empty.x)).toBe(true)
    expect(Number.isFinite(empty.y)).toBe(true)
  })

  it('anchors on the reduced multi-level route of the reported fixture', () => {
    const layout = layoutRoadmap(reportedFixture())
    const multiLevel = layout.routes.find((entry) => entry.multiLevel)
    expect(multiLevel).toBeDefined()

    const midpoint = routeMidpoint(multiLevel!)
    const onRoute = multiLevel!.points.some((point, index) => {
      const next = multiLevel!.points[index + 1]
      if (!next) return false
      return (
        midpoint.x >= Math.min(point.x, next.x) &&
        midpoint.x <= Math.max(point.x, next.x) &&
        midpoint.y >= Math.min(point.y, next.y) &&
        midpoint.y <= Math.max(point.y, next.y)
      )
    })

    expect(Number.isFinite(midpoint.x)).toBe(true)
    expect(Number.isFinite(midpoint.y)).toBe(true)
    expect(onRoute).toBe(true)
  })
})
