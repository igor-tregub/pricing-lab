/** Experiment helpers shared by the setup form and the price override table. Mirrors the backend. */
import type { PriceCell, PriceOverride } from '../api/types'

/** The price a variant charges on one corridor: base with its overrides applied in order (backend resolve_prices). */
export function resolvePrice(base: PriceCell, overrides: PriceOverride[]): PriceCell {
  let fee = base.fee_eur
  let fx = base.fx_margin_bps
  for (const o of overrides) {
    if (o.corridor_id !== null && o.corridor_id !== base.corridor_id) continue
    if (o.fee_eur != null) fee = o.fee_eur
    if (o.fee_delta_eur != null) fee = Math.round((fee + o.fee_delta_eur) * 100) / 100
    if (o.fx_margin_bps != null) fx = o.fx_margin_bps
    if (o.fx_delta_bps != null) fx = fx + o.fx_delta_bps
  }
  return { corridor_id: base.corridor_id, fee_eur: fee, fx_margin_bps: fx }
}

/** The bulk override (corridor_id null), if any. */
export function bulkOf(overrides: PriceOverride[]): PriceOverride | undefined {
  return overrides.find((o) => o.corridor_id === null)
}

/**
 * Overrides kept in a normal form: the bulk delta first, then one absolute override per corridor, so a
 * corridor's own value always wins over the bulk change.
 */
export function setBulk(overrides: PriceOverride[], fee_delta_eur: number | null, fx_delta_bps: number | null): PriceOverride[] {
  const rest = overrides.filter((o) => o.corridor_id !== null)
  if (!fee_delta_eur && !fx_delta_bps) return rest
  return [{ corridor_id: null, fee_delta_eur: fee_delta_eur || null, fx_delta_bps: fx_delta_bps || null }, ...rest]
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
