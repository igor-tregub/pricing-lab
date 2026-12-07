import type { AnnualImpact, Readout } from '../api/types'
import { SECTIONS } from '../content/experimentHelp'
import { ciLevel, compactInterval, compactMoney, compactRange, count } from '../lib/format'
import { annualRange } from '../lib/verdict'
import { SectionHelp } from './SectionHelp'
import { Card } from './ui'

/** Each churn scenario with its CI: the detail behind the range. */
function scenarios(a: AnnualImpact): string {
  if (a.total_eur_fading == null || a.total_fading_ci_low == null || a.total_fading_ci_high == null) {
    return `${ciLevel(a.per_customer.level)} ${compactInterval(a.total_ci_low, a.total_ci_high)}. `
  }
  const lasting = `${compactMoney(a.total_eur)} ${compactInterval(a.total_ci_low, a.total_ci_high)}`
  const fading = `${compactMoney(a.total_eur_fading)} ${compactInterval(a.total_fading_ci_low, a.total_fading_ci_high)}`
  return `If the churn changes last all year: ${lasting}. If they fade within 3 months: ${fading} (${ciLevel(a.per_customer.level)}s). `
}

/** The 12-month impact for every variant in one section, the assumptions once (decision 36). */
export function AnnualImpactSection({ readout: r }: { readout: Readout }) {
  const assumptions = r.variants.find((v) => v.annual_impact)?.annual_impact?.assumptions
  return (
    <Card title={SECTIONS.annual.title} description={SECTIONS.annual.description} help={<SectionHelp id="annual" />}>
      {r.variants.map((v, i) => {
        const a = v.annual_impact
        const range = a ? annualRange(a) : null
        return (
          <div key={v.arm} className={`flex flex-col gap-1 ${i > 0 ? 'border-t border-line pt-4' : ''}`}>
            <h3 className="text-body font-semibold">Variant {v.arm}</h3>
            <p className="text-display font-bold whitespace-nowrap">{a ? (range ? compactRange(...range) : compactMoney(a.total_eur)) : compactMoney(v.annualised_gp_impact_eur)}</p>
            <p className="text-control text-ink-muted">
              {a
                ? `${scenarios(a)}If rolled out to all ${count(a.population)} customers in the segments.`
                : 'A straight-line figure from a readout stored before the projection: the effect during the test, carried over a year for every eligible customer in the segments.'}
            </p>
          </div>
        )
      })}
      {assumptions && (
        <p className="text-small text-ink-muted">The 12-month range is projected from the test, with lost customers staying lost. {assumptions.join(' ')}</p>
      )}
    </Card>
  )
}
