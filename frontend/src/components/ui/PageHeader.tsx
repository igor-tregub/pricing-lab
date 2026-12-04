import type { ReactNode } from 'react'

export interface PageHeaderProps {
  breadcrumb?: ReactNode
  title: ReactNode
  /** Usually a Badge, e.g. "Running · day 9 of 28". */
  status?: ReactNode
  actions?: ReactNode
}

export function PageHeader({ breadcrumb, title, status, actions }: PageHeaderProps) {
  return (
    <header className="flex flex-col gap-2">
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
