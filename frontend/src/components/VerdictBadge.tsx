import type { Verdict } from '../api/types'
import { VERDICT_STYLES } from '../lib/tokens'
import { Badge, type BadgeTone } from './ui'

const TONE: Record<Verdict, BadgeTone> = { scale: 'success', hold: 'neutral', stop: 'danger', unclear: 'warning' }

/** A verdict is always icon + word + colour, never colour alone. */
export function VerdictBadge({ verdict }: { verdict: Verdict }) {
  const { label, icon: Icon } = VERDICT_STYLES[verdict]
  return (
    <Badge tone={TONE[verdict]}>
      <Icon size={14} strokeWidth={2.5} aria-hidden="true" />
      {label}
    </Badge>
  )
}
