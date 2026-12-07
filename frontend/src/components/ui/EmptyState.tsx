import type { ReactNode } from 'react'

export interface EmptyStateProps {
  title: string
  children?: ReactNode
  /** Usually a link or button to create the first item. */
  action?: ReactNode
}

/** What to show when a list has nothing in it yet: what's missing, why it matters, and how to add one. */
export function EmptyState({ title, children, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-control border border-dashed border-line-strong px-6 py-8 text-center">
      <p className="text-body font-semibold text-ink">{title}</p>
      {children && <p className="max-w-prose text-control text-ink-muted">{children}</p>}
      {action && <div className="pt-1">{action}</div>}
    </div>
  )
}
