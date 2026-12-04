import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { api } from '../api/client'
import type { Estimate, Experiment, Readout } from '../api/types'
import ExperimentReadout from './ExperimentReadout'

vi.mock('../api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('../api/client')>()
  return { ...real, api: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() } }
})

const est = (diff: number): Estimate => ({ diff, rel: diff / 10, ci_low: diff - 0.2, ci_high: diff + 0.2, rel_ci_low: (diff - 0.2) / 10, rel_ci_high: (diff + 0.2) / 10 })

const TRUST: NonNullable<Readout['trust']> = {
  srm: { expected_by_arm: { control: 5000, A: 5000 }, chi2: 0, p_value: 1, ok: true },
  balance: [
    { arm: 'A', metric: 'gp_per_customer', diff: 0.02, rel: 0.002, ci_low: -0.3, ci_high: 0.34 },
    { arm: 'A', metric: 'send_rate', diff: -0.01, rel: -0.004, ci_low: -0.05, ci_high: 0.03 },
  ],
}

const ANNUAL: NonNullable<Readout['variants'][number]['annual_impact']> = {
  per_customer: { diff: 12, rel: 0.1, ci_low: 5, ci_high: 19, rel_ci_low: 0.04, rel_ci_high: 0.16 },
  total_eur: 120000, total_ci_low: 50000, total_ci_high: 190000, population: 10000,
  per_customer_fading: { diff: 4, rel: 0.03, ci_low: 1, ci_high: 7, rel_ci_low: 0.01, rel_ci_high: 0.06 },
  total_eur_fading: 40000, total_fading_ci_low: 10000, total_fading_ci_high: 70000, season_factor: 1.2,
  assumptions: ['Customers who churn don\'t come back.', 'No new customers join.'],
}

function readout(trust: Readout['trust'], annual: Readout['variants'][number]['annual_impact'] = undefined): Readout {
  return {
    duration_days: 28, segment_member_total: 10000, eligible_share: 1, n_by_arm: { control: 5000, A: 5000 }, baseline_gp_per_customer: 10,
    variants: [{
      arm: 'A', verdict: 'scale', annualised_gp_impact_eur: 50000, annual_impact: annual,
      metrics: { gp_per_customer: est(0.8), send_rate: est(-0.01), churn_rate: est(0), volume_per_customer: est(1), revenue_per_customer: est(0.8) },
    }],
    daily: [], by_corridor: [], by_segment: [], before_after: [],
    ground_truth: {
      mean_sensitivity_by_arm: {}, true_gp_effect_per_customer: { A: 0.7 },
      estimate_vs_truth: { A: { estimate: 0.8, truth: 0.7, ci_low: 0.6, ci_high: 1.0, covered: true } },
      true_annual_effect_per_customer: annual ? { A: 10.5 } : {},
    },
    params_version: 1, power: null, trust,
  }
}

function setup(trust: Readout['trust'], annual: Readout['variants'][number]['annual_impact'] = undefined) {
  const exp: Experiment = {
    experiment_id: 7, name: 'FX +15', status: 'completed', market_params_version: 1, created_at: '2026-12-01T00:00:00', run_at: '2026-12-01T00:00:00',
    spec: {
      name: 'FX +15', segment_ids: [1], eligible_share: 1, control_share: 0.5, duration_days: 28, seed: 42,
      variants: [{ name: 'A', share: 0.5, overrides: [{ corridor_id: null, fx_delta_bps: 15 }] }],
      prereg: { hypothesis: 'Fifteen more bps lifts GP.', primary_metric: 'gp_per_customer', guardrails: ['churn'], decision_rule: { mde_rel: 0.03, max_churn_increase_pp: 0.5, max_send_rate_drop_rel: 0.05 } },
    },
    readout: readout(trust, annual),
  }
  vi.mocked(api.get).mockImplementation(async (path: string) => {
    if (path === '/api/experiments/7') return exp
    if (path === '/api/segments') return []
    throw new Error(`unexpected GET ${path}`)
  })
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/experiments/7']}>
        <Routes>
          <Route path="/experiments/:id" element={<ExperimentReadout />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('ExperimentReadout trust checks', () => {
  it('shows the split check and the pre-period balance', async () => {
    setup(TRUST)
    expect(await screen.findByText('Trust checks')).toBeInTheDocument()
    expect(screen.getByText(/Split matches the plan/)).toBeInTheDocument()
    expect(screen.getByText(/Information only/)).toBeInTheDocument()
    expect(screen.queryByText(/Don't trust this result/)).not.toBeInTheDocument()
    expect(screen.queryByText('Untrusted')).not.toBeInTheDocument()
  })

  it('warns and marks the verdict untrusted when the split is off', async () => {
    setup({ ...TRUST, srm: { expected_by_arm: { control: 5000, A: 5000 }, chi2: 16, p_value: 0.00006, ok: false } })
    expect(await screen.findByText(/Don't trust this result/)).toBeInTheDocument()
    expect(screen.getByText('Untrusted')).toBeInTheDocument()
    expect(screen.getByText(/p < 0\.001/)).toBeInTheDocument()
  })

  it('hides the card for a readout stored before trust checks', async () => {
    setup(undefined)
    expect(await screen.findByText(/Variant A vs control/)).toBeInTheDocument()
    expect(screen.queryByText('Trust checks')).not.toBeInTheDocument()
  })
})

describe('ExperimentReadout 12-month impact', () => {
  it('shows both scenarios as a range, with their CIs, the population and the assumptions', async () => {
    setup(TRUST, ANNUAL)
    expect(await screen.findByLabelText('€40k to €120k')).toBeInTheDocument()
    expect(screen.getByText(/last all year: €120k \[\+€50k, \+€190k\]/)).toBeInTheDocument()
    expect(screen.getByText(/fade within 3 months: €40k \[\+€10k, \+€70k\]/)).toBeInTheDocument()
    expect(screen.getByText(/all 10,000 customers in the segments/)).toBeInTheDocument()
    expect(screen.getByText(/No new customers join\./)).toBeInTheDocument()
  })

  it('keeps the straight-line figure for a readout stored before the projection', async () => {
    setup(TRUST)
    expect(await screen.findByText('€50k')).toBeInTheDocument()
    expect(screen.queryByText(/No new customers join/)).not.toBeInTheDocument()
  })

  it('adds the true 12-month effect to the ground truth', async () => {
    setup(TRUST, ANNUAL)
    await userEvent.setup().click(await screen.findByRole('button', { name: /ground truth/i }))
    expect(screen.getByText('True 12-month effect')).toBeInTheDocument()
    expect(screen.getByText('+€10.50')).toBeInTheDocument()
    expect(screen.getByText('+€4.00 to +€12.00')).toBeInTheDocument()
  })
})
