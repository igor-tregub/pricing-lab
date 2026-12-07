import { useId, type ReactNode } from 'react'

export interface CheckboxProps {
  /** Always the accessible name; shown unless `hideLabel`. */
  label: ReactNode
  checked: boolean
  onChange: (checked: boolean) => void
  /** Hide the label visually (e.g. a "Compare" column); the box keeps a 24 px target. */
  hideLabel?: boolean
  disabled?: boolean
  id?: string
  className?: string
}

/** A 16 px box in the primary colour; the whole label is the click target, at least 24 px tall. */
export function Checkbox({ label, checked, onChange, hideLabel = false, disabled, id, className = '' }: CheckboxProps) {
  const autoId = useId()
  const inputId = id ?? autoId
  return (
    <label
      htmlFor={inputId}
      className={`inline-flex min-h-6 cursor-pointer items-center gap-2 text-body text-ink has-disabled:cursor-not-allowed has-disabled:text-ink-subtle ${hideLabel ? 'min-w-6 justify-center' : ''} ${className}`}
    >
      <input
        id={inputId}
        type="checkbox"
        className="h-4 w-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className={hideLabel ? 'sr-only' : ''}>{label}</span>
    </label>
  )
}
