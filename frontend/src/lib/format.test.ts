import { describe, expect, it } from 'vitest'
import {
  bps,
  decimal,
  numInterval,
  ppInterval,
  signedNumber,
  ciLevel,
  compactInterval,
  compactMoney,
  compactRange,
  count,
  effect,
  interval,
  money,
  pct,
  pp,
  pValue,
  pctInterval,
  signedBps,
  signedMoney,
  wholePct,
} from './format'

const MINUS = '−'

describe('format', () => {
  it('bps', () => {
    expect(bps(45)).toBe('45 bps')
  })

  it('signedBps uses + and the U+2212 minus', () => {
    expect(signedBps(15)).toBe('+15 bps')
    expect(signedBps(-25)).toBe(`${MINUS}25 bps`)
  })

  it('money', () => {
    expect(money(1.99)).toBe('€1.99')
  })

  it('signedMoney', () => {
    expect(signedMoney(0.21)).toBe('+€0.21')
    expect(signedMoney(-0.21)).toBe(`${MINUS}€0.21`)
  })

  it('effect shows absolute and relative change', () => {
    expect(effect(0.21, 0.061)).toBe('+€0.21 (+6.1%)')
  })

  it('interval', () => {
    expect(interval(0.05, 0.37)).toBe('[+€0.05, +€0.37]')
    expect(interval(-0.41, 0.37)).toBe(`[${MINUS}€0.41, +€0.37]`)
  })

  it('pct and pp', () => {
    expect(pct(0.314)).toBe('31.4%')
    expect(pp(-0.005)).toBe(`${MINUS}0.5 pp`)
  })

  it('count', () => {
    expect(count(50000)).toBe('50,000')
  })

  it('compactMoney', () => {
    expect(compactMoney(412000)).toBe('€412k')
    expect(compactMoney(2_910_000)).toBe('€2.91m')
  })

  it('compactInterval', () => {
    expect(compactInterval(-12_300, 450_000)).toBe('[−€12.3k, +€450k]')
    expect(compactInterval(-5, 20)).toBe('[−€5.00, +€20.00]')
  })
  it('compactRange formats both ends alike', () => {
    expect(compactRange(-18_200, 2284.41)).toBe('−€18.2k to €2.28k')
    expect(compactRange(40_000, 120_000)).toBe('€40k to €120k')
    expect(compactRange(-5, 20)).toBe('−€5.00 to €20.00')
    expect(compactRange(-12_300, 450)).toBe('−€12.3k to €450')
  })

  it('compactInterval formats both ends alike', () => {
    expect(compactInterval(-48_300, 2284.41)).toBe('[−€48.3k, +€2.28k]')
    expect(compactInterval(-12_300, 450)).toBe('[−€12.3k, +€450]')
  })

  it('compactMoney falls back to money below €10,000', () => {
    expect(compactMoney(9999.5)).toBe('€9,999.50')
  })

  it('a value that rounds to zero carries no sign', () => {
    expect(signedMoney(-0.001)).toBe('€0.00')
  })
})

describe('corridor', () => {
  it('shows a corridor id with an arrow', async () => {
    const { corridor } = await import('./format')
    expect(corridor('UK-PL')).toBe('UK→PL')
  })
})

describe('day', () => {
  it('formats an ISO date', async () => {
    const { day } = await import('./format')
    expect(day('2026-11-30')).toBe('30 Nov 2026')
  })
})

describe('experiment formats', () => {
  it('signedNumber', () => {
    expect(signedNumber(0.523)).toBe('+0.52')
    expect(signedNumber(-1.5, 1)).toBe('−1.5')
    expect(signedNumber(0.001)).toBe('0.00')
  })
  it('pctInterval', () => {
    expect(pctInterval(-0.147, 0.4527)).toBe('[−14.7%, +45.3%]')
  })
  it('pValue', () => {
    expect(pValue(1)).toBe('p = 1.00')
    expect(pValue(0.0423)).toBe('p = 0.042')
    expect(pValue(0.00006)).toBe('p < 0.001')
  })
  it('ciLevel', () => {
    expect(ciLevel(0.95)).toBe('95% CI')
    expect(ciLevel(0.975)).toBe('97.5% CI')
    expect(ciLevel(1 - 0.05 / 3)).toBe('98.3% CI')
    expect(ciLevel(undefined)).toBe('95% CI')
  })
  it('wholePct', () => {
    expect(wholePct(0.923)).toBe('92%')
    expect(wholePct(0.005)).toBe('1%')
  })
  it('decimal', () => {
    expect(decimal(1.234)).toBe('1.23')
    expect(decimal(-0.5, 1)).toBe('−0.5')
  })
  it('ppInterval and numInterval', () => {
    expect(ppInterval(-0.005, 0.012)).toBe('[−0.5 pp, +1.2 pp]')
    expect(numInterval(-0.25, 0.1)).toBe('[−0.25, +0.10]')
  })
})
