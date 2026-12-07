import type { ReactNode } from 'react'

export interface PageHeaderProps {
  breadcrumb?: ReactNode
  title: ReactNode
  /** Usually a Badge, e.g. "Running · day 9 of 28". */
  status?: ReactNode
  actions?: ReactNode
  /** Keep the header and its actions in view while a long form scrolls (e.g. New experiment). */
  sticky?: boolean
}

export function PageHeader({ breadcrumb, title, status, actions, sticky = false }: PageHeaderProps) {
  // Sticky: full-bleed over main's padding, on the page background, with a rule so content scrolls under it cleanly.
  const pin = sticky ? 'sticky top-0 z-10 -mx-8 -mt-4 border-b border-line bg-canvas px-8 py-4' : ''
  return (
    <header className={`flex flex-col gap-2 ${pin}`}>
      {breadcrumb && (
        <nav aria-label="Breadcrumb" className="text-control text-ink-muted">
          {breadcrumb}
        </nav>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-h1 font-semibold text-ink">{title}</h1>
          {status}
        </div>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </div>
    </header>
  )
}
