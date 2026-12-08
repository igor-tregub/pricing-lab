import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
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

const est3 = (d: number, lo: number, hi: number): Estimate => ({ diff: d, rel: d, ci_low: lo, ci_high: hi, rel_ci_low: lo, rel_ci_high: hi })

const PRICE: NonNullable<Readout['price_response']> = {
  x_by_arm: { control: 0, A: 0.131, B: 0.263 },
  elasticity_by_arm: { A: est3(-1.14, -1.45, -0.81), B: est3(-0.98, -1.13, -0.84) },
  curve: {
    points: [{ arm: 'control', x: 0, y: 0 }, { arm: 'A', x: 0.131, y: 0.054 }, { arm: 'B', x: 0.263, y: 0.078 }],
    b: 0.716, c: -1.65, best_x: 0.217, best_ci: [0.147, 0.4527], in_range: true,
  },
}

let priceResponse: Readout['price_response'] = undefined
let reasons: Readout['variants'][number]['reasons'] = undefined
let withB = false
let annualCurve: Pick<Readout['ground_truth'], 'true_curve_annual' | 'true_best_x_annual'> = {}

function readout(trust: Readout['trust'], annual: Readout['variants'][number]['annual_impact'] = undefined): Readout {
  return {
    duration_days: 28, segment_member_total: 10000, eligible_share: 1, n_by_arm: { control: 5000, A: 5000 }, baseline_gp_per_customer: 10,
    variants: [{
      arm: 'A', verdict: 'scale', annualised_gp_impact_eur: 50000, annual_impact: annual, reasons,
      metrics: { gp_per_customer: est(0.8), send_rate: est(-0.01), churn_rate: est(0), volume_per_customer: est(1), revenue_per_customer: est(0.8) },
    }, ...(withB ? [{
      arm: 'B', verdict: 'hold' as const, annualised_gp_impact_eur: 1000, annual_impact: annual,
      metrics: { gp_per_customer: est(0.1), send_rate: est(0), churn_rate: est(0), volume_per_customer: est(0), revenue_per_customer: est(0.1) },
    }] : [])],
    daily: [], by_corridor: [], by_segment: [], before_after: [],
    ground_truth: {
      mean_sensitivity_by_arm: {}, true_gp_effect_per_customer: { A: 0.7 },
      estimate_vs_truth: { A: { estimate: 0.8, truth: 0.7, ci_low: 0.6, ci_high: 1.0, covered: true } },
      true_annual_effect_per_customer: annual ? { A: 10.5 } : {},
      true_curve: [{ x: -0.3, gp_rel: -0.38 }, { x: 0, gp_rel: 0 }, { x: 0.3, gp_rel: 0.085 }],
      true_best_x: 0.3,
      ...annualCurve,
    },
    params_version: 1, power: null, trust, price_response: priceResponse,
  }
}

function setup(
  trust: Readout['trust'],
  annual: Readout['variants'][number]['annual_impact'] = undefined,
  changes: Experiment['spec']['variants'][number]['changes'] = [{ corridor_ids: [], field: 'fx', method: 'add', value: 15 }],
) {
  const exp: Experiment = {
    experiment_id: 7, name: 'FX +15', status: 'completed', market_params_version: 1, created_at: '2026-12-01T00:00:00', run_at: '2026-12-01T00:00:00',
    spec: {
      name: 'FX +15', segment_ids: [1], eligible_share: 1, control_share: 0.5, duration_days: 28, seed: 42,
      variants: [{ name: 'A', share: 0.5, changes }],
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
          <Route path="/experiments/:id/edit" element={<h1>Editing draft</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('ExperimentReadout duplicate', () => {
  it('duplicates the experiment and opens the copy to change and run', async () => {
    setup(TRUST)
    vi.mocked(api.post).mockResolvedValue({ experiment_id: 8, status: 'draft' })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Duplicate' }))
    expect(api.post).toHaveBeenCalledWith('/api/experiments/7/duplicate', {})
    expect(await screen.findByRole('heading', { name: 'Editing draft' })).toBeInTheDocument()
  })
})

describe('ExperimentReadout price summary', () => {
  it('lists the change rules in order', async () => {
    setup(TRUST, undefined, [
      { corridor_ids: [], field: 'fx', method: 'pct', value: 3 },
      { corridor_ids: ['UK-PL', 'UK-RO'], field: 'fee', method: 'set', value: 1.29 },
      { corridor_ids: [], field: 'fee', method: 'add', value: 0.2 },
    ])
    await userEvent.click(await screen.findByRole('button', { name: /What was planned/ }))
    expect(await screen.findByText('all corridors: FX +3.0%; UK→PL, UK→RO: fee €1.29; all corridors: fee +€0.20')).toBeInTheDocument()
  })

  it('states an amount change in bps', async () => {
    setup(TRUST)
    await userEvent.click(await screen.findByRole('button', { name: /What was planned/ }))
    expect(await screen.findByText('all corridors: FX +15 bps')).toBeInTheDocument()
  })
})

describe('ExperimentReadout trust checks', () => {
  it('sums up the checks in one line and opens them on demand', async () => {
    setup(TRUST)
    expect(await screen.findByRole('button', { name: 'Trust checks' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByText(/Split matches the plan/)).toBeInTheDocument()
    expect(screen.getByText(/Arms looked alike before the test/)).toBeInTheDocument()
    expect(screen.queryByText(/Information only/)).not.toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Trust checks' }))
    expect(screen.getByText(/Information only/)).toBeInTheDocument()
    expect(screen.queryByText(/Don't trust this result/)).not.toBeInTheDocument()
    expect(screen.queryByText('Untrusted')).not.toBeInTheDocument()
  })

  it('counts pre-test differences in the summary line', async () => {
    setup({ ...TRUST, balance: [{ arm: 'A', metric: 'gp_per_customer', diff: 0.5, rel: 0.05, ci_low: 0.1, ci_high: 0.9 }] })
    expect(await screen.findByText(/1 pre-test difference \(information only\)/)).toBeInTheDocument()
  })

  it('warns, keeps the checks open and marks the verdict untrusted when the split is off', async () => {
    setup({ ...TRUST, srm: { expected_by_arm: { control: 5000, A: 5000 }, chi2: 16, p_value: 0.00006, ok: false } })
    expect(await screen.findByText(/Don't trust this result/)).toBeInTheDocument()
    expect(screen.getAllByText('Untrusted').length).toBeGreaterThan(0)
    expect(screen.getByText(/p < 0\.001/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Trust checks' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('hides the checks for a readout stored before trust checks', async () => {
    setup(undefined)
    expect(await screen.findByRole('region', { name: 'Result' })).toBeInTheDocument()
    expect(screen.queryByText('Trust checks')).not.toBeInTheDocument()
  })
})

describe('ExperimentReadout summary', () => {
  afterEach(() => {
    reasons = undefined
  })

  it('opens with the result, before the planning record', async () => {
    setup(TRUST, ANNUAL)
    const result = await screen.findByRole('region', { name: 'Result' })
    const planned = screen.getByRole('button', { name: 'What was planned' })
    expect(result.compareDocumentPosition(planned) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(result).toHaveTextContent('+€0.80 (+8.0%)')
    expect(result).toHaveTextContent('€40k to €120k')
  })

  it('gives the specific reason for the verdict', async () => {
    reasons = [{ code: 'gp_up_by_mde', metric: 'gp_per_customer' }]
    setup(TRUST)
    const result = await screen.findByRole('region', { name: 'Result' })
    expect(result).toHaveTextContent(/GP per customer is clearly up: \+8\.0%/)
    expect(result).toHaveTextContent(/at least the 3\.0% MDE/)
    expect(result).toHaveTextContent(/The churn guardrail was shown to stay within its limit/)
  })

  it('names the breached guardrail', async () => {
    reasons = [{ code: 'churn_breach', metric: 'churn_rate' }]
    setup(TRUST)
    const result = await screen.findByRole('region', { name: 'Result' })
    expect(result).toHaveTextContent(/Churn rose by 0\.0 pp, past the \+0\.5 pp limit/)
  })

  it('falls back to the general sentence for a readout stored before reasons', async () => {
    setup(TRUST)
    const result = await screen.findByRole('region', { name: 'Result' })
    expect(result).toHaveTextContent(/clearly up by at least the MDE/)
    // Labelled as the rule, so a reader doesn't take "X, or Y" for what happened
    expect(result).toHaveTextContent(/Saved before reasons were recorded\. The rule for Scale: GP per customer is clearly up/)
  })

  it('folds the planning record until opened', async () => {
    setup(TRUST)
    const planned = await screen.findByRole('button', { name: 'What was planned' })
    expect(screen.queryByText('Fifteen more bps lifts GP.')).not.toBeInTheDocument()
    await userEvent.setup().click(planned)
    expect(screen.getByText('Fifteen more bps lifts GP.')).toBeInTheDocument()
  })
})

describe('ExperimentReadout 12-month impact', () => {
  it('shows each churn scenario on its own, with its CI, the population and the assumptions', async () => {
    setup(TRUST, ANNUAL)
    expect(await screen.findAllByText('€40k to €120k')).toHaveLength(1) // the Result card keeps the range
    const section = screen.getByRole('region', { name: '12-month impact' })
    const lasting = within(section).getByRole('group', { name: 'Churn change lasts all year' })
    expect(lasting).toHaveTextContent('€120k')
    expect(lasting).toHaveTextContent('95% CI [+€50k, +€190k]')
    const fading = within(section).getByRole('group', { name: 'Churn change fades within 3 months' })
    expect(fading).toHaveTextContent('€40k')
    expect(fading).toHaveTextContent('95% CI [+€10k, +€70k]')
    expect(within(section).getByText(/all 10,000 customers in the segments/)).toBeInTheDocument()
    expect(within(section).getByText(/No new customers join\./)).toBeInTheDocument()
  })

  it('keeps the straight-line figure for a readout stored before the projection', async () => {
    setup(TRUST)
    expect(await screen.findAllByText('€50k')).toHaveLength(2) // summary and the 12-month section
    expect(screen.queryByRole('group', { name: 'Churn change lasts all year' })).not.toBeInTheDocument()
    expect(screen.queryByText(/No new customers join/)).not.toBeInTheDocument()
  })

  it('is one section with a row per variant and the assumptions once', async () => {
    withB = true
    setup(TRUST, ANNUAL)
    const section = await screen.findByRole('region', { name: '12-month impact' })
    expect(within(section).getByText('Variant A')).toBeInTheDocument()
    expect(within(section).getByText('Variant B')).toBeInTheDocument()
    expect(within(section).getAllByRole('group', { name: 'Churn change lasts all year' })).toHaveLength(2)
    expect(within(section).getAllByRole('group', { name: 'Churn change fades within 3 months' })).toHaveLength(2)
    expect(within(section).getAllByText(/No new customers join\./)).toHaveLength(1)
    withB = false
  })

  it('checks each pre-registered guardrail on its evidence row, and only those', async () => {
    setup(TRUST) // guardrails: churn only
    const card = await screen.findByRole('region', { name: /Variant A vs control/ })
    const lines = within(card).getAllByText(/^Guardrail:/)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toHaveTextContent(/^Guardrail: no worse than \+0\.5 pp · CI reaches/)
  })

  it('leaves the evidence card with the metric rows only', async () => {
    setup(TRUST, ANNUAL)
    const card = await screen.findByRole('region', { name: /Variant A vs control/ })
    expect(within(card).queryByText('12-month GP impact')).not.toBeInTheDocument()
    expect(within(card).queryByText(/Control: €10\.00 over 28 days/)).not.toBeInTheDocument()
    expect(within(card).getByText('GP per customer (primary)')).toBeInTheDocument()
  })

  it('adds the true 12-month effect to the ground truth', async () => {
    setup(TRUST, ANNUAL)
    await userEvent.setup().click(await screen.findByRole('button', { name: /ground truth/i }))
    expect(screen.getByText('True 12-month effect')).toBeInTheDocument()
    expect(screen.getByText('+€10.50')).toBeInTheDocument()
    expect(screen.getByText('+€4.00 to +€12.00')).toBeInTheDocument()
  })
})

describe('ExperimentReadout price response', () => {
  it('shows each variant\'s price change and elasticity, and the best price', async () => {
    priceResponse = PRICE
    setup(TRUST)
    expect(await screen.findByText('Price response')).toBeInTheDocument()
    expect(screen.getByText('+13.1%')).toBeInTheDocument()
    expect(screen.getByText('−1.14')).toBeInTheDocument()
    expect(screen.getByText(/GP peaks at a price change of \+21\.7% \[\+14\.7%, \+45\.3%\]/)).toBeInTheDocument()
    expect(screen.getByText(/over the test.s days/)).toBeInTheDocument()
  })

  it('says when the best price lies beyond the tested range', async () => {
    priceResponse = { ...PRICE, curve: { ...PRICE.curve!, best_x: null, best_ci: null, in_range: false } }
    setup(TRUST)
    expect(await screen.findByText(/best price lies beyond the tested range/)).toBeInTheDocument()
  })

  it('has no curve with one variant', async () => {
    priceResponse = { ...PRICE, curve: null }
    setup(TRUST)
    expect(await screen.findByText('Price response')).toBeInTheDocument()
    expect(screen.queryByText(/GP peaks/)).not.toBeInTheDocument()
    expect(screen.getByText(/two or more variants/)).toBeInTheDocument()
  })

  it('shows the true best price with the ground truth, marking the edge of the simulated range', async () => {
    priceResponse = PRICE
    setup(TRUST)
    await userEvent.setup().click(await screen.findByRole('button', { name: /ground truth/i }))
    expect(screen.getByText(/True best price change: \+30\.0% or more/)).toBeInTheDocument()
  })

  it('compares the true best price over the test with the one over 12 months', async () => {
    priceResponse = PRICE
    annualCurve = { true_curve_annual: [{ x: -0.3, gp_rel: -0.2 }, { x: -0.05, gp_rel: 0.01 }, { x: 0, gp_rel: 0 }, { x: 0.3, gp_rel: -0.4 }], true_best_x_annual: -0.05 }
    setup(TRUST)
    expect(screen.queryByText(/over 12 months/)).not.toBeInTheDocument()
    await userEvent.setup().click(await screen.findByRole('button', { name: /ground truth/i }))
    expect(screen.getByText(/True best price change: \+30\.0% or more over the test's 28 days, −5\.0% over 12 months/)).toBeInTheDocument()
    annualCurve = {}
  })

  it('leaves out the 12-month best price for a readout stored before it', async () => {
    priceResponse = PRICE
    annualCurve = {}
    setup(TRUST)
    await userEvent.setup().click(await screen.findByRole('button', { name: /ground truth/i }))
    expect(screen.getByText(/True best price change: \+30\.0% or more/)).toBeInTheDocument()
    expect(screen.queryByText(/over 12 months/)).not.toBeInTheDocument()
  })

  it('is hidden for a readout stored before it', async () => {
    priceResponse = undefined
    setup(TRUST)
    expect(await screen.findByRole('region', { name: 'Result' })).toBeInTheDocument()
    expect(screen.queryByText('Price response')).not.toBeInTheDocument()
  })
})

describe('ExperimentReadout story', () => {
  it('groups the sections into six chapters, in order', async () => {
    priceResponse = PRICE
    setup(TRUST, ANNUAL)
    await screen.findByRole('region', { name: 'Result' })
    const labels = ['1 · The answer', '2 · What we tested', '3 · The evidence', '4 · What it means', '5 · Digging deeper (exploratory)', '6 · Check against reality']
    const nodes = labels.map((l) => screen.getByText(l))
    for (let i = 1; i < nodes.length; i++) expect(nodes[i - 1].compareDocumentPosition(nodes[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const order = [
      screen.getByRole('region', { name: 'Result' }),
      screen.getByRole('button', { name: 'What was planned' }),
      screen.getByRole('button', { name: 'Trust checks' }),
      screen.getByRole('region', { name: /Variant A vs control/ }),
      screen.getByRole('region', { name: 'Daily, per customer in each arm' }),
      screen.getByRole('region', { name: '12-month impact' }),
      screen.getByRole('region', { name: 'Price response' }),
      screen.getByRole('region', { name: 'By corridor' }),
      screen.getByRole('region', { name: 'Before and after' }),
      screen.getByRole('region', { name: 'Ground truth' }),
    ]
    for (let i = 1; i < order.length; i++) expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    priceResponse = undefined
  })

  it('describes every section and explains it on demand, with a link to the guide', async () => {
    setup(TRUST)
    const result = await screen.findByRole('region', { name: 'Result' })
    expect(within(result).getByText(/the verdict from the pre-registered rule/)).toBeInTheDocument()
    const help = within(result).getByRole('button', { name: 'How to read this' })
    expect(help).toHaveAttribute('aria-expanded', 'false')
    await userEvent.setup().click(help)
    expect(within(result).getByText('Key ideas')).toBeInTheDocument()
    expect(within(result).getByText('Verdict')).toBeInTheDocument()
    expect(within(result).getByRole('link', { name: 'More in the experiment guide' })).toHaveAttribute('href', '/guide#read-result')
  })

  it('shows a folded section\'s description and helper without opening it', async () => {
    setup(TRUST)
    await screen.findByRole('button', { name: 'Trust checks' })
    expect(screen.getByText(/Two checks that the test ran as planned/)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'How to read this' }).length).toBeGreaterThanOrEqual(8)
  })
})

