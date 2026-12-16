import { forwardRef, type ButtonHTMLAttributes } from 'react'
import {
  buttonBaseClass,
  buttonSizes,
  buttonVariants,
  cx,
  type ButtonSize,
  type ButtonVariant,
} from './styles'

export interface BaseButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  /** Shows a busy state and prevents duplicate submissions. */
  loading?: boolean
}

/** Shared button primitive with token-based variants and focus rings. */
export const BaseButton = forwardRef<HTMLButtonElement, BaseButtonProps>(
  function BaseButton(
    {
      type = 'button',
      variant = 'secondary',
      size = 'md',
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
        aria-busy={loading ? true : rest['aria-busy']}
        data-loading={loading ? 'true' : undefined}
        className={cx(
          buttonBaseClass,
          buttonVariants[variant],
          buttonSizes[size],
          className,
        )}
        {...rest}
      >
        {loading ? (
          <span
            aria-hidden="true"
            data-testid="button-loading-spinner"
            className="mr-1 inline-block h-3 w-3 animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none"
          />
        ) : null}
        {children}
      </button>
    )
  },
)

export default BaseButton
