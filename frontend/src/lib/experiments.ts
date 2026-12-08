/** Experiment helpers shared by the setup form and the price change list. Mirrors the backend's pricing. */
import type { PriceCell, PriceChange } from '../api/types'

/** Fee changed by pct percent, half up to the cent: the same formula as the backend's apply_pct_fee. */
export function applyPctFee(fee: number, pct: number): number {
  return Math.round(fee * (100 + pct)) / 100
}

/** FX margin changed by pct percent, half up to a whole bps: the same formula as the backend's apply_pct_fx. */
export function applyPctFx(fx: number, pct: number): number {
  return Math.round((fx * (100 + pct)) / 100)
}

function covers(change: PriceChange, corridorId: string): boolean {
  return change.corridor_ids.length === 0 || change.corridor_ids.includes(corridorId)
}

/** One rule applied to one corridor's price (backend apply_change). */
function apply(fee: number, fx: number, c: PriceChange): [number, number] {
  if (c.field === 'fee') {
    if (c.method === 'set') return [c.value, fx]
    if (c.method === 'add') return [Math.round((fee + c.value) * 100) / 100, fx]
    return [applyPctFee(fee, c.value), fx]
  }
  if (c.method === 'set') return [fee, c.value]
  if (c.method === 'add') return [fee, fx + c.value]
  return [fee, applyPctFx(fx, c.value)]
}

/**
 * The price a variant charges on one corridor: base with its rules applied in list order (backend resolve_prices).
 * A null rule is one still being filled in; it is skipped but keeps its place, so rule numbers don't shift.
 */
export function resolvePrice(base: PriceCell, rules: (PriceChange | null)[]): PriceCell {
  let fee = base.fee_eur
  let fx = base.fx_margin_bps
  for (const c of rules) if (c && covers(c, base.corridor_id)) [fee, fx] = apply(fee, fx, c)
  return { corridor_id: base.corridor_id, fee_eur: fee, fx_margin_bps: fx }
}

/** 1-based numbers of the rules that shaped one price: those since the last new price on that field, it included. */
export function changesBehind(base: PriceCell, rules: (PriceChange | null)[], field: PriceChange['field']): number[] {
  let out: number[] = []
  rules.forEach((c, i) => {
    if (!c || c.field !== field || !covers(c, base.corridor_id)) return
    out = c.method === 'set' ? [i + 1] : [...out, i + 1]
  })
  return out
}

/**
 * A rule as the form holds it: `scope` keeps "chosen corridors" apart from "all" while no corridor is picked yet,
 * and `value` is null until typed.
 */
export interface DraftChange {
  scope: 'all' | 'some'
  corridor_ids: string[]
  field: PriceChange['field']
  method: PriceChange['method']
  value: number | null
}

export function draftsOf(changes: PriceChange[]): DraftChange[] {
  return changes.map((c) => ({ ...c, scope: c.corridor_ids.length ? 'some' : 'all' }))
}

/** The saved rule, or null while it still needs a value or a corridor. */
export function ruleOf(d: DraftChange): PriceChange | null {
  if (d.value === null) return null
  if (d.scope === 'some' && d.corridor_ids.length === 0) return null
  return { corridor_ids: d.scope === 'all' ? [] : d.corridor_ids, field: d.field, method: d.method, value: d.value }
}
