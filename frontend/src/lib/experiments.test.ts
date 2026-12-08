import { describe, expect, it } from 'vitest'
import type { PriceCell, PriceOverride } from '../api/types'
import { resolvePrice, setBulk } from './experiments'

const cell = (fee: number, fx: number): PriceCell => ({ corridor_id: 'UK-PL', fee_eur: fee, fx_margin_bps: fx })
const bulk = (o: Omit<PriceOverride, 'corridor_id'>): PriceOverride[] => [{ corridor_id: null, ...o }]

describe('resolvePrice with a % change (same numbers as the backend tests)', () => {
  it.each([
    [3, 120, 124],
    [1, 50, 51], // 50.5 rounds half up
    [-10, 45, 41], // 40.5
    [0.5, 100, 101], // 100.5
  ])('FX %s%% on %s bps gives %s bps', (pct, fx, expected) => {
    expect(resolvePrice(cell(2, fx), bulk({ fx_delta_pct: pct })).fx_margin_bps).toBe(expected)
  })

  it.each([
    [10, 2.0, 2.2],
    [1, 2.5, 2.53], // 252.5 cents rounds half up
    [-50, 1.99, 1.0], // 99.5 cents
  ])('fee %s%% on €%s gives €%s', (pct, fee, expected) => {
    expect(resolvePrice(cell(fee, 50), bulk({ fee_delta_pct: pct })).fee_eur).toBe(expected)
  })

  it('lets a corridor\'s own price win over the bulk %', () => {
    const p = resolvePrice(cell(2, 120), [{ corridor_id: null, fee_delta_pct: 10, fx_delta_pct: 3 }, { corridor_id: 'UK-PL', fee_eur: 1.29 }])
    expect(p).toEqual({ corridor_id: 'UK-PL', fee_eur: 1.29, fx_margin_bps: 124 })
  })
})

describe('setBulk', () => {
  const corridorRow: PriceOverride = { corridor_id: 'UK-PL', fee_eur: 1.29 }

  it('merges a patch into the bulk override and keeps it first', () => {
    const one = setBulk([corridorRow], { fee_delta_eur: 0.5 })
    expect(one).toEqual([{ corridor_id: null, fee_delta_eur: 0.5 }, corridorRow])
    expect(setBulk(one, { fx_delta_pct: 3 })).toEqual([{ corridor_id: null, fee_delta_eur: 0.5, fx_delta_pct: 3 }, corridorRow])
  })

  it('drops null and zero fields, so switching unit clears the other form', () => {
    const start = setBulk([], { fx_delta_bps: 15, fee_delta_eur: 0.5 })
    expect(setBulk(start, { fx_delta_bps: null, fx_delta_pct: 3 })).toEqual([{ corridor_id: null, fee_delta_eur: 0.5, fx_delta_pct: 3 }])
    expect(setBulk(start, { fee_delta_eur: 0 })).toEqual([{ corridor_id: null, fx_delta_bps: 15 }])
  })

  it('removes the bulk override when nothing is left', () => {
    expect(setBulk(setBulk([corridorRow], { fx_delta_pct: 3 }), { fx_delta_pct: null })).toEqual([corridorRow])
  })
})
