import { useRef, type KeyboardEvent } from 'react'

export interface Tab {
  value: string
  label: string
}

export interface TabsProps {
  tabs: Tab[]
  value: string
  onChange: (value: string) => void
  label?: string
}

/** WAI-ARIA tabs: only the active tab is in the Tab order; arrow keys, Home and End move between tabs. */
export function Tabs({ tabs, value, onChange, label }: TabsProps) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])

  function onKeyDown(e: KeyboardEvent, index: number) {
    const last = tabs.length - 1
    const next =
      e.key === 'ArrowRight' ? (index === last ? 0 : index + 1)
      : e.key === 'ArrowLeft' ? (index === 0 ? last : index - 1)
      : e.key === 'Home' ? 0
      : e.key === 'End' ? last
      : null
    if (next === null) return
    e.preventDefault()
    onChange(tabs[next].value)
    refs.current[next]?.focus()
  }

  return (
    <div role="tablist" aria-label={label} className="flex gap-6 border-b border-line">
      {tabs.map((tab, i) => {
        const active = tab.value === value
        return (
          <button
            key={tab.value}
            ref={(el) => {
              refs.current[i] = el
            }}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(tab.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={`-mb-px h-10 border-b-2 text-body focus-visible:outline-2 focus-visible:outline-primary ${
              active ? 'border-primary font-semibold text-ink' : 'border-transparent font-medium text-ink-muted hover:text-ink'
            }`}
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}
