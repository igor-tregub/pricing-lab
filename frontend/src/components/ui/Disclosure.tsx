import { ChevronRight } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'

export interface DisclosureProps {
  title: string
  /** One line shown next to the title whether open or closed, e.g. the result of the checks inside. */
  summary?: ReactNode
  defaultOpen?: boolean
  children?: ReactNode
}

/** A card whose body folds away: for records and details the reader opens on demand. */
export function Disclosure({ title, summary, defaultOpen = false, children }: DisclosureProps) {
  const [open, setOpen] = useState(defaultOpen)
  const bodyId = useId()
  return (
    <section className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <h2 className="text-h2 font-semibold text-ink">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={bodyId}
            onClick={() => setOpen((o) => !o)}
            className="-ml-1 inline-flex items-center gap-1.5 rounded-control px-1 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
          >
            <ChevronRight size={18} aria-hidden="true" className={`transition-transform ${open ? 'rotate-90' : ''}`} />
            {title}
          </button>
        </h2>
        {summary && <div className="text-body text-ink-muted">{summary}</div>}
      </div>
      {open && (
        <div id={bodyId} className="flex flex-col gap-4">
          {children}
        </div>
      )}
    </section>
  )
}
