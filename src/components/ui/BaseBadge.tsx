import type { HTMLAttributes } from 'react'
import { badgeTones, cx, type BadgeTone } from './styles'

export interface BaseBadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone
}

/** Compact rounded status/difficulty badge. */
export function BaseBadge({
  tone = 'neutral',
  className,
  ...rest
}: BaseBadgeProps) {
  return (
    <span
      className={cx(
        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium',
        badgeTones[tone],
        className,
      )}
      {...rest}
    />
  )
}

export default BaseBadge
