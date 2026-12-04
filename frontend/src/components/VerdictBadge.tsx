import type { Verdict } from '../api/types'
import { VERDICT_STYLES } from '../lib/tokens'
import { Badge, type BadgeTone } from './ui'

const TONE: Record<Verdict, BadgeTone> = { scale: 'success', hold: 'neutral', stop: 'danger', unclear: 'warning' }

/**
 * A verdict is always icon + word + colour, never colour alone. `untrusted` adds a second badge when a trust
 * check failed (decision 23): the verdict is kept, but flagged.
 */
export function VerdictBadge({ verdict, untrusted = false }: { verdict: Verdict; untrusted?: boolean }) {
  const { label, icon: Icon } = VERDICT_STYLES[verdict]
  const badge = (
    <Badge tone={TONE[verdict]}>
      <Icon size={14} strokeWidth={2.5} aria-hidden="true" />
      {label}
    </Badge>
  )
  if (!untrusted) return badge
  return (
    <span className="inline-flex items-center gap-2">
      {badge}
      <Badge tone="danger">Untrusted</Badge>
    </span>
  )
}
