import { useId, type TextareaHTMLAttributes } from 'react'

export interface TextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string
  hint?: string
  error?: string
}

/** Multi-line text with the same label, hint and error frame as Field. */
export function TextArea({ label, hint, error, id, className = '', rows = 3, ...props }: TextAreaProps) {
  const autoId = useId()
  const inputId = id ?? autoId
  const noteId = `${inputId}-note`
  const note = error ?? hint
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={inputId} className="text-control font-semibold text-ink-muted">
        {label}
      </label>
      <textarea
        id={inputId}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={note ? noteId : undefined}
        className={`rounded-control bg-surface px-3 py-2 text-body text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary ${
          error ? 'border-2 border-danger' : 'border border-line-strong'
        }`}
        {...props}
      />
      {note && (
        <span id={noteId} className={`text-small ${error ? 'text-verdict-stop' : 'text-ink-muted'}`}>
          {note}
        </span>
      )}
    </div>
  )
}
