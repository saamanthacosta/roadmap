import { forwardRef, useId, type ReactNode, type TextareaHTMLAttributes } from 'react'
import {
  cx,
  errorTextClass,
  fieldBaseClass,
  fieldInvalidClass,
  helperTextClass,
  labelClass,
  textareaVariants,
  type TextareaVariant,
} from './styles'

export interface BaseTextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: ReactNode
  error?: ReactNode
  helperText?: ReactNode
  variant?: TextareaVariant
  containerClassName?: string
  labelClassName?: string
  helperTestId?: string
  errorTestId?: string
}

/**
 * Auto-growing/composer textarea primitive.
 *
 * Always renders the bare `<textarea>` when no label/help/error wrapper is
 * needed, so the composer flex layout stays untouched, and forwards its ref so
 * `App` and `RoadmapNodeChat` can keep their growth measurements.
 */
export const BaseTextarea = forwardRef<HTMLTextAreaElement, BaseTextareaProps>(
  function BaseTextarea(
    {
      id,
      label,
      error,
      helperText,
      variant = 'default',
      containerClassName,
      labelClassName,
      helperTestId,
      errorTestId,
      className,
      'aria-invalid': ariaInvalid,
      'aria-describedby': ariaDescribedBy,
      ...rest
    },
    ref,
  ) {
    const generatedId = useId().replace(/[^a-zA-Z0-9_-]/g, '')
    const inputId = id ?? `textarea-${generatedId}`
    const helperId = helperText ? `textarea-help-${generatedId}` : undefined
    const errorId = error ? `textarea-error-${generatedId}` : undefined
    const describedBy = [ariaDescribedBy, helperId, errorId].filter(Boolean).join(' ') || undefined
    const invalid = ariaInvalid ?? (error ? true : undefined)

    const control = (
      <textarea
        ref={ref}
        id={inputId}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        className={cx(
          textareaVariants[variant],
          variant === 'default' && fieldBaseClass,
          variant === 'default' && invalid === true && fieldInvalidClass,
          className,
        )}
        {...rest}
      />
    )

    if (!label && !helperText && !error) return control

    return (
      <div className={containerClassName}>
        {label ? (
          <label htmlFor={inputId} className={labelClassName ?? labelClass}>
            {label}
          </label>
        ) : null}
        {control}
        {helperText ? (
          <span id={helperId} data-testid={helperTestId} className={helperTextClass}>
            {helperText}
          </span>
        ) : null}
        {error ? (
          <p id={errorId} role="alert" data-testid={errorTestId} className={errorTextClass}>
            {error}
          </p>
        ) : null}
      </div>
    )
  },
)

export default BaseTextarea
