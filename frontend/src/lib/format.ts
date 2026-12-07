/**
 * Number formatters: one function per number kind. Pages never format numbers by hand.
 * Negative values use the true minus sign (U+2212), not a hyphen.
 */

const MINUS = '−'

const intFmt = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 })
const moneyFmt = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const oneDp = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

/** Round first, so a value that displays as zero never carries a sign. */
function signOf(rounded: number, signed: boolean): string {
  if (rounded < 0) return MINUS
  if (signed && rounded > 0) return '+'
  return ''
}

function round(x: number, dp: number): number {
  const f = 10 ** dp
  return Math.round(x * f) / f
}

/** 45 → "45 bps" */
export function bps(x: number): string {
  const r = round(x, 0)
  return `${signOf(r, false)}${intFmt.format(Math.abs(r))} bps`
}

/** 15 → "+15 bps", −25 → "−25 bps" */
export function signedBps(x: number): string {
  const r = round(x, 0)
  return `${signOf(r, true)}${intFmt.format(Math.abs(r))} bps`
}

function euros(x: number, signed: boolean): string {
  const r = round(x, 2)
  return `${signOf(r, signed)}€${moneyFmt.format(Math.abs(r))}`
}

/** 1.99 → "€1.99" */
export function money(x: number): string {
  return euros(x, false)
}

/** 0.21 → "+€0.21" */
export function signedMoney(x: number): string {
  return euros(x, true)
}

function percent(x: number, signed: boolean): string {
  const r = round(x * 100, 1)
  return `${signOf(r, signed)}${oneDp.format(Math.abs(r))}%`
}

/** 0.314 → "31.4%" */
export function pct(x: number): string {
  return percent(x, false)
}

/** Absolute and relative change: (0.21, 0.061) → "+€0.21 (+6.1%)" */
export function effect(abs: number, rel: number): string {
  return `${signedMoney(abs)} (${percent(rel, true)})`
}

/** Confidence interval in euros: (−0.41, 0.37) → "[−€0.41, +€0.37]" */
export function interval(lo: number, hi: number): string {
  return `[${signedMoney(lo)}, ${signedMoney(hi)}]`
}

/** Percentage-point change of a rate: −0.005 → "−0.5 pp" */
export function pp(x: number): string {
  const r = round(x * 100, 1)
  return `${signOf(r, true)}${oneDp.format(Math.abs(r))} pp`
}

/** 50000 → "50,000" */
export function count(x: number): string {
  const r = round(x, 0)
  return `${signOf(r, false)}${intFmt.format(Math.abs(r))}`
}

/** Abbreviated euros. With `force`, values under €10,000 are abbreviated too (€2.28k, €450), so a range reads alike. */
function compact(x: number, signed: boolean, force = false): string {
  const a = Math.abs(x)
  if (a < 10_000 && !force) return euros(x, signed)
  const sign = (shown: number) => (shown === 0 ? '' : x < 0 ? MINUS : signed ? '+' : '')
  if (a < 1_000) {
    const r = round(a, 0)
    return `${sign(r)}€${intFmt.format(r)}`
  }
  const [value, unit] = a >= 1_000_000 ? [a / 1_000_000, 'm'] : [a / 1_000, 'k']
  const shown = Number(value.toPrecision(3))
  return `${sign(shown)}€${shown}${unit}`
}

/** One scale for both ends of a range: abbreviated if either end is €10,000 or more. */
function bothEnds(lo: number, hi: number, signed: boolean): [string, string] {
  const force = Math.max(Math.abs(lo), Math.abs(hi)) >= 10_000
  return [compact(lo, signed, force), compact(hi, signed, force)]
}

/** 412000 → "€412k", 2910000 → "€2.91m"; below €10,000 it is plain money. */
export function compactMoney(x: number): string {
  return compact(x, false)
}

/** Confidence interval in compact euros, both ends alike: (−12300, 450) → "[−€12.3k, +€450]" */
export function compactInterval(lo: number, hi: number): string {
  const [a, b] = bothEnds(lo, hi, true)
  return `[${a}, ${b}]`
}

/** A range of totals, both ends alike: (−18200, 2284.41) → "−€18.2k to €2.28k" */
export function compactRange(lo: number, hi: number): string {
  const [a, b] = bothEnds(lo, hi, false)
  return `${a} to ${b}`
}

/** Corridor id for display: "UK-PL" → "UK→PL" */
export function corridor(id: string): string {
  return id.replace('-', '→')
}

/** A date for display: "2026-11-30" → "30 Nov 2026" */
export function day(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

/** A plain signed number, e.g. transfers per customer: 0.523 → "+0.52", −1.5 (1 dp) → "−1.5" */
export function signedNumber(x: number, dp = 2): string {
  const r = round(x, dp)
  const f = new Intl.NumberFormat('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp })
  return `${signOf(r, true)}${f.format(Math.abs(r))}`
}

/** Confidence interval of a rate change in points: (−0.005, 0.012) → "[−0.5 pp, +1.2 pp]" */
export function ppInterval(lo: number, hi: number): string {
  return `[${pp(lo)}, ${pp(hi)}]`
}

/** Confidence interval of a plain number: (−0.25, 0.1) → "[−0.25, +0.10]" */
export function numInterval(lo: number, hi: number, dp = 2): string {
  return `[${signedNumber(lo, dp)}, ${signedNumber(hi, dp)}]`
}

/** Signed relative change: 0.061 → "+6.1%" */
export function signedPct(x: number): string {
  return percent(x, true)
}

/** A plain unsigned number with fixed decimals: (1.234, 2) → "1.23" */
export function decimal(x: number, dp = 2): string {
  const r = round(x, dp)
  const f = new Intl.NumberFormat('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp })
  return `${signOf(r, false)}${f.format(Math.abs(r))}`
}

/** Confidence interval of a relative change: (−0.147, 0.4527) → "[−14.7%, +45.3%]" */
export function pctInterval(lo: number, hi: number): string {
  return `[${signedPct(lo)}, ${signedPct(hi)}]`
}

/** A p-value: 1 → "p = 1.00", 0.0423 → "p = 0.042", below 0.001 → "p < 0.001" */
export function pValue(p: number): string {
  if (p < 0.001) return 'p < 0.001'
  return `p = ${p < 0.1 ? p.toFixed(3) : p.toFixed(2)}`
}

/** A confidence level, 95% when unknown: 0.975 → "97.5% CI", 0.95 → "95% CI" */
export function ciLevel(level: number | undefined): string {
  return `${String(round((level ?? 0.95) * 100, 1))}% CI`
}

/** A share as a whole percentage: 0.923 → "92%" */
export function wholePct(x: number): string {
  const r = round(x * 100, 0)
  return `${signOf(r, false)}${intFmt.format(Math.abs(r))}%`
}
