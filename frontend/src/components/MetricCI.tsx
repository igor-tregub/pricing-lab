import type { Estimate } from '../api/types'
import { ciLevel, effect, interval, numInterval, pp, ppInterval, signedNumber, signedPct } from '../lib/format'

/** eur: money per customer; rate: a share (shown in points); count: a plain number per customer. */
export type MetricUnit = 'eur' | 'rate' | 'count'

export interface MetricCIProps {
  label: string
  estimate: Estimate
  unit: MetricUnit
  /** Which direction is good for the business. Churn: false. */
  higherIsBetter: boolean
}

function point(e: Estimate, unit: MetricUnit): string {
  if (unit === 'eur') return effect(e.diff, e.rel)
  if (unit === 'rate') return `${pp(e.diff)} (${signedPct(e.rel)})`
  return `${signedNumber(e.diff)} (${signedPct(e.rel)})`
}

function range(e: Estimate, unit: MetricUnit): string {
  if (unit === 'eur') return interval(e.ci_low, e.ci_high)
  if (unit === 'rate') return ppInterval(e.ci_low, e.ci_high)
  return numInterval(e.ci_low, e.ci_high)
}

/**
 * One metric's effect, variant minus control: point estimate, CI bar around a zero line, and the
 * relative change. Coloured by the interval, not the point: green only when the whole CI is on the good side
 * of 0, red when it is wholly on the bad side, ink when it spans 0.
 */
export function MetricCI({ label, estimate: e, unit, higherIsBetter }: MetricCIProps) {
  const spansZero = e.ci_low <= 0 && e.ci_high >= 0
  const good = higherIsBetter ? e.ci_low > 0 : e.ci_high < 0
  const tone = spansZero ? 'ink' : good ? 'good' : 'bad'
  const text = { ink: 'text-ink', good: 'text-verdict-scale', bad: 'text-verdict-stop' }[tone]
  const fill = { ink: 'bg-ink-subtle', good: 'bg-verdict-scale', bad: 'bg-verdict-stop' }[tone]

  // Symmetric scale around 0 so the zero line sits in the middle.
  const reach = Math.max(Math.abs(e.ci_low), Math.abs(e.ci_high), Math.abs(e.diff)) * 1.15 || 1
  const at = (x: number) => `${50 + (x / reach) * 50}%`

  return (
    <div className="grid grid-cols-[minmax(140px,1fr)_minmax(160px,2fr)_minmax(180px,1.4fr)] items-center gap-4 border-b border-line py-3 last:border-b-0">
      <div className="text-body font-medium text-ink">{label}</div>
      <div className="relative h-6" aria-hidden="true">
        <div className="absolute top-1/2 h-px w-full bg-line" />
        <div className="absolute top-0 h-full w-px bg-ink-muted" style={{ left: '50%' }} />
        <div
          className={`absolute top-1/2 h-2 -translate-y-1/2 rounded-full opacity-40 ${fill}`}
          style={{ left: at(e.ci_low), width: `calc(${at(e.ci_high)} - ${at(e.ci_low)})` }}
        />
        <div
          className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ${fill}`}
          style={{ left: at(e.diff) }}
        />
      </div>
      <div className="flex flex-col text-right">
        <span className={`text-body font-semibold ${text}`}>{point(e, unit)}</span>
        <span className="text-small text-ink-muted">
          {ciLevel(e.level)} <span className="whitespace-nowrap">{range(e, unit)}</span>
          {spansZero && ' · includes 0'}
        </span>
      </div>
    </div>
  )
}
