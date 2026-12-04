import type { ReactNode } from 'react'
import { Card } from './Card'

/** One headline number in a card: label above, display-size value, optional note below. */
export function Stat({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <Card>
      <div className="label">{label}</div>
      <div className="text-display font-bold">{value}</div>
      {note && <div className="text-control text-ink-muted">{note}</div>}
    </Card>
  )
}
