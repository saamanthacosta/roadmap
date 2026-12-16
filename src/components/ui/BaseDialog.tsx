import {
  forwardRef,
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  type DialogHTMLAttributes,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type Ref,
} from 'react'
import { BaseIconButton } from './BaseIconButton'
import { BaseTypography } from './BaseTypography'
import { cx } from './styles'
import { useMediaQuery } from './useMediaQuery'

export type DialogSide = 'left' | 'right' | 'bottom'
export type DialogBreakpoint = 'md' | 'lg'
export type DialogSize = 'sm' | 'md' | 'lg'

const BREAKPOINT_PX: Record<DialogBreakpoint, number> = {
  md: 768,
  lg: 1024,
}

const SIZE_CLASSES: Record<
  DialogSize,
  { modal: string; content: string }
> = {
  sm: {
    modal: 'w-[min(32rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)]',
    content: 'max-h-[calc(100dvh-2rem)]',
  },
  md: {
    modal: 'w-[min(44rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)]',
    content: 'max-h-[calc(100dvh-2rem)]',
  },
  lg: {
    modal: 'w-[min(64rem,calc(100vw-2rem))] max-h-[90dvh]',
    content: 'max-h-[90dvh]',
  },
}

const BACKDROP_CLASS = 'backdrop:bg-black/40 dark:backdrop:bg-black/70'
const SURFACE_CLASS = 'bg-surface-raised p-0 text-fg shadow-xl'

export interface BaseDialogProps
  extends Omit<
    DialogHTMLAttributes<HTMLDialogElement>,
    'title' | 'children' | 'open' | 'onClose' | 'onClick' | 'onKeyDown' | 'onCancel'
  > {
  open: boolean
  /** Called after the dialog closes, however it was dismissed. */
  onClose: () => void
  /** Drawer anchor below the breakpoint; centered modal at/above it. */
  side?: DialogSide
  /** Breakpoint below which the dialog becomes a drawer. Defaults to `md`. */
  drawerBelow?: DialogBreakpoint
  /** Modal width/max-height preset on desktop. Defaults to `md`. */
  size?: DialogSize
  /** Built-in header title; ignored when `header` is supplied. */
  title?: ReactNode
  /** Optional supporting copy under the built-in title. */
  description?: ReactNode
  /** Custom header composition (takes precedence over `title`). */
  header?: ReactNode
  showCloseButton?: boolean
  closeLabel?: string
  closeButtonTestId?: string
  /** Body wrapper classes; defaults to an internal scroll container. */
  bodyClassName?: string
  className?: string
  children?: ReactNode
  onClick?: (event: MouseEvent<HTMLDialogElement>) => void
  onKeyDown?: (event: KeyboardEvent<HTMLDialogElement>) => void
  onCancel?: (event: React.SyntheticEvent<HTMLDialogElement>) => void
  'data-testid'?: string
}

function assignRef<T>(ref: Ref<T> | undefined, value: T | null): void {
  if (typeof ref === 'function') ref(value)
  else if (ref && typeof ref === 'object') {
    ;(ref as { current: T | null }).current = value
  }
}

/**
 * Responsive native-dialog primitive.
 *
 * At or above the breakpoint it renders as a centered modal; below it the same
 * native `<dialog>` becomes a left/right/bottom drawer. `showModal()` owns the
 * backdrop, focus trap and focus restoration; the layout reacts live to
 * viewport changes while open.
 */
export const BaseDialog = forwardRef<HTMLDialogElement, BaseDialogProps>(
  function BaseDialog(
    {
      open,
      onClose,
      side = 'bottom',
      drawerBelow = 'md',
      size = 'md',
      title,
      description,
      header,
      showCloseButton = false,
      closeLabel,
      closeButtonTestId,
      bodyClassName,
      className,
      children,
      onClick,
      onKeyDown,
      onCancel,
      'data-testid': dataTestId,
      'aria-labelledby': ariaLabelledBy,
      'aria-describedby': ariaDescribedBy,
      ...rest
    },
    ref,
  ) {
    const dialogRef = useRef<HTMLDialogElement>(null)
    const generatedId = useId().replace(/[^a-zA-Z0-9_-]/g, '')
    const titleId = title !== undefined ? `dialog-title-${generatedId}` : undefined
    const descriptionId =
      description !== undefined ? `dialog-description-${generatedId}` : undefined

    const breakpointPx = BREAKPOINT_PX[drawerBelow]
    const isDrawer = useMediaQuery(`(max-width: ${breakpointPx - 0.02}px)`)

    const setRefs = useCallback(
      (node: HTMLDialogElement | null) => {
        dialogRef.current = node
        assignRef(ref, node)
      },
      [ref],
    )

    // Layout effect so the dialog is no longer display:none before children's
    // passive effects measure layout (e.g. the node-chat composer).
    useLayoutEffect(() => {
      const dialog = dialogRef.current
      if (!dialog) return
      if (open && !dialog.open) dialog.showModal()
      else if (!open && dialog.open) dialog.close()
    }, [open])

    const requestClose = useCallback(() => {
      const dialog = dialogRef.current
      if (dialog?.open) dialog.close()
    }, [])

    const handleClick = (event: MouseEvent<HTMLDialogElement>) => {
      onClick?.(event)
      // A click on the dialog itself (not its content) is a backdrop click.
      if (event.target === event.currentTarget) requestClose()
    }

    const handleKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
      onKeyDown?.(event)
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault()
        requestClose()
      }
    }

    const handleCancel = (event: React.SyntheticEvent<HTMLDialogElement>) => {
      onCancel?.(event)
      if (!event.defaultPrevented) {
        event.preventDefault()
        requestClose()
      }
    }

    const sizeClasses = SIZE_CLASSES[size]

    // Native modal dialogs pin `top: 0` and `left: 0` in the UA stylesheet; the
    // opposite anchor must be reset explicitly or right/bottom drawers render
    // top/left-anchored due to the over-constrained inset box.
    const drawerClass =
      side === 'left'
        ? `fixed inset-y-0 left-0 right-auto m-0 h-full max-h-none w-80 max-w-[85vw] overflow-hidden rounded-none safe-top safe-bottom safe-left ${SURFACE_CLASS} ${BACKDROP_CLASS}`
        : side === 'right'
          ? `fixed inset-y-0 right-0 left-auto m-0 h-full max-h-none w-80 max-w-[85vw] overflow-hidden rounded-none safe-top safe-bottom safe-right ${SURFACE_CLASS} ${BACKDROP_CLASS}`
          : `fixed inset-x-0 bottom-0 top-auto m-0 max-h-[90dvh] w-full max-w-none overflow-hidden rounded-b-none rounded-t-xl safe-x safe-bottom ${SURFACE_CLASS} ${BACKDROP_CLASS}`

    const modalClass = `m-auto overflow-hidden rounded-lg ${sizeClasses.modal} ${SURFACE_CLASS} ${BACKDROP_CLASS}`

    const contentClass = isDrawer
      ? side === 'bottom'
        ? 'flex max-h-[90dvh] min-h-0 flex-col'
        : 'flex h-full min-h-0 flex-col'
      : cx('flex min-h-0 flex-col', sizeClasses.content)

    const resolvedBodyClass =
      bodyClassName ?? 'min-h-0 overflow-y-auto overscroll-contain'

    return (
      // Native <dialog> handles backdrop clicks and Escape at the element level.
      // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
      <dialog
        ref={setRefs}
        data-testid={dataTestId}
        data-mode={isDrawer ? 'drawer' : 'modal'}
        data-side={isDrawer ? side : undefined}
        aria-labelledby={
          ariaLabelledBy ?? (title !== undefined ? titleId : undefined)
        }
        aria-describedby={
          ariaDescribedBy ??
          (description !== undefined ? descriptionId : undefined)
        }
        onClose={onClose}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        onCancel={handleCancel}
        className={cx(isDrawer ? drawerClass : modalClass, className)}
        {...rest}
      >
        {open ? (
          <div className={contentClass} data-dialog-content="">
            {header ?? (title !== undefined ? (
              <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border p-4">
                <div className="min-w-0">
                  <BaseTypography
                    as="h2"
                    variant="dialogTitle"
                    id={titleId}
                  >
                    {title}
                  </BaseTypography>
                  {description !== undefined ? (
                    <BaseTypography
                      as="p"
                      variant="muted"
                      id={descriptionId}
                      className="mt-1 break-words text-sm"
                    >
                      {description}
                    </BaseTypography>
                  ) : null}
                </div>
                {showCloseButton ? (
                  <BaseIconButton
                    type="button"
                    data-testid={closeButtonTestId}
                    onClick={requestClose}
                    aria-label={closeLabel ?? 'Close'}
                    size="sm"
                    variant="ghost"
                    className="shrink-0"
                  >
                    <span aria-hidden="true" className="text-xl leading-none">
                      ×
                    </span>
                  </BaseIconButton>
                ) : null}
              </div>
            ) : null)}
            <div className={resolvedBodyClass}>{children}</div>
          </div>
        ) : null}
      </dialog>
    )
  },
)

export default BaseDialog
