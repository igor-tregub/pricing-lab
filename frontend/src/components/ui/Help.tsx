import { CircleHelp } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from './Button'

/** "How to read this": opens a section's help panel (decision 36). */
export function HelpButton({ open, onClick, controls }: { open: boolean; onClick: () => void; controls: string }) {
  return (
    <Button variant="ghost" size="sm" aria-expanded={open} aria-controls={controls} onClick={onClick}>
      <CircleHelp size={16} aria-hidden="true" />
      How to read this
    </Button>
  )
}

/** The help panel under a section's description: a tinted box, so it reads as an aside to the numbers. */
export function HelpPanel({ id, children }: { id: string; children: ReactNode }) {
  return (
    <div id={id} className="flex flex-col gap-3 rounded-control border border-alert-info-line bg-primary-tint p-4 text-body text-ink">
      {children}
    </div>
  )
}

/** One or two plain sentences under a section's title: what the section presents. */
export function Description({ children }: { children: ReactNode }) {
  return <p className="max-w-prose text-body text-ink-muted">{children}</p>
}
