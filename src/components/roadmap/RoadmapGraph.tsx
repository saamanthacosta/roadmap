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
 *
 * Connectors are first-class interaction targets: a transparent hit path runs
 * along each route, so hovering, focusing or tapping an edge reveals a tooltip
 * naming its source and target, accents the connector and rings both endpoint
 * cards. The hover state is local to each graph instance, so several graphs in
 * one transcript never light up each other's cards.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '@/utils/download'
import { useI18n } from '@/i18n/i18n-context'
import { DIFFICULTY_MESSAGE_KEYS } from '@/i18n/translate'
import { roadmapExportFilename } from '@/utils/roadmap/export-file'
import { layoutRoadmap, routeMidpoint } from '@/utils/roadmap/layout'
import type { Roadmap, RoadmapDifficulty } from '@/types/roadmap'
import type { LlmSettings } from '@/services/settings/llm-settings'
import type { RoadmapChatMessage } from '@/hooks/streaming/use-chat-stream'
import RoadmapNodeDialog from './RoadmapNodeDialog'
import { BaseBadge, BaseButton, BaseTypography, type BadgeTone } from '@/components/ui'

const DIFFICULTY_TONES: Record<RoadmapDifficulty, BadgeTone> = {
  beginner: 'success',
  intermediate: 'warning',
  advanced: 'danger',
}

/** Minimum gap between the tooltip and the canvas edge, in px. */
const TOOLTIP_MARGIN = 8

/** Stable empty conversation for a node that has not been chatted about yet. */
const EMPTY_NODE_MESSAGES: RoadmapChatMessage[] = []

/**
 * How long after a touch `pointerdown` a `focus` event is still treated as part
 * of that tap. Touch taps focus the hit path before the click fires; focusing
 * must not activate the edge or the click toggle would immediately undo it.
 */
const TOUCH_FOCUS_WINDOW = 750

interface ActiveEdge {
  from: string
  to: string
}

/** Formats a roadmap can be saved as. */
type ExportFormat = 'jpeg' | 'pdf'

/** Idle, a capture in flight, or the last capture failed. */
type ExportState = 'idle' | ExportFormat | 'error'

/** Resolve after the browser has committed the next frame. */
function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve())
  })
}

export interface RoadmapGraphProps {
  roadmap: Roadmap
  /**
   * Text of the user turn that produced this roadmap, used for the export file
   * name. Absent for a defensive render with no preceding user turn.
   */
  sourcePrompt?: string
  /** Current LLM settings, forwarded to the per-node chat. */
  settings: LlmSettings
  /** Whether the current provider can send; forwarded to the node chat. */
  isConfigured: boolean
  /** Opens AI settings from a node chat after the dialog closes itself. */
  onOpenSettings: () => void
}

export default function RoadmapGraph({
  roadmap,
  sourcePrompt,
  settings,
  isConfigured,
  onOpenSettings,
}: RoadmapGraphProps) {
  const { t } = useI18n()
  const layout = useMemo(() => layoutRoadmap(roadmap), [roadmap])
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined)
  // Node conversations live only in this graph instance: switching sessions,
  // reloading or regenerating the roadmap starts with empty node chats.
  const [nodeChats, setNodeChats] = useState<Map<string, RoadmapChatMessage[]>>(
    () => new Map(),
  )
  const [activeEdge, setActiveEdge] = useState<ActiveEdge | null>(null)
  // `exportState` drives the buttons; `exporting` releases the scroll wrapper
  // so the clone is not clipped to the visible viewport.
  const [exportState, setExportState] = useState<ExportState>('idle')
  const [exporting, setExporting] = useState(false)
  const [exportedName, setExportedName] = useState<string | null>(null)
  const captureRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  // Synchronous guard: a rapid second click can land before React re-renders.
  const exportInFlight = useRef(false)
  // Distinguish a touch tap (toggle) from a mouse click (hover already did it).
  // The timestamp lets `focus` ignore the focus that a tap fires before its
  // click, while still activating on later keyboard focus.
  const lastPointer = useRef<{ type: string; at: number }>({ type: 'mouse', at: 0 })
  const tooltipRef = useRef<HTMLDivElement>(null)
  const [tooltipSize, setTooltipSize] = useState({ width: 0, height: 0 })
  // Marker ids are document-global, so each graph instance needs its own.
  const markerId = `roadmap-arrow-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const activeMarkerId = `${markerId}-active`

  const titles = useMemo(
    () => new Map(roadmap.nodes.map((entry) => [entry.id, entry.title])),
    [roadmap],
  )
  const titleFor = (id: string): string => titles.get(id) ?? id

  const selectedNode = selectedId
    ? roadmap.nodes.find((node) => node.id === selectedId)
    : undefined

  const selectedMessages = selectedId
    ? nodeChats.get(selectedId) ?? EMPTY_NODE_MESSAGES
    : EMPTY_NODE_MESSAGES

  const updateNodeMessages = useCallback(
    (nodeId: string, next: RoadmapChatMessage[]) => {
      setNodeChats((current) => {
        if (current.get(nodeId) === next) return current
        const updated = new Map(current)
        updated.set(nodeId, next)
        return updated
      })
    },
    [],
  )

  // A new roadmap invalidates every hovered id and every node conversation.
  useEffect(() => {
    setActiveEdge(null)
    setNodeChats(new Map())
  }, [roadmap])

  // Opening the dialog takes over the interaction; drop the transient state.
  useEffect(() => {
    if (selectedId !== undefined) setActiveEdge(null)
  }, [selectedId])

  // Escape clears a hover-only highlight, even when no edge holds focus.
  useEffect(() => {
    if (!activeEdge) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActiveEdge(null)
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [activeEdge])

  // Measure the rendered tooltip so clamping uses its real size.
  useLayoutEffect(() => {
    const element = tooltipRef.current
    if (!element) return
    const width = element.offsetWidth
    const height = element.offsetHeight
    setTooltipSize((current) =>
      current.width === width && current.height === height ? current : { width, height },
    )
  }, [activeEdge, t])

  const activeRoute = activeEdge
    ? layout.routes.find(
        (route) => route.from === activeEdge.from && route.to === activeEdge.to,
      )
    : undefined

  const tooltipPosition = useMemo(() => {
    if (!activeRoute) return undefined
    const anchor = routeMidpoint(activeRoute)
    const halfWidth = tooltipSize.width / 2
    const minLeft = halfWidth + TOOLTIP_MARGIN
    const maxLeft = Math.max(minLeft, layout.width - halfWidth - TOOLTIP_MARGIN)
    const minTop = tooltipSize.height + TOOLTIP_MARGIN
    const maxTop = Math.max(minTop, layout.height - TOOLTIP_MARGIN)
    return {
      left: Math.min(Math.max(anchor.x, minLeft), maxLeft),
      top: Math.min(Math.max(anchor.y, minTop), maxTop),
    }
  }, [activeRoute, tooltipSize, layout.width, layout.height])

  const toggleEdge = (edge: ActiveEdge) => {
    setActiveEdge((current) =>
      current && current.from === edge.from && current.to === edge.to ? null : edge,
    )
  }

  // True while a focus event belongs to the tap that is about to click.
  const isTouchActivation = () => {
    const pointer = lastPointer.current
    return pointer.type === 'touch' && Date.now() - pointer.at < TOUCH_FOCUS_WINDOW
  }

  const exportBusy = exportState === 'jpeg' || exportState === 'pdf'

  /**
   * Capture the whole roadmap (header + every card and connector) and save it.
   *
   * The scroll wrapper is released before the capture so the clone is laid out
   * at the full graph width instead of the visible slice; transient edge state
   * is cleared first so no tooltip is baked in. Everything is restored in
   * `finally`, including on failure.
   */
  const runExport = async (format: ExportFormat) => {
    const node = captureRef.current
    if (!node || exportInFlight.current) return

    exportInFlight.current = true
    setActiveEdge(null)
    setExportedName(null)
    setExportState(format)

    const scroll = scrollRef.current
    const previousScrollLeft = scroll?.scrollLeft ?? 0
    let failed = false

    try {
      setExporting(true)
      await nextPaint()
      await nextPaint()

      if (scroll) scroll.scrollLeft = 0
      const width = Math.max(node.scrollWidth, node.clientWidth, layout.width)
      const height = Math.max(node.scrollHeight, node.clientHeight, layout.height)

      const filename = roadmapExportFilename({
        prompt: sourcePrompt,
        title: roadmap.title,
        format,
      })

      const { exportRoadmapJpeg, resolveExportBackground } = await import(
        '@/services/roadmap/export-image'
      )
      const jpeg = await exportRoadmapJpeg(node, {
        width,
        height,
        background: resolveExportBackground(),
      })

      let blob = jpeg
      if (format === 'pdf') {
        const { jpegBlobToPdf } = await import('@/services/roadmap/export-pdf')
        blob = await jpegBlobToPdf(jpeg, width, height)
      }

      downloadBlob(blob, filename)
      setExportedName(filename)
    } catch (error) {
      failed = true
      console.error('Roadmap export failed', error)
    } finally {
      setExporting(false)
      exportInFlight.current = false
      setExportState(failed ? 'error' : 'idle')
      // Restore the scroll position once the wrapper is scrollable again.
      void nextPaint().then(() => {
        if (scroll) scroll.scrollLeft = previousScrollLeft
      })
    }
  }

  const exportStatus = exportBusy
    ? t('roadmap.exporting')
    : exportedName
      ? t('roadmap.exportSuccess', { filename: exportedName })
      : ''

  return (
    <div data-testid="roadmap-graph" className="min-w-0 max-w-full">
      <div ref={captureRef} className="min-w-0 max-w-full bg-surface-raised">
        <header className="mb-3 flex min-w-0 max-w-full flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 max-w-full">
            <BaseTypography as="h2" variant="heading" className="break-words">
              {roadmap.title}
            </BaseTypography>
            <BaseTypography as="p" variant="caption" className="break-words">
              {roadmap.topic} · {t('roadmap.steps', { count: roadmap.nodes.length })} ·{' '}
              {t('roadmap.selectStep')}
            </BaseTypography>
            {roadmap.summary && (
              <BaseTypography
                as="p"
                variant="body"
                className="mt-1 whitespace-pre-wrap break-words"
              >
                {roadmap.summary}
              </BaseTypography>
            )}
          </div>

          {/* Never part of the capture: the action row filters itself out. */}
          <div
            data-export-ignore="true"
            className="ml-auto flex min-w-0 max-w-full flex-col items-end gap-1"
          >
            <div className="flex max-w-full flex-wrap items-center justify-end gap-2">
              <BaseButton
                type="button"
                variant="secondary"
                size="sm"
                data-testid="roadmap-export-jpeg-button"
                onClick={() => void runExport('jpeg')}
                disabled={exportBusy}
                className="text-center text-fg"
              >
                {exportState === 'jpeg' ? t('roadmap.exporting') : t('roadmap.exportJpeg')}
              </BaseButton>
              <BaseButton
                type="button"
                variant="secondary"
                size="sm"
                data-testid="roadmap-export-pdf-button"
                onClick={() => void runExport('pdf')}
                disabled={exportBusy}
                className="text-center text-fg"
              >
                {exportState === 'pdf' ? t('roadmap.exporting') : t('roadmap.exportPdf')}
              </BaseButton>
            </div>
            <BaseTypography
              as="p"
              variant="plain"
              role="status"
              aria-live="polite"
              data-testid="roadmap-export-status"
              className={
                exportStatus
                  ? 'max-w-full break-words text-right text-xs text-status-success'
                  : 'sr-only'
              }
            >
              {exportStatus}
            </BaseTypography>
            {exportState === 'error' && (
              <BaseTypography
                as="p"
                variant="plain"
                role="alert"
                data-testid="roadmap-export-error"
                className="max-w-full break-words text-right text-xs text-status-danger"
              >
                {t('roadmap.exportFailed')}
              </BaseTypography>
            )}
          </div>
        </header>

        <div
          ref={scrollRef}
          data-testid="roadmap-scroll"
          className={
            exporting
              ? 'min-w-0 max-w-full overflow-visible pb-1'
              : 'min-w-0 max-w-full overflow-x-auto overscroll-x-contain pb-1'
          }
        >
          <div
            className="relative"
            style={{ width: layout.width, height: layout.height }}
            onPointerDownCapture={(event) => {
              // Any press outside a connector hit path dismisses the tooltip.
              const target = event.target
              if (
                target instanceof Element &&
                target.closest('[data-testid="roadmap-edge-hit"]')
              ) {
                return
              }
              setActiveEdge(null)
            }}
          >
            {layout.routes.length > 0 && (
              <svg
                className="pointer-events-none absolute inset-0"
                width={layout.width}
                height={layout.height}
                role="group"
                aria-label={t('roadmap.edgesLabel')}
              >
                <defs aria-hidden="true">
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
                  <marker
                    id={activeMarkerId}
                    viewBox="0 0 6 6"
                    refX="6"
                    refY="3"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto"
                  >
                    <path d="M0,0 L6,3 L0,6 z" fill="rgb(var(--accent))" />
                  </marker>
                </defs>
                {layout.routes.map((route) => {
                  const edge: ActiveEdge = { from: route.from, to: route.to }
                  const isActive =
                    activeEdge?.from === route.from && activeEdge?.to === route.to
                  const path = route.points
                    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
                    .join(' ')

                  return (
                    <g
                      key={`${route.from}->${route.to}`}
                      data-testid="roadmap-edge-group"
                      data-edge-id={`${route.from}->${route.to}`}
                      onPointerEnter={(event) => {
                        // Touch generates enter/leave around every tap; the click
                        // toggle owns that interaction instead.
                        if (event.pointerType !== 'touch') setActiveEdge(edge)
                      }}
                      onPointerLeave={(event) => {
                        if (event.pointerType !== 'touch') setActiveEdge(null)
                      }}
                      onPointerDown={(event) => {
                        lastPointer.current = { type: event.pointerType, at: Date.now() }
                      }}
                      onFocus={() => {
                        // A touch tap focuses the hit path just before clicking;
                        // let the click toggle own that activation.
                        if (!isTouchActivation()) setActiveEdge(edge)
                      }}
                      onBlur={() => setActiveEdge(null)}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') setActiveEdge(null)
                      }}
                      onClick={() => {
                        if (!isTouchActivation()) return
                        toggleEdge(edge)
                        // The tap is complete; later focus (keyboard, dialog)
                        // must activate the edge again.
                        lastPointer.current = { type: 'touch', at: 0 }
                      }}
                    >
                      <path
                        aria-hidden="true"
                        data-testid="roadmap-edge"
                        data-edge-id={`${route.from}->${route.to}`}
                        data-edge-from={route.from}
                        data-edge-to={route.to}
                        data-multi-level={route.multiLevel ? 'true' : undefined}
                        d={path}
                        fill="none"
                        stroke={isActive ? 'rgb(var(--accent))' : 'rgb(var(--roadmap-edge))'}
                        strokeWidth={isActive ? 2.5 : 1.5}
                        strokeLinejoin="round"
                        markerEnd={`url(#${isActive ? activeMarkerId : markerId})`}
                      />
                      <path
                        data-testid="roadmap-edge-hit"
                        d={path}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={12}
                        strokeLinejoin="round"
                        style={{ pointerEvents: 'stroke' }}
                        tabIndex={0}
                        role="img"
                        aria-label={t('roadmap.edgeAriaLabel', {
                          from: titleFor(route.from),
                          to: titleFor(route.to),
                        })}
                      />
                    </g>
                  )
                })}
              </svg>
            )}

            {layout.nodes.map(({ id, node, x, y, width, height }) => {
              const highlighted =
                activeRoute !== undefined &&
                (activeRoute.from === id || activeRoute.to === id)

              return (
                <BaseButton
                  key={id}
                  type="button"
                  variant="unstyled"
                  size="none"
                  data-testid="roadmap-node"
                  data-node-id={id}
                  onClick={() => setSelectedId(id)}
                  aria-haspopup="dialog"
                  style={{ position: 'absolute', left: x, top: y, width, height }}
                  className={`flex flex-col justify-between rounded-lg border border-border bg-surface-raised p-3 text-left !font-normal shadow-sm transition hover:border-accent hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                    highlighted
                      ? 'ring-2 ring-accent ring-offset-2 ring-offset-surface-raised'
                      : ''
                  }`}
                >
                  <span className="line-clamp-2 text-sm font-semibold text-fg">
                    {node.title}
                  </span>
                  <span className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-fg-muted">{node.duration}</span>
                    <BaseBadge tone={DIFFICULTY_TONES[node.difficulty]}>
                      {t(DIFFICULTY_MESSAGE_KEYS[node.difficulty])}
                    </BaseBadge>
                  </span>
                </BaseButton>
              )
            })}

            {activeRoute && tooltipPosition && (
              <div
                ref={tooltipRef}
                role="tooltip"
                data-testid="roadmap-edge-tooltip"
                style={{
                  left: tooltipPosition.left,
                  top: tooltipPosition.top,
                  transform: 'translate(-50%, -100%)',
                }}
                className="pointer-events-none absolute z-20 max-w-[min(16rem,calc(100vw-1rem))] break-words rounded-md border border-border bg-surface-raised px-2.5 py-1.5 text-xs font-medium leading-snug text-fg shadow-lg"
              >
                {t('roadmap.edgeTooltip', {
                  from: titleFor(activeRoute.from),
                  to: titleFor(activeRoute.to),
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      <RoadmapNodeDialog
        roadmap={roadmap}
        node={selectedNode}
        settings={settings}
        isConfigured={isConfigured}
        nodeMessages={selectedMessages}
        onNodeMessagesChange={(next) => {
          if (selectedId) updateNodeMessages(selectedId, next)
        }}
        onOpenSettings={onOpenSettings}
        onClose={() => setSelectedId(undefined)}
      />
    </div>
  )
}
