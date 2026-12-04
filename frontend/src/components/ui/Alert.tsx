import { CircleX, Info, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'

export type AlertTone = 'info' | 'warning' | 'danger'

const TONES = {
  info: { box: 'bg-primary-tint border-alert-info-line text-alert-info-text', icon: Info, iconClass: 'text-primary-hover' },
  warning: {
    box: 'bg-verdict-unclear-bg border-alert-warning-line text-alert-warning-text',
    icon: TriangleAlert,
    iconClass: 'text-verdict-unclear',
  },
  danger: {
    box: 'bg-verdict-stop-bg border-alert-danger-line text-alert-danger-text',
    icon: CircleX,
    iconClass: 'text-verdict-stop',
  },
} as const

export interface AlertProps {
  tone: AlertTone
  /** Bold lead-in, e.g. "Underpowered." */
  title?: string
  children?: ReactNode
}

/** Danger alerts interrupt screen readers (role="alert"); others are polite (role="status"). */
export function Alert({ tone, title, children }: AlertProps) {
  const t = TONES[tone]
  const Icon = t.icon
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={`flex gap-3 rounded-control border px-4 py-3 text-body ${t.box}`}>
      <Icon size={20} strokeWidth={2} aria-hidden="true" className={`shrink-0 ${t.iconClass}`} />
      <div>
        {title && <strong className="font-semibold">{title}</strong>} {children}
      </div>
    </div>
  )
}
