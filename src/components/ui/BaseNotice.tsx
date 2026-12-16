import type { HTMLAttributes } from 'react'
import {
  cx,
  noticeSizes,
  noticeVariants,
  type NoticeSize,
  type NoticeVariant,
} from './styles'

/** Warning/error glyph shared by notices and settings validation feedback. */
export function NoticeIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="currentColor"
      className={className}
    >
      <path
        fillRule="evenodd"
        d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495ZM10 6a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 10 6Zm0 9a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"
        clipRule="evenodd"
      />
    </svg>
  )
}

export interface BaseNoticeProps extends HTMLAttributes<HTMLElement> {
  variant?: NoticeVariant
  size?: NoticeSize
  /** Set false for borderless inline warnings (sidebar/study rails). */
  bordered?: boolean
  /** Semantic element; defaults to `div` so rich content stays valid HTML. */
  as?: 'div' | 'p' | 'section'
}

/** Token-based status/notice surface used across chat, settings and study UI. */
export function BaseNotice({
  variant = 'info',
  size = 'md',
  bordered = true,
  as = 'div',
  role = variant === 'error' ? 'alert' : 'status',
  className,
  ...rest
}: BaseNoticeProps) {
  const Component = as
  return (
    <Component
      role={role}
      className={cx(
        'min-w-0 break-words rounded-md',
        bordered && 'border',
        noticeVariants[variant],
        noticeSizes[size],
        className,
      )}
      {...rest}
    />
  )
}

export default BaseNotice
