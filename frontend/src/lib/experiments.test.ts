import { describe, expect, it } from 'vitest'
import type { PriceCell, PriceChange } from '../api/types'
import { changesBehind, draftsOf, resolvePrice, ruleOf } from './experiments'

const cell = (fee: number, fx: number, corridor_id = 'UK-PL'): PriceCell => ({ corridor_id, fee_eur: fee, fx_margin_bps: fx })
const ch = (field: PriceChange['field'], method: PriceChange['method'], value: number, ...corridor_ids: string[]): PriceChange => ({
  corridor_ids,
  field,
  method,
  value,
})

describe('resolvePrice (same numbers as the backend tests)', () => {
  it.each([
    [ch('fee', 'set', 1.29), 1.29, 45],
    [ch('fee', 'add', 0.2), 1.19, 45],
    [ch('fee', 'pct', 10), 1.09, 45],
    [ch('fx', 'set', 60), 0.99, 60],
    [ch('fx', 'add', -5), 0.99, 40],
    [ch('fx', 'pct', 3), 0.99, 46],
  ])('%o on €0.99 / 45 bps', (change, fee, fx) => {
    expect(resolvePrice(cell(0.99, 45), [change])).toEqual({ corridor_id: 'UK-PL', fee_eur: fee, fx_margin_bps: fx })
  })

  it.each([
    [3, 120, 124],
    [1, 50, 51], // 50.5 rounds half up
    [-10, 45, 41],
    [0.5, 100, 101],
  ])('FX %s%% on %s bps gives %s bps', (pct, fx, expected) => {
    expect(resolvePrice(cell(2, fx), [ch('fx', 'pct', pct)]).fx_margin_bps).toBe(expected)
  })

  it.each([
    [10, 2.0, 2.2],
    [1, 2.5, 2.53], // 252.5 cents rounds half up
    [-50, 1.99, 1.0],
  ])('fee %s%% on €%s gives €%s', (pct, fee, expected) => {
    expect(resolvePrice(cell(fee, 50), [ch('fee', 'pct', pct)]).fee_eur).toBe(expected)
  })

  it('applies rules in list order', () => {
    const pctAll = ch('fx', 'pct', 3)
    const addPl = ch('fx', 'add', 5, 'UK-PL')
    expect(resolvePrice(cell(0.99, 45), [pctAll, addPl]).fx_margin_bps).toBe(51)
    expect(resolvePrice(cell(0.99, 45), [addPl, pctAll]).fx_margin_bps).toBe(52)
  })

  it('skips rules for other corridors and incomplete rules', () => {
    expect(resolvePrice(cell(0.99, 45, 'UK-RO'), [ch('fee', 'set', 1.29, 'UK-PL'), null])).toEqual(cell(0.99, 45, 'UK-RO'))
  })
})

describe('changesBehind', () => {
  const rules = [ch('fee', 'add', 0.5), ch('fx', 'pct', 3), ch('fee', 'set', 1.29, 'UK-PL'), ch('fee', 'pct', 10), null]

  it('names the rules applied since the last new price, that one included', () => {
    expect(changesBehind(cell(0.99, 45), rules, 'fee')).toEqual([3, 4])
    expect(changesBehind(cell(0.99, 45, 'UK-RO'), rules, 'fee')).toEqual([1, 4])
    expect(changesBehind(cell(0.99, 45), rules, 'fx')).toEqual([2])
  })
})

describe('drafts', () => {
  it('round-trips complete rules and turns incomplete ones into null', () => {
    const changes = [ch('fx', 'pct', 3), ch('fee', 'set', 1.29, 'UK-PL', 'UK-RO')]
    expect(draftsOf(changes).map(ruleOf)).toEqual(changes)
    expect(ruleOf({ scope: 'all', corridor_ids: [], field: 'fee', method: 'add', value: null })).toBeNull()
    expect(ruleOf({ scope: 'some', corridor_ids: [], field: 'fee', method: 'add', value: 1 })).toBeNull()
  })
})
