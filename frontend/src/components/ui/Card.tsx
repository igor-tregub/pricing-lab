import { useId, useState, type ReactNode } from 'react'
import { Description, HelpButton, HelpPanel } from './Help'

export interface CardProps {
  title?: ReactNode
  actions?: ReactNode
  className?: string
  /** For in-page links to this card. */
  id?: string
  /** One or two plain sentences under the title: what the card presents. */
  description?: ReactNode
  /** With help, a "How to read this" button opens it in a panel under the description. */
  help?: ReactNode
  children?: ReactNode
}

/** White surface, 10 px radius, the one shadow, 16 px inside. */
export function Card({ title, actions, className = '', id, description, help, children }: CardProps) {
  const titleId = useId()
  const helpId = useId()
  const [helpOpen, setHelpOpen] = useState(false)
  return (
    <section id={id} aria-labelledby={title ? titleId : undefined} className={`flex flex-col gap-4 rounded-card border border-line bg-surface p-4 shadow-sm ${className}`}>
      {(title || actions || help) && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {title && (
            <h2 id={titleId} className="text-h2 font-semibold text-ink">
              {title}
            </h2>
          )}
          {(actions || help) && (
            <div className="ml-auto flex items-center gap-2">
              {actions}
              {help && <HelpButton open={helpOpen} onClick={() => setHelpOpen((o) => !o)} controls={helpId} />}
            </div>
          )}
        </div>
      )}
      {description && <Description>{description}</Description>}
      {help && helpOpen && <HelpPanel id={helpId}>{help}</HelpPanel>}
      {children}
    </section>
  )
}
