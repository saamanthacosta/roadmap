/**
 * Accessible mind-map tree.
 *
 * The generated mind map is a single-root hierarchy, so it is rendered as a
 * flat `role="tree"` of `treeitem` rows with `aria-level` carrying the depth.
 * A flat list (instead of nested lists) means indentation never accumulates:
 * each row caps its own inset, so a deep hierarchy and long labels wrap inside
 * the rail instead of overflowing it. Arrow keys traverse the visible tree
 * (Right expands or enters, Left collapses or returns to the parent,
 * Up/Down/Home/End move between visible nodes).
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useI18n } from '@/i18n/i18n-context'
import type { MindMap as MindMapData, MindMapNode } from '@/types/study'
import { BaseButton, BaseTypography } from '@/components/ui'

export interface MindMapProps {
  mindMap: MindMapData
}

/** Longest indent a row may reach, in pixels; deeper rows stop at the cap. */
const MAX_INDENT = 96

/** Pixels added per nesting level. */
const INDENT_STEP = 12

interface VisibleNode {
  node: MindMapNode
  parentId?: string
  depth: number
}

/**
 * Expand/collapse/leaf marker.
 *
 * Drawn as an SVG instead of a text glyph (`▾`/`▸`/`•`) because axe cannot
 * evaluate the contrast of a text node made only of non-text characters and
 * reports it as `incomplete`. An aria-hidden icon carries the same meaning
 * visually while leaving nothing for the contrast rule to guess about.
 */
function TreeMarker({ state }: { state: 'open' | 'closed' | 'leaf' }) {
  if (state === 'leaf') {
    return (
      <span
        aria-hidden="true"
        className="flex h-3 w-3 shrink-0 items-center justify-center text-fg-muted"
      >
        <span className="h-1 w-1 rounded-full bg-current" />
      </span>
    )
  }

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-3 w-3 shrink-0 text-fg-muted"
    >
      {state === 'open' ? <path d="m4 6 4 4 4-4" /> : <path d="m6 4 4 4-4 4" />}
    </svg>
  )
}

function allIds(node: MindMapNode, ids: Set<string>): Set<string> {
  ids.add(node.id)
  node.children.forEach((child) => allIds(child, ids))
  return ids
}

function findNode(node: MindMapNode, id: string): MindMapNode | undefined {
  if (node.id === id) return node
  for (const child of node.children) {
    const found = findNode(child, id)
    if (found) return found
  }
  return undefined
}

/** Flatten the currently expanded tree in visual order. */
function visibleNodes(root: MindMapNode, openIds: Set<string>): VisibleNode[] {
  const rows: VisibleNode[] = []
  const walk = (node: MindMapNode, parentId: string | undefined, depth: number) => {
    rows.push({ node, parentId, depth })
    if (!openIds.has(node.id)) return
    node.children.forEach((child) => walk(child, node.id, depth + 1))
  }
  walk(root, undefined, 0)
  return rows
}

export default function MindMap({ mindMap }: MindMapProps) {
  const { t } = useI18n()
  const containerRef = useRef<HTMLUListElement>(null)
  const [openIds, setOpenIds] = useState<Set<string>>(() => allIds(mindMap.root, new Set()))
  const [focusedId, setFocusedId] = useState(mindMap.root.id)

  const ids = useMemo(() => allIds(mindMap.root, new Set()), [mindMap.root])
  const rows = useMemo(
    () => visibleNodes(mindMap.root, openIds),
    [mindMap.root, openIds],
  )

  // A regenerated map starts fully expanded with its root focused.
  useEffect(() => {
    setOpenIds(allIds(mindMap.root, new Set()))
    setFocusedId(mindMap.root.id)
  }, [mindMap.root])

  const focusNode = (id: string) => {
    setFocusedId(id)
    const buttons = containerRef.current?.querySelectorAll<HTMLButtonElement>('[data-tree-node]')
    buttons?.forEach((button) => {
      if (button.dataset.treeNode === id) button.focus()
    })
  }

  const toggle = (id: string) => {
    setOpenIds((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const target = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-tree-node]')
    if (!target) return
    const id = target.dataset.treeNode
    if (!id) return

    const buttons = Array.from(
      containerRef.current?.querySelectorAll<HTMLButtonElement>('[data-tree-node]') ?? [],
    )
    const index = buttons.indexOf(target)
    const moveTo = (nextIndex: number) => {
      const next = buttons[(nextIndex + buttons.length) % buttons.length]
      if (next?.dataset.treeNode) focusNode(next.dataset.treeNode)
    }

    const node = findNode(mindMap.root, id)
    const children = node?.children ?? []
    const hasChildren = children.length > 0
    const open = openIds.has(id)

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        moveTo(index + 1)
        break
      case 'ArrowUp':
        event.preventDefault()
        moveTo(index - 1)
        break
      case 'Home':
        event.preventDefault()
        moveTo(0)
        break
      case 'End':
        event.preventDefault()
        moveTo(buttons.length - 1)
        break
      case 'ArrowRight':
        event.preventDefault()
        if (hasChildren && !open) toggle(id)
        else if (hasChildren) focusNode(children[0].id)
        break
      case 'ArrowLeft':
        event.preventDefault()
        if (hasChildren && open) toggle(id)
        else if (target.dataset.parent) focusNode(target.dataset.parent)
        break
      default:
        break
    }
  }

  if (ids.size === 0) {
    return (
      <BaseTypography
        as="p"
        variant="caption"
        data-testid="mind-map-empty"
        className="px-2 py-4"
      >
        {t('study.mindMap.empty')}
      </BaseTypography>
    )
  }

  return (
    <ul
      ref={containerRef}
      role="tree"
      aria-label={t('study.mindMap.ariaLabel')}
      data-testid="mind-map"
      onKeyDown={handleKeyDown}
      className="min-w-0 space-y-0.5 overflow-x-hidden"
    >
      {rows.map(({ node, parentId, depth }) => {
        const hasChildren = node.children.length > 0
        const open = openIds.has(node.id)

        return (
          <li
            key={node.id}
            role="treeitem"
            aria-expanded={hasChildren ? open : undefined}
            aria-selected={focusedId === node.id}
            aria-level={depth + 1}
            className="relative min-w-0"
            style={{ paddingLeft: Math.min(depth * INDENT_STEP, MAX_INDENT) }}
          >
            <span
              aria-hidden="true"
              className="absolute bottom-0 left-0 top-0 w-px bg-border"
            />
            <BaseButton
              type="button"
              variant="unstyled"
              size="none"
              data-tree-node={node.id}
              data-testid="mind-map-node"
              data-node-id={node.id}
              data-parent={parentId}
              tabIndex={focusedId === node.id ? 0 : -1}
              onFocus={() => setFocusedId(node.id)}
              onClick={() => {
                if (hasChildren) toggle(node.id)
              }}
              className="touch-target flex w-full min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-sm !font-normal text-fg-body transition-colors hover:bg-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <TreeMarker state={!hasChildren ? 'leaf' : open ? 'open' : 'closed'} />
              <span className="min-w-0 break-words">{node.label}</span>
            </BaseButton>
          </li>
        )
      })}
    </ul>
  )
}
