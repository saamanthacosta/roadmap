import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import {
  buttonBaseClass,
  cx,
  iconButtonBaseClass,
  iconButtonShapes,
  iconButtonSizes,
  iconButtonVariants,
  type IconButtonShape,
  type IconButtonSize,
  type IconButtonVariant,
} from './styles'

export interface BaseIconButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  /** Required accessible name: icon-only controls have no visible text. */
  'aria-label': string
  variant?: IconButtonVariant
  size?: IconButtonSize
  shape?: IconButtonShape
  loading?: boolean
  children: ReactNode
}

/** Square (or circular) icon-only button with a required accessible label. */
export const BaseIconButton = forwardRef<HTMLButtonElement, BaseIconButtonProps>(
  function BaseIconButton(
    {
      type = 'button',
      variant = 'ghost',
      size = 'md',
      shape = 'rounded',
      loading = false,
      disabled,
      className,
      children,
      ...rest
    },
    ref,
  ) {
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || loading}
        aria-busy={loading ? true : undefined}
        data-loading={loading ? 'true' : undefined}
        className={cx(
          buttonBaseClass,
          iconButtonBaseClass,
          iconButtonVariants[variant],
          iconButtonSizes[size],
          iconButtonShapes[shape],
          className,
        )}
        {...rest}
      >
        {children}
      </button>
    )
  },
)

export default BaseIconButton
