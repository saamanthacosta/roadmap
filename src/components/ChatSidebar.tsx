/**
 * Chat session sidebar.
 *
 * At `md` and above it is a fixed column beside the transcript; below `md` the
 * same list opens as a native `<dialog>` drawer. Native `showModal()` gives the
 * drawer a backdrop, Escape-to-close, focus trapping and focus restoration to
 * the header toggle for free, mirroring `SettingsModal`.
 *
 * The list owns its own vertical scroll while the document stays locked. Each
 * session is a select button with `aria-current` for the active one, plus a
 * per-row menu for inline rename and a confirmed delete.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { ChatSession } from '../lib/chat/sessions'
import { useI18n } from '../lib/i18n/i18n-context'

export interface ChatSidebarProps {
  /** Listed sessions only, newest first. */
  sessions: ChatSession[]
  /** Id of the active session. */
  activeId: string
  /** False when storage is blocked, absent or full. */
  storageAvailable: boolean
  /** Start a fresh conversation. */
  onCreate: () => void
  /** Switch to a session. */
  onSelect: (id: string) => void
  /** Rename a session. */
  onRename: (id: string, title: string) => void
  /** Delete a session (the row has already asked for confirmation). */
  onDelete: (id: string) => void
  /** Drawer visibility below `md`. */
  open: boolean
  /** Close the drawer. */
  onClose: () => void
}

const rowButtonClass =
  'flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-2 text-left text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'

const iconButtonClass =
  'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-fg-muted transition-colors hover:bg-surface-muted hover:text-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'

function PlusIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4 shrink-0"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

function EllipsisIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4">
      <circle cx="5" cy="12" r="1.75" />
      <circle cx="12" cy="12" r="1.75" />
      <circle cx="19" cy="12" r="1.75" />
    </svg>
  )
}

interface SidebarBodyProps extends Omit<ChatSidebarProps, 'open' | 'onClose'> {
  /** Called after any navigation action so the mobile drawer can close. */
  onNavigate: () => void
}

function SidebarBody({
  sessions,
  activeId,
  storageAvailable,
  onCreate,
  onSelect,
  onRename,
  onDelete,
  onNavigate,
}: SidebarBodyProps) {
  const { t } = useI18n()
  const listRef = useRef<HTMLUListElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuTriggerRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [menuId, setMenuId] = useState<string | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [draftTitle, setDraftTitle] = useState('')
  const [confirmId, setConfirmId] = useState<string | null>(null)
  // Escape unmounts the input; guard the blur handler from committing it.
  const cancelRenameRef = useRef(false)

  // Close an open menu or confirmation when the user navigates elsewhere.
  useEffect(() => {
    setMenuId(null)
    setConfirmId(null)
    setRenamingId(null)
  }, [activeId])

  // Opening the menu moves focus into it; the trigger is restored on Escape.
  useEffect(() => {
    if (!menuId) return
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
  }, [menuId])

  const closeMenu = (returnFocus = true) => {
    const id = menuId
    setMenuId(null)
    if (returnFocus && id) menuTriggerRefs.current[id]?.focus()
  }

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    )
    if (items.length === 0) return
    const index = items.indexOf(document.activeElement as HTMLElement)
    let next: number | undefined
    switch (event.key) {
      case 'ArrowDown':
        next = (index + 1) % items.length
        break
      case 'ArrowUp':
        next = (index - 1 + items.length) % items.length
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = items.length - 1
        break
      case 'Escape':
        event.preventDefault()
        event.stopPropagation()
        closeMenu(true)
        return
      case 'Tab':
        setMenuId(null)
        return
      default:
        return
    }
    event.preventDefault()
    event.stopPropagation()
    items[next]?.focus()
  }

  const beginRename = (session: ChatSession) => {
    setMenuId(null)
    setConfirmId(null)
    cancelRenameRef.current = false
    setRenamingId(session.id)
    setDraftTitle(session.title || t('sidebar.untitled'))
  }

  const commitRename = () => {
    if (cancelRenameRef.current) {
      cancelRenameRef.current = false
      setRenamingId(null)
      return
    }
    if (renamingId) onRename(renamingId, draftTitle)
    setRenamingId(null)
  }

  const cancelRename = () => {
    cancelRenameRef.current = true
    setRenamingId(null)
  }

  const choose = (id: string) => {
    onSelect(id)
    onNavigate()
  }

  const confirmDelete = (id: string) => {
    onDelete(id)
    setConfirmId(null)
    onNavigate()
  }

  const handleListKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const buttons = Array.from(
      listRef.current?.querySelectorAll<HTMLButtonElement>('[data-session-select]') ?? [],
    )
    if (buttons.length === 0) return
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const next =
      event.key === 'ArrowDown'
        ? (index + 1) % buttons.length
        : (index - 1 + buttons.length) % buttons.length
    event.preventDefault()
    buttons[next === -1 ? 0 : next]?.focus()
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 p-3">
        <button
          type="button"
          data-testid="sidebar-new-session-button"
          onClick={() => {
            onCreate()
            onNavigate()
          }}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-surface-raised px-3 py-2 text-sm font-medium text-fg transition-colors hover:bg-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <PlusIcon />
          {t('sidebar.newChat')}
        </button>
      </div>

      {!storageAvailable && (
        <p
          role="status"
          data-testid="sidebar-storage-warning"
          className="mx-3 mb-2 shrink-0 rounded-md bg-status-warning/10 px-2 py-1.5 text-xs text-status-warning"
        >
          {t('sidebar.persistenceWarning')}
        </p>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-3">
        {sessions.length === 0 ? (
          <p data-testid="sidebar-empty" className="px-2 py-6 text-center text-xs text-fg-muted">{t('sidebar.empty')}</p>
        ) : (
          <ul
            ref={listRef}
            aria-label={t('sidebar.sessionsLabel')}
            data-testid="sidebar-session-list"
            onKeyDown={handleListKeyDown}
            className="space-y-1"
          >
            {sessions.map((session) => {
              const active = session.id === activeId
              const renaming = renamingId === session.id
              const confirming = confirmId === session.id
              const menuOpen = menuId === session.id
              const title = session.title || t('sidebar.untitled')

              return (
                <li key={session.id} data-testid="sidebar-session-item" data-session-id={session.id} className="relative">
                  {renaming ? (
                    <input
                      autoFocus
                      value={draftTitle}
                      data-testid="sidebar-rename-input"
                      aria-label={t('sidebar.renameLabel')}
                      onChange={(event) => setDraftTitle(event.target.value)}
                      onBlur={commitRename}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          commitRename()
                        } else if (event.key === 'Escape') {
                          event.preventDefault()
                          cancelRename()
                        }
                      }}
                      className="w-full rounded-lg border border-accent bg-surface px-2 py-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-accent"
                    />
                  ) : confirming ? (
                    <div
                      role="alertdialog"
                      data-testid="sidebar-delete-confirm"
                      aria-label={t('sidebar.deleteConfirmTitle')}
                      className="rounded-lg border border-border bg-surface p-2 text-xs"
                    >
                      <p className="text-fg">{t('sidebar.deleteConfirmTitle')}</p>
                      <p className="mt-1 truncate text-fg-muted" title={title}>
                        {t('sidebar.deleteConfirmBody', { title })}
                      </p>
                      <div className="mt-2 flex justify-end gap-1">
                        <button
                          type="button"
                          data-testid="sidebar-delete-cancel-button"
                          onClick={() => setConfirmId(null)}
                          className="rounded-md px-2 py-1 font-medium text-fg-body hover:bg-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        >
                          {t('sidebar.cancel')}
                        </button>
                        <button
                          type="button"
                          data-testid="sidebar-delete-confirm-button"
                          onClick={() => confirmDelete(session.id)}
                          className="rounded-md bg-status-danger px-2 py-1 font-medium text-surface-raised hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-status-danger"
                        >
                          {t('sidebar.delete')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      className={`flex items-center gap-1 rounded-lg ${
                        active
                          ? 'bg-accent/10 text-accent-strong'
                          : 'text-fg-body hover:bg-surface-muted'
                      }`}
                    >
                      <button
                        type="button"
                        data-session-select
                        data-testid="sidebar-session-select-button"
                        aria-current={active ? 'true' : undefined}
                        title={title}
                        onClick={() => choose(session.id)}
                        className={rowButtonClass}
                      >
                        <span className="min-w-0 flex-1 truncate">{title}</span>
                      </button>
                      <div className="relative shrink-0 pr-1">
                        <button
                          type="button"
                          data-testid="sidebar-session-menu-trigger"
                          ref={(element) => {
                            menuTriggerRefs.current[session.id] = element
                          }}
                          aria-label={t('sidebar.sessionMenu')}
                          aria-haspopup="menu"
                          aria-expanded={menuOpen}
                          onClick={() => setMenuId(menuOpen ? null : session.id)}
                          className={iconButtonClass}
                        >
                          <EllipsisIcon />
                        </button>
                        {menuOpen && (
                          <div
                            ref={menuRef}
                            role="menu"
                            data-testid="sidebar-session-menu"
                            aria-label={t('sidebar.sessionMenu')}
                            onKeyDown={handleMenuKeyDown}
                            className="absolute right-0 top-full z-20 mt-1 min-w-[9rem] max-w-[calc(100vw-1rem)] overflow-hidden rounded-lg border border-border bg-surface-raised py-1.5 shadow-lg"
                          >
                            <button
                              type="button"
                              role="menuitem"
                              data-testid="sidebar-session-rename-button"
                              onClick={() => beginRename(session)}
                              className="flex min-h-11 w-full items-center px-4 py-3 text-left text-sm text-fg-body hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none"
                            >
                              {t('sidebar.rename')}
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              data-testid="sidebar-session-delete-button"
                              onClick={() => {
                                setMenuId(null)
                                setConfirmId(session.id)
                              }}
                              className="flex min-h-11 w-full items-center px-4 py-3 text-left text-sm text-status-danger hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none"
                            >
                              {t('sidebar.delete')}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}

export default function ChatSidebar({
  open,
  onClose,
  ...bodyProps
}: ChatSidebarProps) {
  const { t } = useI18n()
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    else if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <>
      <aside
        data-testid="sidebar"
        className="hidden w-64 shrink-0 border-r border-border bg-surface-raised md:flex md:flex-col"
      >
        <SidebarBody {...bodyProps} onNavigate={() => {}} />
      </aside>

      <dialog
        ref={dialogRef}
        data-testid="sidebar-drawer"
        aria-label={t('sidebar.sessionsLabel')}
        onClose={onClose}
        onClick={(event) => {
          // A click on the dialog itself (not its content) is a backdrop click.
          if (event.target === event.currentTarget) dialogRef.current?.close()
        }}
        className="fixed inset-y-0 left-0 m-0 h-full max-h-none w-80 max-w-[85vw] rounded-none bg-surface-raised p-0 text-fg shadow-xl backdrop:bg-black/40 dark:backdrop:bg-black/70 md:hidden"
      >
        {open && <SidebarBody {...bodyProps} onNavigate={onClose} />}
      </dialog>
    </>
  )
}
