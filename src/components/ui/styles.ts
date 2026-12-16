/**
 * Shared token-based class maps for the UI primitives.
 *
 * Everything here composes the semantic colour tokens defined in
 * `src/index.css` (`surface`, `surface-raised`, `surface-muted`, `fg`,
 * `fg-body`, `fg-muted`, `border`, `accent`, `status-*`) so light/dark themes
 * stay consistent and feature components never repeat raw colour strings.
 */

/** Join conditional class names without dragging in a dependency. */
export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ')
}

export const focusRingClass =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'

export const focusRingTokenClass = focusRingClass

/** Text presets for `BaseTypography`. */
export const typographyVariants = {
  appTitle: 'min-w-0 truncate text-lg font-bold text-fg sm:text-2xl',
  dialogTitle: 'line-clamp-2 break-words text-lg font-semibold text-fg',
  heading: 'text-base font-semibold text-fg',
  titleSm: 'text-sm font-semibold text-fg',
  overline: 'text-xs font-semibold uppercase tracking-wide text-fg-muted',
  fine: 'text-[11px] font-semibold uppercase tracking-wide text-fg-muted',
  label: 'text-sm font-medium text-fg-body',
  body: 'text-sm text-fg-body',
  bodyStrong: 'text-sm font-medium text-fg',
  muted: 'text-sm text-fg-muted',
  caption: 'text-xs text-fg-muted',
  plain: '',
} as const

export type TypographyVariant = keyof typeof typographyVariants

/** Variants for `BaseButton`. `unstyled` lets custom widgets keep their own layout. */
export const buttonVariants = {
  primary:
    'border border-transparent bg-accent text-surface-raised hover:bg-accent-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
  secondary:
    'border border-border bg-surface-raised text-fg-body hover:bg-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
  outline:
    'border border-border text-fg hover:bg-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
  ghost:
    'border border-transparent text-fg-body hover:bg-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
  danger:
    'border border-transparent bg-status-danger text-surface-raised hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
  success:
    'border border-transparent bg-status-success text-surface-raised hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
  'danger-soft':
    'border border-status-danger bg-status-danger/10 text-status-danger focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
  'danger-outline':
    'border border-status-danger/40 bg-surface-raised text-status-danger hover:bg-status-danger/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-status-danger focus-visible:ring-offset-2 focus-visible:ring-offset-surface-raised',
  'accent-soft':
    'border border-accent bg-accent/10 text-accent-strong hover:bg-accent/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
  'success-soft':
    'border border-transparent bg-status-success/10 text-status-success focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
  'warning-soft':
    'border border-transparent bg-status-warning/10 text-status-warning focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
  unstyled: '',
} as const

export type ButtonVariant = keyof typeof buttonVariants

export const buttonSizes = {
  xs: 'touch-target inline-flex items-center justify-center gap-1 rounded-md px-2 py-1 text-xs',
  sm: 'touch-target inline-flex items-center justify-center gap-1 rounded-md px-2.5 py-1 text-xs',
  md: 'touch-target inline-flex items-center justify-center gap-1.5 rounded px-4 py-2 text-sm',
  lg: 'touch-target inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm',
  none: '',
} as const

export type ButtonSize = keyof typeof buttonSizes

export const buttonBaseClass =
  'font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60'

/** Variants for `BaseIconButton`. */
export const iconButtonVariants = {
  ghost:
    'text-fg-muted hover:bg-surface-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-raised',
  primary:
    'bg-accent text-surface-raised hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-raised disabled:bg-surface-muted disabled:text-fg-muted disabled:opacity-100',
  secondary:
    'border border-border bg-surface-muted text-fg hover:bg-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-raised',
  danger:
    'bg-status-danger text-surface-raised hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-raised',
} as const

export type IconButtonVariant = keyof typeof iconButtonVariants

export const iconButtonSizes = {
  sm: 'touch-target h-8 w-8',
  md: 'touch-target h-9 w-9',
  lg: 'h-11 w-11',
} as const

export type IconButtonSize = keyof typeof iconButtonSizes

export const iconButtonShapes = {
  rounded: 'rounded-md',
  circle: 'rounded-full',
} as const

export type IconButtonShape = keyof typeof iconButtonShapes

export const iconButtonBaseClass =
  'inline-flex shrink-0 items-center justify-center transition-colors disabled:cursor-not-allowed disabled:opacity-60'

/** Shared field styling for inputs/selects/textareas. */
export const inputSizes = {
  sm: 'touch-target w-full rounded-md border border-border bg-surface-raised px-2 py-1.5 text-sm text-fg placeholder:text-fg-muted dark:bg-surface',
  md: 'touch-target w-full rounded border border-border bg-surface-raised px-3 py-2 text-sm text-fg placeholder:text-fg-muted dark:bg-surface',
} as const

export type InputSize = keyof typeof inputSizes

export const fieldBaseClass =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60'

export const fieldInvalidClass =
  'border-status-danger focus-visible:outline-status-danger'

export const selectBaseClass =
  'min-h-11 w-full appearance-none rounded border border-border bg-surface-raised px-4 py-3 pr-11 text-sm text-fg [&>option]:px-2 [&>option]:py-2 dark:bg-surface'

export const textareaVariants = {
  default:
    'w-full rounded border border-border bg-surface-raised px-3 py-2 text-sm text-fg placeholder:text-fg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60 dark:bg-surface',
  composer:
    'touch-target w-full min-w-0 resize-none break-words bg-transparent px-2 py-2.5 text-sm leading-5 text-fg placeholder:text-fg-muted focus:outline-none disabled:cursor-not-allowed disabled:opacity-60',
  plain: '',
} as const

export type TextareaVariant = keyof typeof textareaVariants

export const labelClass = 'mb-1 block text-sm font-medium text-fg-body'

export const helperTextClass = 'mt-1 block break-words text-xs text-fg-muted'

export const errorTextClass = 'mt-1 block break-words text-xs text-status-danger'

/** Variants for `BaseNotice`. */
export const noticeVariants = {
  info: 'border-status-info/40 bg-status-info/10 text-status-info',
  warning: 'border-status-warning/40 bg-status-warning/10 text-status-warning',
  success: 'border-status-success/40 bg-status-success/10 text-status-success',
  error: 'border-status-danger/40 bg-status-danger/10 text-status-danger',
  neutral: 'border-border bg-surface-muted text-fg-body',
} as const

export type NoticeVariant = keyof typeof noticeVariants

export const noticeSizes = {
  xs: 'p-2 text-xs',
  sm: 'px-3 py-2 text-xs',
  md: 'p-3 text-sm',
} as const

export type NoticeSize = keyof typeof noticeSizes

/** Tones for `BaseBadge`. */
export const badgeTones = {
  neutral: 'bg-surface-muted text-fg-body',
  accent: 'bg-accent/10 text-accent-strong',
  success: 'bg-status-success/10 text-status-success',
  warning: 'bg-status-warning/10 text-status-warning',
  danger: 'bg-status-danger/10 text-status-danger',
  info: 'bg-status-info/10 text-status-info',
} as const

export type BadgeTone = keyof typeof badgeTones

/** Shared popover surface and listbox option rows (header dropdowns/session menus). */
export const popoverClass =
  'z-20 mt-1 overflow-hidden rounded-lg border border-border bg-surface-raised py-1.5 shadow-lg'

export const listboxOptionClass = (selected: boolean): string =>
  cx(
    'flex min-h-11 cursor-pointer items-center gap-2 px-4 py-3 text-sm outline-none focus-visible:bg-surface-muted',
    selected
      ? 'bg-accent/10 text-accent-strong'
      : 'text-fg-body hover:bg-surface-muted',
  )

/** 44px touch-target sizing for compact controls on touch layouts. */
export const touchTargetClass = 'touch-target'

/** Token-based element styles for `BaseMarkdown`. */
export const markdownClasses = {
  root: 'min-w-0 max-w-full break-words space-y-2 text-sm leading-relaxed text-fg-body',
  paragraph: 'my-0 break-words',
  h1: 'mb-1 mt-3 break-words text-lg font-semibold text-fg first:mt-0',
  h2: 'mb-1 mt-3 break-words text-base font-semibold text-fg first:mt-0',
  h3: 'mb-1 mt-2 break-words text-sm font-semibold text-fg first:mt-0',
  h4: 'mb-1 mt-2 break-words text-sm font-semibold text-fg first:mt-0',
  h5: 'mb-1 mt-2 break-words text-xs font-semibold uppercase tracking-wide text-fg-muted first:mt-0',
  h6: 'mb-1 mt-2 break-words text-xs font-semibold uppercase tracking-wide text-fg-muted first:mt-0',
  strong: 'font-semibold text-fg',
  emphasis: 'italic',
  inlineCode:
    'break-words rounded bg-surface-raised px-1 py-0.5 font-mono text-xs text-fg',
  codeBlock:
    'my-2 min-w-0 max-w-full overflow-hidden rounded-md border border-border bg-surface-raised',
  codeLanguage:
    'block border-b border-border px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-wide text-fg-muted',
  pre: 'max-w-full overflow-x-auto p-3 text-xs leading-relaxed [&>code]:whitespace-pre [&>code]:break-normal [&>code]:bg-transparent [&>code]:p-0 [&>code]:font-mono [&>code]:text-xs [&>code]:text-fg-body',
  list: 'my-1 space-y-1 pl-5',
  listItem: 'min-w-0 break-words [&>p]:my-0 [&>ul]:mt-1 [&>ol]:mt-1',
  blockquote:
    'my-2 border-l-2 border-border pl-3 italic text-fg-muted [&>p]:my-0',
  link: 'break-words text-accent-strong underline underline-offset-2 hover:text-accent',
  hr: 'my-3 border-border',
  tableWrapper: 'my-2 min-w-0 max-w-full overflow-x-auto',
  table: 'w-full border-collapse text-left text-xs',
  th: 'border border-border bg-surface-raised px-2 py-1 font-semibold text-fg',
  td: 'border border-border px-2 py-1 align-top text-fg-body',
  image: 'max-w-full rounded',
} as const
