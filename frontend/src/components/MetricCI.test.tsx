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
