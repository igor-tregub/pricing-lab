import { ApiError } from '../api/client'

/** A number typed in a form field; blank is NaN. Accepts a decimal comma. */
export function num(text: string): number {
  const t = text.trim().replace(',', '.')
  return t === '' ? NaN : Number(t)
}

/** Field errors from FastAPI's 422 list, keyed by field name. */
export function fieldErrors(err: unknown): Record<string, string> {
  if (!(err instanceof ApiError) || err.status !== 422) return {}
  const detail = (err.body as { detail?: unknown })?.detail
  if (!Array.isArray(detail)) return {}
  const out: Record<string, string> = {}
  for (const d of detail as { loc?: (string | number)[]; msg?: string }[]) {
    const key = String(d.loc?.[1] ?? '')
    if (key && !out[key]) out[key] = d.msg ?? 'Not valid.'
  }
  return out
}
