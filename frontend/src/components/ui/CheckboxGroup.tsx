import { Checkbox } from './Checkbox'

export interface CheckboxOption {
  value: string
  label: string
}

export interface CheckboxGroupProps {
  label: string
  groups: { title: string; options: CheckboxOption[] }[]
  value: string[]
  onChange: (value: string[]) => void
  /** Shown under the groups, e.g. why nothing can run. */
  hint?: string
}

/** A multi-select as grouped checkboxes, with no shortcut buttons: each option is a deliberate choice. Order follows the groups. */
export function CheckboxGroup({ label, groups, value, onChange, hint }: CheckboxGroupProps) {
  const order = groups.flatMap((g) => g.options.map((o) => o.value))
  const toggle = (v: string) => {
    const next = value.includes(v) ? value.filter((x) => x !== v) : [...value, v]
    onChange(order.filter((x) => next.includes(x)))
  }

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="sr-only">{label}</legend>
      <span className="text-control font-semibold text-ink-muted" aria-hidden="true">
        {label}
      </span>
      <div className="flex flex-wrap gap-x-10 gap-y-3">
        {groups.map((g) => (
          <fieldset key={g.title} className="flex flex-col gap-2">
            <legend className="label mb-1">{g.title}</legend>
            {g.options.map((o) => (
              <Checkbox key={o.value} label={o.label} checked={value.includes(o.value)} onChange={() => toggle(o.value)} />
            ))}
          </fieldset>
        ))}
      </div>
      {hint && <span className="text-small text-ink-muted">{hint}</span>}
    </fieldset>
  )
}
