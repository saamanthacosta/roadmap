import { describe, expect, it } from 'vitest'
import {
  CARD_HEIGHT,
  CARD_WIDTH,
  HORIZONTAL_GAP,
  VERTICAL_GAP,
  layoutRoadmap,
  type RoadmapLayoutNode,
} from './layout'
import type { Roadmap, RoadmapNode } from './types'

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
