import type { InputHTMLAttributes } from 'react'

export interface NumberCellProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'type' | 'step' | 'min'> {
  /** Accessible name, e.g. "UK→PL fee". Tables have no visible label per input. */
  label: string
  suffix?: string
  changed?: boolean
  invalid?: boolean
}

/**
 * Compact (32 px) numeric input for editable table cells. A text input with a decimal keypad, so the value
 * shows exactly as typed (a browser number input would reformat it to the browser's locale, e.g. "0,99").
 */
export function NumberCell({ label, suffix, changed, invalid, className = '', ...props }: NumberCellProps) {
  const frame = invalid
    ? 'border-2 border-danger'
    : changed
      ? 'border border-primary bg-primary-tint'
      : 'border border-line-strong bg-surface'
  return (
    <div
      className={`inline-flex h-8 items-stretch overflow-hidden rounded-control focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-primary ${frame} ${className}`}
    >
      <input
        type="text"
        inputMode="decimal"
        aria-label={label}
        aria-invalid={invalid || undefined}
        className="w-20 min-w-0 bg-transparent px-2 text-right text-body font-medium text-ink outline-none"
        {...props}
      />
      {suffix && (
        <span className="flex items-center whitespace-nowrap border-l border-line bg-canvas px-2 text-small text-ink-muted">{suffix}</span>
      )}
    </div>
  )
}
