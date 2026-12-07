import { ChevronRight } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { Description, HelpButton, HelpPanel } from './Help'

export interface DisclosureProps {
  title: string
  /** One line shown next to the title whether open or closed, e.g. the result of the checks inside. */
  summary?: ReactNode
  /** Plain sentences under the title, shown also when folded. */
  description?: ReactNode
  /** With help, a "How to read this" button opens it under the description, also when folded. */
  help?: ReactNode
  defaultOpen?: boolean
  children?: ReactNode
}

/** A card whose body folds away: for records and details the reader opens on demand. */
export function Disclosure({ title, summary, description, help, defaultOpen = false, children }: DisclosureProps) {
  const [open, setOpen] = useState(defaultOpen)
  const [helpOpen, setHelpOpen] = useState(false)
  const bodyId = useId()
  const helpId = useId()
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
        {help && (
          <div className="ml-auto">
            <HelpButton open={helpOpen} onClick={() => setHelpOpen((o) => !o)} controls={helpId} />
          </div>
        )}
      </div>
      {description && <Description>{description}</Description>}
      {help && helpOpen && <HelpPanel id={helpId}>{help}</HelpPanel>}
      {open && (
        <div id={bodyId} className="flex flex-col gap-4">
          {children}
        </div>
      )}
    </section>
  )
}
