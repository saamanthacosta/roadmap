import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react'
import {
  cx,
  errorTextClass,
  fieldBaseClass,
  fieldInvalidClass,
  helperTextClass,
  inputSizes,
  labelClass,
  type InputSize,
} from './styles'

export interface BaseInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label?: ReactNode
  /** Validation message; also sets `aria-invalid` and `aria-describedby`. */
  error?: ReactNode
  helperText?: ReactNode
  inputSize?: InputSize
  /** Escape hatch for radios/checkboxes that bring their own compact styling. */
  variant?: 'default' | 'plain'
  containerClassName?: string
  labelClassName?: string
  helperTestId?: string
  errorTestId?: string
}

/**
 * Text/password/etc. input with label association and validation wiring.
 * Forwards its ref so callers can manage focus and measurements.
 */
export const BaseInput = forwardRef<HTMLInputElement, BaseInputProps>(
  function BaseInput(
    {
      id,
      label,
      error,
      helperText,
      inputSize = 'md',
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
    const inputId = id ?? `input-${generatedId}`
    const helperId = helperText ? `input-help-${generatedId}` : undefined
    const errorId = error ? `input-error-${generatedId}` : undefined
    const describedBy = [ariaDescribedBy, helperId, errorId].filter(Boolean).join(' ') || undefined
    const invalid = ariaInvalid ?? (error ? true : undefined)

    const control = (
      <input
        ref={ref}
        id={inputId}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        className={cx(
          variant === 'default' && inputSizes[inputSize],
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

export default BaseInput
