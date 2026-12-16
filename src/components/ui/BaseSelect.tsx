import {
  forwardRef,
  useId,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react'
import {
  cx,
  errorTextClass,
  fieldBaseClass,
  fieldInvalidClass,
  helperTextClass,
  labelClass,
  selectBaseClass,
} from './styles'

export interface BaseSelectOption {
  value: string
  label: string
  disabled?: boolean
}

export interface BaseSelectProps
  extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: ReactNode
  error?: ReactNode
  helperText?: ReactNode
  /** Optional declarative options; `children` works too. */
  options?: BaseSelectOption[]
  containerClassName?: string
  labelClassName?: string
  helperTestId?: string
  errorTestId?: string
}

/**
 * Native select with the enlarged 44px trigger / padded options established by
 * ROADMAP-47, plus label and validation wiring.
 */
export const BaseSelect = forwardRef<HTMLSelectElement, BaseSelectProps>(
  function BaseSelect(
    {
      id,
      label,
      error,
      helperText,
      options,
      containerClassName,
      labelClassName,
      helperTestId,
      errorTestId,
      className,
      children,
      'aria-invalid': ariaInvalid,
      'aria-describedby': ariaDescribedBy,
      ...rest
    },
    ref,
  ) {
    const generatedId = useId().replace(/[^a-zA-Z0-9_-]/g, '')
    const inputId = id ?? `select-${generatedId}`
    const helperId = helperText ? `select-help-${generatedId}` : undefined
    const errorId = error ? `select-error-${generatedId}` : undefined
    const describedBy = [ariaDescribedBy, helperId, errorId].filter(Boolean).join(' ') || undefined
    const invalid = ariaInvalid ?? (error ? true : undefined)

    const control = (
      <div className="relative">
        <select
          ref={ref}
          id={inputId}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          className={cx(
            selectBaseClass,
            fieldBaseClass,
            invalid === true && fieldInvalidClass,
            className,
          )}
          {...rest}
        >
          {options
            ? options.map((option) => (
                <option key={option.value} value={option.value} disabled={option.disabled}>
                  {option.label}
                </option>
              ))
            : children}
        </select>
        <svg
          aria-hidden="true"
          data-testid="select-chevron"
          viewBox="0 0 20 20"
          fill="none"
          className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-muted"
        >
          <path
            d="M5 7.5 10 12.5 15 7.5"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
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

export default BaseSelect
