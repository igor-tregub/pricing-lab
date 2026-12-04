import { useId } from 'react'
import { Button } from './Button'

export interface CheckboxOption {
  value: string
  label: string
}

export interface CheckboxGroupProps {
  label: string
  groups: { title: string; options: CheckboxOption[] }[]
  value: string[]
  onChange: (value: string[]) => void
  /** Quick selections shown as small buttons after "All". */
  presets?: { label: string; values: string[] }[]
  /** Shown under the groups, e.g. why nothing can run. */
  hint?: string
}

/** A multi-select as grouped checkboxes, with "All" and optional preset buttons. Order follows the groups. */
export function CheckboxGroup({ label, groups, value, onChange, presets = [], hint }: CheckboxGroupProps) {
  const id = useId()
  const order = groups.flatMap((g) => g.options.map((o) => o.value))
  const set = (values: string[]) => onChange(order.filter((v) => values.includes(v)))
  const toggle = (v: string) => set(value.includes(v) ? value.filter((x) => x !== v) : [...value, v])

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="sr-only">{label}</legend>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-control font-semibold text-ink-muted" aria-hidden="true">
          {label}
        </span>
        <Button type="button" variant="ghost" size="sm" onClick={() => set(order)}>
          All
        </Button>
        {presets.map((p) => (
          <Button key={p.label} type="button" variant="ghost" size="sm" onClick={() => set(p.values)}>
            {p.label}
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-10 gap-y-3">
        {groups.map((g) => (
          <fieldset key={g.title} className="flex flex-col gap-2">
            <legend className="label mb-1">{g.title}</legend>
            {g.options.map((o) => {
              const inputId = `${id}-${o.value}`
              return (
                <label key={o.value} htmlFor={inputId} className="flex items-center gap-2 text-body text-ink">
                  <input
                    id={inputId}
                    type="checkbox"
                    className="h-4 w-4 accent-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
                    checked={value.includes(o.value)}
                    onChange={() => toggle(o.value)}
                  />
                  {o.label}
                </label>
              )
            })}
          </fieldset>
        ))}
      </div>
      {hint && <span className="text-small text-ink-muted">{hint}</span>}
    </fieldset>
  )
}
