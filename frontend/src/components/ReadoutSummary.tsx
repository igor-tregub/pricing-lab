import type { DecisionRule, Guardrail, Readout } from '../api/types'
import { compactMoney, compactRange, count, effect } from '../lib/format'
import { annualRange, reasonText } from '../lib/verdict'
import { SECTIONS } from '../content/experimentHelp'
import { SectionHelp } from './SectionHelp'
import { VerdictBadge } from './VerdictBadge'
import { Alert, Card } from './ui'

type Variant = Readout['variants'][number]

function annualText(v: Variant): string {
  if (!v.annual_impact) return compactMoney(v.annualised_gp_impact_eur)
  const range = annualRange(v.annual_impact)
  return range ? compactRange(...range) : compactMoney(v.annual_impact.total_eur)
}

export interface ReadoutSummaryProps {
  readout: Readout
  rule: DecisionRule
  guardrails: Guardrail[]
}

/** The answer first: per variant, its verdict, why, and the two numbers that matter (decision 35). */
export function ReadoutSummary({ readout: r, rule, guardrails }: ReadoutSummaryProps) {
  const untrusted = r.trust ? !r.trust.srm.ok : false
  return (
    <Card title={SECTIONS.result.title} description={SECTIONS.result.description} help={<SectionHelp id="result" />}>
      {r.variants.map((v, i) => (
        <div key={v.arm} className={`flex flex-col gap-3 ${i > 0 ? 'border-t border-line pt-4' : ''}`}>
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-body font-semibold">Variant {v.arm} vs control</h3>
            <VerdictBadge verdict={v.verdict} untrusted={untrusted} />
            <a href={`#variant-${v.arm}`} className="text-control text-primary hover:underline">
              Details
            </a>
          </div>
          <p className="text-body text-ink">{reasonText(v, rule, guardrails)}</p>
          <dl className="grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="label">GP per customer, {r.duration_days} days</dt>
              <dd className="text-h1 font-bold">{effect(v.metrics.gp_per_customer.diff, v.metrics.gp_per_customer.rel)}</dd>
            </div>
            <div>
              <dt className="label">{v.annual_impact ? '12-month GP impact, all segment customers' : 'Annualised GP impact'}</dt>
              <dd className="text-h1 font-bold">{annualText(v)}</dd>
            </div>
          </dl>
        </div>
      ))}
      {r.power?.underpowered && (
        <Alert tone="warning" title="Underpowered.">
          At launch this test needed {count(r.power.required_per_arm)} customers per arm and had {count(r.power.available_per_arm)}.
        </Alert>
      )}
    </Card>
  )
}
