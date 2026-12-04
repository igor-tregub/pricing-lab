import { useId, type ReactNode } from 'react'

export interface CardProps {
  title?: ReactNode
  actions?: ReactNode
  className?: string
  children?: ReactNode
}

/** White surface, 10 px radius, the one shadow, 16 px inside. */
export function Card({ title, actions, className = '', children }: CardProps) {
  const titleId = useId()
  return (
    <section aria-labelledby={title ? titleId : undefined} className={`flex flex-col gap-4 rounded-card border border-line bg-surface p-4 shadow-sm ${className}`}>
      {(title || actions) && (
        <div className="flex items-center justify-between gap-3">
          {title && (
            <h2 id={titleId} className="text-h2 font-semibold text-ink">
              {title}
            </h2>
          )}
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  )
}
