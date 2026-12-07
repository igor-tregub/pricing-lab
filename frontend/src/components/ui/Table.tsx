import type { ReactNode, TdHTMLAttributes, ThHTMLAttributes } from 'react'

/** Bordered, scrolls sideways when narrow. Holds a `thead` (`TableHead`) and a `tbody` of `Tr` rows. */
export function Table({ children, caption }: { children: ReactNode; caption?: string }) {
  return (
    <div className="overflow-x-auto rounded-control border border-line">
      <table className="w-full text-body">
        {caption && <caption className="sr-only">{caption}</caption>}
        {children}
      </table>
    </div>
  )
}

export function TableHead({ children }: { children: ReactNode }) {
  return (
    <thead className="bg-canvas">
      <tr>{children}</tr>
    </thead>
  )
}

export interface ThProps extends ThHTMLAttributes<HTMLTableCellElement> {
  /** Numbers align right. */
  numeric?: boolean
}

export function Th({ numeric = false, className = '', ...props }: ThProps) {
  return <th className={`label px-3 py-2 ${numeric ? 'text-right' : 'text-left'} ${className}`} {...props} />
}

export function Tr({ className = '', ...props }: { children: ReactNode; className?: string }) {
  return <tr className={`border-t border-line ${className}`} {...props} />
}

export interface TdProps extends TdHTMLAttributes<HTMLTableCellElement> {
  numeric?: boolean
  /** The row's name, in medium weight. */
  head?: boolean
  /** The headline number of the row, in semibold. */
  strong?: boolean
  /** Secondary values such as intervals. */
  muted?: boolean
  /** Tighter rows for cells holding inputs. */
  dense?: boolean
}

export function Td({ numeric = false, head = false, strong = false, muted = false, dense = false, className = '', ...props }: TdProps) {
  const weight = head ? 'font-medium' : strong ? 'font-semibold' : ''
  return <td className={`px-3 ${dense ? 'py-1.5' : 'py-2'} ${numeric ? 'text-right' : ''} ${weight} ${muted ? 'text-ink-muted' : ''} ${className}`} {...props} />
}
