import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Estimate } from '../api/types'
import { MetricCI } from './MetricCI'

const est = (diff: number, lo: number, hi: number): Estimate => ({
  diff, rel: diff / 10, ci_low: lo, ci_high: hi, rel_ci_low: lo / 10, rel_ci_high: hi / 10,
})

describe('MetricCI', () => {
  it('says the interval includes 0 when it spans zero', () => {
    render(<MetricCI label="GP per customer" estimate={est(0.1, -0.2, 0.4)} unit="eur" higherIsBetter />)
    expect(screen.getByText(/includes 0/)).toBeInTheDocument()
    expect(screen.getByText('+€0.10 (+1.0%)')).toBeInTheDocument()
    expect(screen.getByText('[−€0.20, +€0.40]')).toBeInTheDocument()
  })

  it('shows the interval in % as well, next to the one in the metric\'s own units', () => {
    render(<MetricCI label="Transfers" estimate={{ diff: -0.0327, rel: -0.0191, ci_low: -0.1015, ci_high: 0.0343, rel_ci_low: -0.058, rel_ci_high: 0.0206 }} unit="count" higherIsBetter />)
    expect(screen.getByText('[−0.10, +0.03]')).toBeInTheDocument()
    expect(screen.getByText('[−5.8%, +2.1%]')).toBeInTheDocument()
  })

  it('checks a relative guardrail against the interval\'s worst end', () => {
    const send = { diff: -0.0327, rel: -0.0191, ci_low: -0.1015, ci_high: 0.0343, rel_ci_low: -0.058, rel_ci_high: 0.0206 }
    const { rerender } = render(<MetricCI label="Transfers" estimate={send} unit="count" higherIsBetter guardrail={{ limit: -0.05, unit: 'pct' }} />)
    const line = screen.getByText(/Guardrail/)
    expect(line).toHaveTextContent('Guardrail: no worse than −5.0% · CI reaches −5.8%, past the limit')
    rerender(<MetricCI label="Transfers" estimate={{ ...send, rel_ci_low: -0.031 }} unit="count" higherIsBetter guardrail={{ limit: -0.05, unit: 'pct' }} />)
    expect(screen.getByText(/Guardrail/)).toHaveTextContent('Guardrail: no worse than −5.0% · CI reaches −3.1%, within the limit')
  })

  it('checks a guardrail in points (churn) against the top of the interval', () => {
    render(<MetricCI label="Churn" estimate={est(0.002, -0.004, 0.008)} unit="rate" higherIsBetter={false} guardrail={{ limit: 0.005, unit: 'pp' }} />)
    expect(screen.getByText(/Guardrail/)).toHaveTextContent('Guardrail: no worse than +0.5 pp · CI reaches +0.8 pp, past the limit')
  })

  it('has no guardrail line for a metric without one', () => {
    render(<MetricCI label="GP" estimate={est(0.3, 0.1, 0.5)} unit="eur" higherIsBetter />)
    expect(screen.queryByText(/Guardrail/)).not.toBeInTheDocument()
  })

  it('colours by the interval: green when wholly on the good side, red when wholly on the bad side', () => {
    const { rerender } = render(<MetricCI label="GP" estimate={est(0.3, 0.1, 0.5)} unit="eur" higherIsBetter />)
    expect(screen.getByText('+€0.30 (+3.0%)')).toHaveClass('text-verdict-scale')
    expect(screen.queryByText(/includes 0/)).not.toBeInTheDocument()
    rerender(<MetricCI label="Churn" estimate={est(0.01, 0.005, 0.02)} unit="rate" higherIsBetter={false} />)
    expect(screen.getByText(/\+1\.0 pp/)).toHaveClass('text-verdict-stop')
  })

  it('names the interval level, 95% when the readout predates levels', () => {
    const { rerender } = render(<MetricCI label="GP" estimate={est(0.3, 0.1, 0.5)} unit="eur" higherIsBetter />)
    expect(screen.getByText(/^95% CI/)).toBeInTheDocument()
    rerender(<MetricCI label="GP" estimate={{ ...est(0.3, 0.1, 0.5), level: 0.975 }} unit="eur" higherIsBetter />)
    expect(screen.getByText(/^97\.5% CI/)).toBeInTheDocument()
  })
})
