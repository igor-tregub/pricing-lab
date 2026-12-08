import { useId } from 'react'

export interface UnitToggleOption {
  value: string
  label: string
}

export interface UnitToggleProps {
  /** Accessible name of the group, e.g. "A bulk fee unit". */
  label: string
  options: UnitToggleOption[]
  value: string
  onChange: (value: string) => void
}

/**
 * A compact segmented switch for the unit of a number next to it (€ | %). Real radio inputs, so arrow keys move
 * between units; 32 px tall to sit beside a NumberCell.
 */
export function UnitToggle({ label, options, value, onChange }: UnitToggleProps) {
  const name = useId()
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex h-8 overflow-hidden rounded-control border border-line-strong bg-surface has-focus-visible:outline-2 has-focus-visible:outline-offset-1 has-focus-visible:outline-primary"
    >
      {options.map((o) => {
        const active = o.value === value
        return (
          <label
            key={o.value}
            className={`flex min-w-8 cursor-pointer items-center justify-center px-2 text-small font-semibold not-first:border-l not-first:border-line ${
              active ? 'bg-primary text-surface' : 'text-ink-muted hover:bg-canvas'
            }`}
          >
            <input type="radio" name={name} value={o.value} checked={active} onChange={() => onChange(o.value)} className="sr-only" />
            {o.label}
          </label>
        )
      })}
    </div>
  )
}
