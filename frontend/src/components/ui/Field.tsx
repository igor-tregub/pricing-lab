import { useId, type InputHTMLAttributes, type ReactNode } from 'react'

export interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label: string
  /** Shown under the input, e.g. "+15 bps vs default 45". */
  hint?: ReactNode
  /** Marks the input invalid and shows the message in red. */
  error?: string
  /** Unit shown in a box after the value (never typed into the value). */
  suffix?: string
}

/** Label above, value, optional unit suffix, then a hint or an error. */
export function Field({ label, hint, error, suffix, id, className = '', ...inputProps }: FieldProps) {
  const autoId = useId()
  const inputId = id ?? autoId
  const noteId = `${inputId}-note`
  const note = error ?? hint
  const numeric = inputProps.type === 'number' || suffix !== undefined

  const input = (
    <input
      id={inputId}
      aria-invalid={error ? true : undefined}
      aria-describedby={note ? noteId : undefined}
      className={`h-full min-w-0 flex-1 bg-transparent px-3 text-body text-ink outline-none ${numeric ? 'text-right font-medium' : ''}`}
      {...inputProps}
    />
  )

  const frame = `flex h-10 items-stretch overflow-hidden rounded-control bg-surface has-disabled:bg-muted has-disabled:text-ink-subtle focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-primary ${
    error ? 'border-2 border-danger' : 'border border-line-strong'
  }`

  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={inputId} className="text-control font-semibold text-ink-muted">
        {label}
      </label>
      <div className={frame}>
        {input}
        {suffix && (
          <span className="flex items-center border-l border-line bg-canvas px-3 text-control text-ink-muted">
            {suffix}
          </span>
        )}
      </div>
      {note && (
        <span id={noteId} className={`text-small ${error ? 'text-verdict-stop' : 'text-ink-muted'}`}>
          {note}
        </span>
      )}
    </div>
  )
}
