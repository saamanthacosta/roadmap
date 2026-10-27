/**
 * Interactive roadmap graph.
 *
 * Renders a validated `Roadmap` as a top-down layered DAG: an SVG layer with
 * one cubic Bézier connector per prerequisite edge, and real HTML `<button>`
 * cards positioned from `layoutRoadmap()`. Cards open a native dialog with the
 * node's study details. There is no graph library — the layout is plain
 * arithmetic and the connectors are plain SVG.
 */
import { useId, useMemo, useState } from 'react'
import { layoutRoadmap } from '../lib/roadmap/layout'
import type { Roadmap, RoadmapDifficulty } from '../lib/roadmap/types'
import RoadmapNodeDialog from './RoadmapNodeDialog'

const DIFFICULTY_CLASSES: Record<RoadmapDifficulty, string> = {
  beginner: 'bg-emerald-100 text-emerald-800',
  intermediate: 'bg-amber-100 text-amber-800',
  advanced: 'bg-rose-100 text-rose-800',
}

export interface RoadmapGraphProps {
  roadmap: Roadmap
}

export default function RoadmapGraph({ roadmap }: RoadmapGraphProps) {
  const layout = useMemo(() => layoutRoadmap(roadmap), [roadmap])
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined)
  // Marker ids are document-global, so each graph instance needs its own.
  const markerId = `roadmap-arrow-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`

  const positions = useMemo(
    () => new Map(layout.nodes.map((entry) => [entry.id, entry])),
    [layout],
  )
  const selectedNode = selectedId
    ? roadmap.nodes.find((node) => node.id === selectedId)
    : undefined
  const stepLabel = roadmap.nodes.length === 1 ? 'step' : 'steps'

  return (
    <div data-testid="roadmap-graph">
      <header className="mb-3">
        <h3 className="text-base font-semibold text-gray-900">{roadmap.title}</h3>
        <p className="text-xs text-gray-500">
          {roadmap.topic} · {roadmap.nodes.length} {stepLabel} · select a step for details
        </p>
        {roadmap.summary && (
          <p className="mt-1 whitespace-pre-wrap text-sm text-gray-700">{roadmap.summary}</p>
        )}
      </header>

      <div className="overflow-x-auto pb-1">
        <div
          className="relative"
          style={{ width: layout.width, height: layout.height }}
        >
          {layout.edges.length > 0 && (
            <svg
              className="pointer-events-none absolute inset-0"
              width={layout.width}
              height={layout.height}
              aria-hidden="true"
            >
              <defs>
                <marker
                  id={markerId}
                  viewBox="0 0 6 6"
                  refX="6"
                  refY="3"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto"
                >
                  <path d="M0,0 L6,3 L0,6 z" fill="#94a3b8" />
                </marker>
              </defs>
              {layout.edges.map((edge) => {
                const from = positions.get(edge.from)
                const to = positions.get(edge.to)
                if (!from || !to) return null

                const x1 = from.x + from.width / 2
                const y1 = from.y + from.height
                const x2 = to.x + to.width / 2
                const y2 = to.y
                const midY = (y1 + y2) / 2

                return (
                  <path
                    key={`${edge.from}->${edge.to}`}
                    d={`M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`}
                    fill="none"
                    stroke="#94a3b8"
                    strokeWidth={1.5}
                    markerEnd={`url(#${markerId})`}
                  />
                )
              })}
            </svg>
          )}

          {layout.nodes.map(({ id, node, x, y, width, height }) => (
            <button
              key={id}
              type="button"
              data-testid="roadmap-node"
              data-node-id={id}
              onClick={() => setSelectedId(id)}
              aria-haspopup="dialog"
              style={{ position: 'absolute', left: x, top: y, width, height }}
              className="flex flex-col justify-between rounded-lg border border-gray-200 bg-white p-3 text-left shadow-sm transition hover:border-blue-400 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              <span className="line-clamp-2 text-sm font-semibold text-gray-900">
                {node.title}
              </span>
              <span className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-gray-600">{node.duration}</span>
                <span
                  className={`rounded-full px-2 py-0.5 font-medium ${DIFFICULTY_CLASSES[node.difficulty]}`}
                >
                  {node.difficulty}
                </span>
              </span>
            </button>
          ))}
        </div>
      </div>

      <RoadmapNodeDialog
        roadmap={roadmap}
        node={selectedNode}
        onClose={() => setSelectedId(undefined)}
      />
    </div>
  )
}
