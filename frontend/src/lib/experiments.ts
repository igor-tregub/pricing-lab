/** Experiment helpers shared by the setup form and the price override table. Mirrors the backend. */
import type { PriceCell, PriceOverride } from '../api/types'

/** Fee changed by pct percent, half up to the cent: the same formula as the backend's apply_pct_fee. */
export function applyPctFee(fee: number, pct: number): number {
  return Math.round(fee * (100 + pct)) / 100
}

/** FX margin changed by pct percent, half up to a whole bps: the same formula as the backend's apply_pct_fx. */
export function applyPctFx(fx: number, pct: number): number {
  return Math.round((fx * (100 + pct)) / 100)
}

/** The price a variant charges on one corridor: base with its overrides applied in order (backend resolve_prices). */
export function resolvePrice(base: PriceCell, overrides: PriceOverride[]): PriceCell {
  let fee = base.fee_eur
  let fx = base.fx_margin_bps
  for (const o of overrides) {
    if (o.corridor_id !== null && o.corridor_id !== base.corridor_id) continue
    if (o.fee_eur != null) fee = o.fee_eur
    if (o.fee_delta_eur != null) fee = Math.round((fee + o.fee_delta_eur) * 100) / 100
    if (o.fee_delta_pct != null) fee = applyPctFee(fee, o.fee_delta_pct)
    if (o.fx_margin_bps != null) fx = o.fx_margin_bps
    if (o.fx_delta_bps != null) fx = fx + o.fx_delta_bps
    if (o.fx_delta_pct != null) fx = applyPctFx(fx, o.fx_delta_pct)
  }
  return { corridor_id: base.corridor_id, fee_eur: fee, fx_margin_bps: fx }
}

/** The bulk override (corridor_id null), if any. */
export function bulkOf(overrides: PriceOverride[]): PriceOverride | undefined {
  return overrides.find((o) => o.corridor_id === null)
}

/** The bulk fields: per field one form, an amount (€ or bps) or a percentage. */
export type BulkPatch = Partial<Pick<PriceOverride, 'fee_delta_eur' | 'fee_delta_pct' | 'fx_delta_bps' | 'fx_delta_pct'>>

const BULK_FIELDS = ['fee_delta_eur', 'fee_delta_pct', 'fx_delta_bps', 'fx_delta_pct'] as const

/**
 * Overrides kept in a normal form: the bulk change first, then one absolute override per corridor, so a
 * corridor's own value always wins over the bulk change. The patch is merged into the bulk override; null and
 * 0 fields are dropped, and an empty bulk override is removed.
 */
export function setBulk(overrides: PriceOverride[], patch: BulkPatch): PriceOverride[] {
  const merged: PriceOverride = { ...bulkOf(overrides), ...patch, corridor_id: null }
  const next: PriceOverride = { corridor_id: null }
  for (const f of BULK_FIELDS) if (merged[f]) next[f] = merged[f]
  const rest = overrides.filter((o) => o.corridor_id !== null)
  return Object.keys(next).length > 1 ? [next, ...rest] : rest
}

export function setCorridor(
  overrides: PriceOverride[],
  corridorId: string,
  field: 'fee_eur' | 'fx_margin_bps',
  value: number | null,
): PriceOverride[] {
  const current = overrides.find((o) => o.corridor_id === corridorId) ?? { corridor_id: corridorId }
  const next: PriceOverride = { ...current, [field]: value }
  const others = overrides.filter((o) => o.corridor_id !== corridorId)
  const empty = next.fee_eur == null && next.fx_margin_bps == null
  return empty ? others : [...others, next]
}
