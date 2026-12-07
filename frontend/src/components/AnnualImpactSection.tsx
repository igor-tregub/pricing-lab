import type { AnnualImpact, Readout } from '../api/types'
import { SECTIONS } from '../content/experimentHelp'
import { ciLevel, compactInterval, compactMoney, count } from '../lib/format'
import { SectionHelp } from './SectionHelp'
import { Card } from './ui'

/** One churn scenario: its own label, total, CI and what it assumes (decision 36, shown apart for readability). */
function Scenario({ label, total, lo, hi, level, meaning }: { label: string; total: number; lo: number; hi: number; level?: number; meaning: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-1 rounded-control border border-line p-3">
      <div className="label">{label}</div>
      <div className="text-h1 font-bold whitespace-nowrap">{compactMoney(total)}</div>
      <div className="text-control text-ink-muted">
        {ciLevel(level)} <span className="whitespace-nowrap">{compactInterval(lo, hi)}</span>
      </div>
      <div className="text-control text-ink-muted">{meaning}</div>
    </div>
  )
}

function Scenarios({ a }: { a: AnnualImpact }) {
  const level = a.per_customer.level
  if (a.total_eur_fading == null || a.total_fading_ci_low == null || a.total_fading_ci_high == null) {
    return (
      <>
        <p className="text-display font-bold whitespace-nowrap">{compactMoney(a.total_eur)}</p>
        <p className="text-control text-ink-muted">
          {ciLevel(level)} {compactInterval(a.total_ci_low, a.total_ci_high)}
        </p>
      </>
    )
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Scenario
        label="Churn change lasts all year"
        total={a.total_eur}
        lo={a.total_ci_low}
        hi={a.total_ci_high}
        level={level}
        meaning="The difference in churn seen in the test continues for the whole 12 months."
      />
      <Scenario
        label="Churn change fades within 3 months"
        total={a.total_eur_fading}
        lo={a.total_fading_ci_low}
        hi={a.total_fading_ci_high}
        level={level}
        meaning="The customers who were going to leave have left; after 3 months churn is back to the control's."
      />
    </div>
  )
}

/** The 12-month impact for every variant in one section, the assumptions once (decision 36). */
export function AnnualImpactSection({ readout: r }: { readout: Readout }) {
  const assumptions = r.variants.find((v) => v.annual_impact)?.annual_impact?.assumptions
  return (
    <Card title={SECTIONS.annual.title} description={SECTIONS.annual.description} help={<SectionHelp id="annual" />}>
      {r.variants.map((v, i) => {
        const a = v.annual_impact
        return (
          <div key={v.arm} className={`flex flex-col gap-2 ${i > 0 ? 'border-t border-line pt-4' : ''}`}>
            <h3 className="text-body font-semibold">Variant {v.arm}</h3>
            {a ? (
              <>
                <Scenarios a={a} />
                <p className="text-control text-ink-muted">If rolled out to all {count(a.population)} customers in the segments.</p>
              </>
            ) : (
              <>
                <p className="text-display font-bold whitespace-nowrap">{compactMoney(v.annualised_gp_impact_eur)}</p>
                <p className="text-control text-ink-muted">
                  A straight-line figure from a readout stored before the projection: the effect during the test, carried over a year for
                  every eligible customer in the segments.
                </p>
              </>
            )}
          </div>
        )
      })}
      {assumptions && (
        <p className="text-small text-ink-muted">The 12-month figures are projected from the test, with lost customers staying lost. {assumptions.join(' ')}</p>
      )}
    </Card>
  )
}
