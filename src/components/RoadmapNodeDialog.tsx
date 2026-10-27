/**
 * Details dialog for one roadmap node.
 *
 * Uses the native `<dialog>` element: `showModal()` gives an inert backdrop,
 * Escape-to-close and focus restoration to the card that opened it for free.
 * The graph owns a single instance and drives it with the selected node, so
 * opening another card reuses the same element.
 */
import { useEffect, useId, useMemo, useRef } from 'react'
import type { Roadmap, RoadmapNode } from '../lib/roadmap/types'

export interface RoadmapNodeDialogProps {
  roadmap: Roadmap
  /** The node to show; `undefined` closes the dialog. */
  node?: RoadmapNode
  /** Called after the dialog has closed, however it was dismissed. */
  onClose: () => void
}

export default function RoadmapNodeDialog({ roadmap, node, onClose }: RoadmapNodeDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = `roadmap-node-title-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (node && !dialog.open) dialog.showModal()
    else if (!node && dialog.open) dialog.close()
  }, [node])

  const prerequisites = useMemo(() => {
    if (!node) return []
    const titles = new Map(roadmap.nodes.map((entry) => [entry.id, entry.title]))
    // Unknown ids can only come from a bug; show the raw id rather than nothing.
    return node.prerequisites.map((id) => ({ id, title: titles.get(id) ?? id }))
  }, [node, roadmap])

  const close = () => dialogRef.current?.close()

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        // A click on the dialog itself (not its content) is a backdrop click.
        if (event.target === event.currentTarget) close()
      }}
      className="w-[min(28rem,calc(100vw-2rem))] rounded-lg p-0 shadow-xl backdrop:bg-black/40"
    >
      {node && (
        <div className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id={titleId} className="text-lg font-semibold text-gray-900">
                {node.title}
              </h2>
              <p className="mt-1 text-sm text-gray-500">
                <span className="capitalize">{node.difficulty}</span> · {node.duration}
              </p>
            </div>
            <button
              type="button"
              onClick={close}
              aria-label="Close details"
              className="shrink-0 rounded p-1 text-xl leading-none text-gray-500 hover:bg-gray-100 hover:text-gray-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              ×
            </button>
          </div>

          <p className="mt-4 whitespace-pre-wrap text-sm text-gray-700">{node.summary}</p>

          <section className="mt-5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              Resources
            </h3>
            {node.resources.length === 0 ? (
              <p className="mt-1 text-sm text-gray-500">None</p>
            ) : (
              <ul className="mt-1 space-y-1 text-sm">
                {node.resources.map((resource, index) => (
                  <li key={`${resource.title}-${index}`}>
                    {resource.url ? (
                      <a
                        href={resource.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-700 underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                      >
                        {resource.title}
                        <span aria-hidden="true"> ↗</span>
                      </a>
                    ) : (
                      <span className="text-gray-700">{resource.title}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="mt-5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              Prerequisites
            </h3>
            {prerequisites.length === 0 ? (
              <p className="mt-1 text-sm text-gray-500">None — this is a starting step.</p>
            ) : (
              <ul className="mt-1 list-inside list-disc space-y-1 text-sm text-gray-700">
                {prerequisites.map((prerequisite) => (
                  <li key={prerequisite.id}>{prerequisite.title}</li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </dialog>
  )
}
