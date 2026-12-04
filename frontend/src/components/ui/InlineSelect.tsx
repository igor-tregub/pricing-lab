import type { SelectHTMLAttributes } from 'react'

export interface InlineSelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
  /** Accessible name; inline selects have no visible label. */
  label: string
  options: { value: string; label: string }[]
}

/** Compact (32 px) select for rows of controls, e.g. a rule in the rule editor. */
export function InlineSelect({ label, options, className = '', ...props }: InlineSelectProps) {
  return (
    <select
      aria-label={label}
      className={`h-8 rounded-control border border-line-strong bg-surface px-2 text-body text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary ${className}`}
      {...props}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}
