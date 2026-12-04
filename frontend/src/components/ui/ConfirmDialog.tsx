import { useEffect, useId, type ReactNode } from 'react'
import { Button } from './Button'

export interface ConfirmDialogProps {
  open: boolean
  title: string
  children?: ReactNode
  /** Says exactly what happens, e.g. "Delete experiments and regenerate". */
  confirmLabel: string
  onConfirm: () => void
  onCancel: () => void
  /** Danger actions use the danger button. */
  danger?: boolean
  busy?: boolean
}

/** A modal question before an action that can't be undone. Escape or Cancel closes it; Cancel has focus first. */
export function ConfirmDialog({ open, title, children, confirmLabel, onConfirm, onCancel, danger = false, busy = false }: ConfirmDialogProps) {
  const titleId = useId()
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onCancel()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, busy, onCancel])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="flex w-full max-w-md flex-col gap-4 rounded-card bg-surface p-6 shadow-sm">
        <h2 id={titleId} className="text-h2 font-semibold text-ink">
          {title}
        </h2>
        <div className="text-body text-ink-muted">{children}</div>
        <div className="flex justify-end gap-2">
          <Button onClick={onCancel} disabled={busy} autoFocus>
            Cancel
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} disabled={busy}>
            {busy ? 'Working…' : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}
