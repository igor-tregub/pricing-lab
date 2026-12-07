import type { AnnualImpact, DecisionRule, Estimate, Guardrail, Readout, Verdict, VerdictReason } from '../api/types'
import { ciLevel, pct, pp, signedPct } from './format'

type Variant = Readout['variants'][number]

/** The general sentence, for readouts stored before reasons (Task 30). */
export const VERDICT_TEXT: Record<Verdict, string> = {
  scale: 'GP per customer is clearly up by at least the MDE, and every guardrail is shown to stay within its limit.',
  hold: 'The effect on GP per customer is clearly smaller than the MDE either way.',
  stop: 'GP per customer is clearly down, or a pre-registered guardrail was breached.',
  unclear: "Too uncertain to call: the GP interval spans both zero and the MDE, or GP is up but a guardrail can't yet be shown to stay within its limit.",
}

/** "−6.9% (95% CI −10.8% to −3.4%)" */
function relWithCi(e: Estimate): string {
  return `${signedPct(e.rel)} (${ciLevel(e.level)} ${signedPct(e.rel_ci_low)} to ${signedPct(e.rel_ci_high)})`
}

const GUARDRAIL_NAME: Record<Guardrail, string> = { churn: 'churn', send_rate: 'send-rate' }

function unproven(r: VerdictReason, v: Variant, rule: DecisionRule): string {
  if (r.metric === 'churn_rate') {
    return `churn can't yet be shown to stay within ${pp(rule.max_churn_increase_pp / 100)} (its CI reaches ${pp(v.metrics.churn_rate.ci_high)})`
  }
  return `transfers can't yet be shown to fall by less than ${pct(rule.max_send_rate_drop_rel)} (their CI reaches ${signedPct(v.metrics.send_rate.rel_ci_low)})`
}

const VERDICT_NAME: Record<Verdict, string> = { scale: 'Scale', hold: 'Hold', stop: 'Stop', unclear: 'Unclear' }

/** The specific reason for a variant's verdict, in words, from the reasons the backend gives (decision 35). */
export function reasonText(v: Variant, rule: DecisionRule, guardrails: Guardrail[]): string {
  const reasons = v.reasons ?? []
  // Older readouts carry no reasons and are never recomputed: give the rule, labelled as such, not a guess at the cause.
  if (reasons.length === 0) return `Saved before reasons were recorded. The rule for ${VERDICT_NAME[v.verdict]}: ${VERDICT_TEXT[v.verdict]}`
  const gp = v.metrics.gp_per_customer
  const mde = pct(rule.mde_rel ?? 0)
  const parts: string[] = []
  const blocked = reasons.filter((r) => r.code === 'guardrail_unproven')
  for (const r of reasons) {
    if (r.code === 'gp_down') parts.push(`GP per customer is clearly down: ${relWithCi(gp)}.`)
    if (r.code === 'churn_breach') parts.push(`Churn rose by ${pp(v.metrics.churn_rate.diff)}, past the ${pp(rule.max_churn_increase_pp / 100)} limit.`)
    if (r.code === 'send_breach') parts.push(`Transfers per customer fell by ${pct(-v.metrics.send_rate.rel)}, past the ${pct(rule.max_send_rate_drop_rel)} limit.`)
    if (r.code === 'gp_up_by_mde') parts.push(`GP per customer is clearly up: ${relWithCi(gp)}, at least the ${mde} MDE.`)
    if (r.code === 'within_mde') parts.push(`The effect on GP per customer is smaller than the ±${mde} MDE: ${relWithCi(gp)}.`)
    if (r.code === 'inconclusive') parts.push(`Too uncertain to call: GP per customer ${relWithCi(gp)}.`)
  }
  if (blocked.length) parts.push(`GP per customer is clearly up: ${signedPct(gp.rel)}; but ${blocked.map((r) => unproven(r, v, rule)).join(', and ')}.`)

  const guardrailDecided = reasons.some((r) => r.code === 'churn_breach' || r.code === 'send_breach' || r.code === 'guardrail_unproven')
  if (!guardrailDecided) {
    if (guardrails.length === 0) parts.push('No guardrails were pre-registered.')
    else if (v.verdict === 'scale')
      parts.push(
        guardrails.length > 1
          ? 'Both guardrails were shown to stay within their limits.'
          : `The ${GUARDRAIL_NAME[guardrails[0]]} guardrail was shown to stay within its limit.`,
      )
    else parts.push(guardrails.length > 1 ? 'Neither guardrail was breached.' : `The ${GUARDRAIL_NAME[guardrails[0]]} guardrail was not breached.`)
  }
  return parts.join(' ')
}

/** Both churn scenarios as [low, high] totals, or null for readouts stored before decision 31. */
export function annualRange(a: AnnualImpact): [number, number] | null {
  if (a.total_eur_fading == null) return null
  const [lo, hi] = [a.total_eur, a.total_eur_fading].sort((x, y) => x - y)
  return [lo, hi]
}
