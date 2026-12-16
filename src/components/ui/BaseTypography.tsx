import { forwardRef, type ElementType, type HTMLAttributes } from 'react'
import { cx, typographyVariants, type TypographyVariant } from './styles'

export type TypographyElement =
  | 'h1'
  | 'h2'
  | 'h3'
  | 'h4'
  | 'p'
  | 'span'
  | 'label'
  | 'div'

export interface BaseTypographyProps extends HTMLAttributes<HTMLElement> {
  /** Semantic element to render. Defaults to `p` so headings stay explicit. */
  as?: TypographyElement
  /** Visual preset from the shared token-based map. */
  variant?: TypographyVariant
}

/**
 * Token-based text primitive.
 *
 * The element (`as`) and the visual style (`variant`) stay separate so callers
 * can keep a truthful heading hierarchy without giving up the design scale.
 */
export const BaseTypography = forwardRef<HTMLElement, BaseTypographyProps>(
  function BaseTypography({ as = 'p', variant = 'body', className, ...rest }, ref) {
    const Component = as as ElementType
    return (
      <Component
        ref={ref}
        className={cx(typographyVariants[variant], className)}
        {...rest}
      />
    )
  },
)

export default BaseTypography
