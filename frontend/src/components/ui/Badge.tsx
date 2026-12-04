import type { ReactNode } from 'react'

export type BadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger'

const TONES: Record<BadgeTone, string> = {
  neutral: 'bg-muted text-ink-muted',
  info: 'bg-primary-tint text-primary-hover',
  success: 'bg-verdict-scale-bg text-verdict-scale',
  warning: 'bg-verdict-unclear-bg text-verdict-unclear',
  danger: 'bg-verdict-stop-bg text-verdict-stop',
}

export interface BadgeProps {
  tone?: BadgeTone
  /** The "Exploratory" tag: dashed outline, no fill. */
  dashed?: boolean
  children: ReactNode
}

export function Badge({ tone = 'neutral', dashed = false, children }: BadgeProps) {
  const look = dashed ? 'border border-dashed border-ink-subtle text-ink-muted' : TONES[tone]
  return (
    <span className={`inline-flex h-6 items-center gap-1 rounded-full px-2 text-small font-semibold whitespace-nowrap ${look}`}>
      {children}
    </span>
  )
}
