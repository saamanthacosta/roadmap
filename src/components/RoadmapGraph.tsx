/**
 * Interactive roadmap graph.
 *
 * Renders a validated `Roadmap` as a top-down layered DAG: an SVG layer with
 * one orthogonal connector per rendered prerequisite edge, and real HTML
 * `<button>` cards positioned from `layoutRoadmap()`. Implied edges are
 * suppressed and multi-level edges prefer a local corridor between card
 * columns; the layout computes both, so the component contains no geometry and
 * simply consumes `layout.routes`. Each edge starts and ends on its own card,
 * and the details dialog still lists every direct prerequisite. Cards open a
 * native dialog with the node's study details. There is no graph library — the
 * layout is plain arithmetic and the connectors are plain SVG.
 */
import { useId, useMemo, useState } from 'react'
import { useI18n } from '../lib/i18n/i18n-context'
import { DIFFICULTY_MESSAGE_KEYS } from '../lib/i18n/translate'
import { layoutRoadmap } from '../lib/roadmap/layout'
import type { Roadmap, RoadmapDifficulty } from '../lib/roadmap/types'
import RoadmapNodeDialog from './RoadmapNodeDialog'

const DIFFICULTY_CLASSES: Record<RoadmapDifficulty, string> = {
  beginner: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',
  intermediate: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200',
  advanced: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200',
}

export interface RoadmapGraphProps {
  roadmap: Roadmap
}

export default function RoadmapGraph({ roadmap }: RoadmapGraphProps) {
  const { t } = useI18n()
  const layout = useMemo(() => layoutRoadmap(roadmap), [roadmap])
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined)
  // Marker ids are document-global, so each graph instance needs its own.
  const markerId = `roadmap-arrow-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`

  const selectedNode = selectedId
    ? roadmap.nodes.find((node) => node.id === selectedId)
    : undefined

  return (
    <div data-testid="roadmap-graph">
      <header className="mb-3">
        <h3 className="text-base font-semibold text-fg">{roadmap.title}</h3>
        <p className="text-xs text-fg-muted">
          {roadmap.topic} · {t('roadmap.steps', { count: roadmap.nodes.length })} ·{' '}
          {t('roadmap.selectStep')}
        </p>
        {roadmap.summary && (
          <p className="mt-1 whitespace-pre-wrap text-sm text-fg-body">{roadmap.summary}</p>
        )}
      </header>

      <div className="overflow-x-auto pb-1">
        <div
          className="relative"
          style={{ width: layout.width, height: layout.height }}
        >
          {layout.routes.length > 0 && (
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
                  <path d="M0,0 L6,3 L0,6 z" fill="rgb(var(--roadmap-edge))" />
                </marker>
              </defs>
              {layout.routes.map((route) => (
                <path
                  key={`${route.from}->${route.to}`}
                  data-testid="roadmap-edge"
                  data-edge-from={route.from}
                  data-edge-to={route.to}
                  data-multi-level={route.multiLevel ? 'true' : undefined}
                  d={route.points
                    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
                    .join(' ')}
                  fill="none"
                  stroke="rgb(var(--roadmap-edge))"
                  strokeWidth={1.5}
                  strokeLinejoin="round"
                  markerEnd={`url(#${markerId})`}
                />
              ))}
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
              className="flex flex-col justify-between rounded-lg border border-gray-200 bg-white p-3 text-left shadow-sm transition hover:border-blue-400 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-gray-800 dark:bg-gray-900 dark:hover:border-blue-500 dark:focus-visible:outline-blue-400"
            >
              <span className="line-clamp-2 text-sm font-semibold text-fg">
                {node.title}
              </span>
              <span className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-gray-600 dark:text-gray-300">{node.duration}</span>
                <span
                  className={`rounded-full px-2 py-0.5 font-medium ${DIFFICULTY_CLASSES[node.difficulty]}`}
                >
                  {t(DIFFICULTY_MESSAGE_KEYS[node.difficulty])}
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
