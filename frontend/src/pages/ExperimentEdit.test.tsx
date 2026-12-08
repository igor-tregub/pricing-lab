import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/client'
import type { Experiment, ExperimentSpec, PowerSuggestion, PriceRow, Segment } from '../api/types'
import ExperimentEdit from './ExperimentEdit'

vi.mock('../api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('../api/client')>()
  return { ...real, api: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() } }
})

const SEGMENTS: Segment[] = [
  {
    segment_id: 1, name: 'UK all', rules: [{ attribute: 'send_country', op: 'eq', value: 'UK' }], source: 'rules',
    source_meta: null, member_count: 28000, created_at: '2026-12-01T00:00:00', updated_at: '2026-12-01T00:00:00',
  },
  {
    segment_id: 2, name: 'UK to PL', rules: [{ attribute: 'corridor_id', op: 'eq', value: 'UK-PL' }], source: 'rules',
    source_meta: null, member_count: 8000, created_at: '2026-12-01T00:00:00', updated_at: '2026-12-01T00:00:00',
  },
]
// Members per corridor of the chosen segments (POST /api/segments/corridors): UK-PL only.
const CORRIDORS = { 'UK-PL': 28000 }
const PRICES: PriceRow[] = [
  {
    corridor_id: 'UK-PL', fee_eur: 0.99, fx_margin_bps: 45, cost_fixed_eur: 0.25, cost_bps: 15,
    gp_at_reference: { '50': 0.89, '200': 1.34, '1000': 3.74, '5000': 15.74 },
  },
  {
    corridor_id: 'DE-RO', fee_eur: 0.99, fx_margin_bps: 55, cost_fixed_eur: 0.3, cost_bps: 20,
    gp_at_reference: { '50': 0.87, '200': 1.39, '1000': 4.19, '5000': 18.19 },
  },
]
const POWER: PowerSuggestion = {
  duration_days: 28, required_per_arm: 9000, available_per_arm: 14000, baseline_gp_per_customer: 5, sd: 12, underpowered: false,
  rho: 0.6, variance_reduction: 0.36, sd_cuped: 9.6, duration_days_plain: 42, required_per_arm_plain: 14063,
}

function setup(issues: { field: string; message: string; severity: 'error' | 'warning' }[]) {
  vi.mocked(api.get).mockImplementation(async (path: string) => {
    if (path === '/api/segments') return SEGMENTS
    if (path === '/api/prices') return PRICES
    throw new Error(`unexpected GET ${path}`)
  })
  vi.mocked(api.post).mockImplementation(async (path: string) => {
    if (path === '/api/experiments/power') return POWER
    if (path === '/api/segments/corridors') return CORRIDORS
    if (path === '/api/experiments/validate') return { issues: issues.map((i) => ({ corridor_id: '', ...i })) }
    throw new Error(`unexpected POST ${path}`)
  })
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/experiments/new']}>
        <Routes>
          <Route path="/experiments/new" element={<ExperimentEdit />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('ExperimentEdit', () => {
  beforeEach(() => vi.clearAllMocks())

  it('warns "Underpowered" when the duration is below the power suggestion', async () => {
    setup([])
    const user = userEvent.setup()
    await user.click(await screen.findByRole('checkbox', { name: /^UK all/ }))
    await user.type(screen.getByLabelText('Minimum detectable effect'), '5')
    expect(await screen.findByText(/Suggested: 28 days/)).toBeInTheDocument()
    expect(screen.queryByText('Underpowered.')).not.toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Duration'), '21')
    expect(await screen.findByText('Underpowered.')).toBeInTheDocument()
  })

  it('shows the CUPED plan next to the plain one', async () => {
    setup([])
    const user = userEvent.setup()
    await user.click(await screen.findByRole('checkbox', { name: /^UK all/ }))
    await user.type(screen.getByLabelText('Minimum detectable effect'), '5')
    expect(await screen.findByText(/Suggested: 28 days with CUPED \(variance −36%\)/)).toBeInTheDocument()
    expect(screen.getByText(/Without CUPED: 42 days/)).toBeInTheDocument()
  })

  it('prices only the corridors the chosen segments send on', async () => {
    setup([])
    const user = userEvent.setup()
    expect(await screen.findByLabelText('A DE→RO fee')).toBeInTheDocument() // no segment yet: every corridor
    await user.click(await screen.findByRole('checkbox', { name: /^UK all/ }))
    await waitFor(() => expect(screen.queryByLabelText('A DE→RO fee')).not.toBeInTheDocument())
    expect(screen.getByLabelText('A UK→PL fee')).toBeInTheDocument()
    expect(screen.getByText(/1 corridor has no customers in these segments/)).toBeInTheDocument()
  })

  it('counts the union of overlapping segments once', async () => {
    setup([])
    const user = userEvent.setup()
    await user.click(await screen.findByRole('checkbox', { name: /^UK all/ }))
    await user.click(screen.getByRole('checkbox', { name: /^UK to PL/ }))
    expect(await screen.findByText('28,000 customers in the union, each counted once.')).toBeInTheDocument()
  })

  it('leaves price cells empty until typed, and shows the new price beside them', async () => {
    setup([])
    const user = userEvent.setup()
    const fee = await screen.findByLabelText('A UK→PL fee')
    expect(fee).toHaveValue('')
    expect(fee).not.toHaveAttribute('placeholder')
    await user.type(screen.getByLabelText('A bulk fee change'), '0.1')
    expect(fee).toHaveValue('')
    expect(screen.getAllByText('€1.09')[0]).toBeInTheDocument()
  })

  it('takes a bulk change as a percentage, and previews it rounded', async () => {
    setup([])
    const user = userEvent.setup()
    await screen.findByLabelText('A UK→PL fee')
    const fxUnit = screen.getByRole('radiogroup', { name: 'A bulk FX unit' })
    expect(within(fxUnit).getByRole('radio', { name: 'bps' })).toBeChecked()
    await user.type(screen.getByLabelText('A bulk FX change'), '5')
    await user.click(within(fxUnit).getByRole('radio', { name: '%' }))
    expect(screen.getByLabelText('A bulk FX change')).toHaveValue('') // switching clears the value

    await user.type(screen.getByLabelText('A bulk FX change'), '10')
    expect(screen.getByText('50 bps')).toBeInTheDocument() // 45 bps + 10% = 49.5, half up

    await user.click(within(screen.getByRole('radiogroup', { name: 'A bulk fee unit' })).getByRole('radio', { name: '%' }))
    await user.type(screen.getByLabelText('A bulk fee change'), '2.5')
    expect(screen.getAllByText('€1.01')[0]).toBeInTheDocument() // €0.99 + 2.5% = 101.475 cents
  })

  it('shows no errors on a blank form', async () => {
    setup([])
    expect(await screen.findByLabelText('Name')).toBeInTheDocument()
    expect(screen.queryByText(/to fix/)).not.toBeInTheDocument()
    expect(screen.queryByText('Give the experiment a name.')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Run experiment' })).toBeEnabled()
  })

  it('shows a field\'s error once the user leaves it', async () => {
    setup([])
    const user = userEvent.setup()
    await user.click(await screen.findByLabelText('Name'))
    await user.tab()
    expect(screen.getByLabelText('Name')).toHaveAccessibleDescription('Give the experiment a name.')
    expect(screen.queryByText('Pick at least one segment.')).not.toBeInTheDocument()
  })

  it('shows every error when Run is pressed, and says how many to fix', async () => {
    setup([{ field: 'prereg.hypothesis', message: 'Write the hypothesis (at least 20 characters).', severity: 'error' }])
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Name'), 'UK FX +15')
    await user.click(await screen.findByRole('checkbox', { name: /^UK all/ }))
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/api/experiments/validate', expect.anything()))
    expect(screen.queryByText('Write the hypothesis (at least 20 characters).')).not.toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 50)) // let the validation answer land
    await user.click(screen.getByRole('button', { name: 'Run experiment' }))
    expect((await screen.findAllByText('Write the hypothesis (at least 20 characters).')).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Run experiment' })).toBeDisabled()
    expect(screen.getByRole('link', { name: '1 to fix' })).toHaveAttribute('href', '#checks')
    expect(api.post).not.toHaveBeenCalledWith('/api/experiments', expect.anything())
  })

  it('states Scale with its guardrail condition', async () => {
    setup([])
    expect(await screen.findByText(/every guardrail is shown to stay within its limit/)).toBeInTheDocument()
  })

  it('enables Run when validation has only warnings', async () => {
    setup([{ field: 'variants.A', message: 'A charges the same as control on every targeted corridor.', severity: 'warning' }])
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Name'), 'UK FX +15')
    await user.click(await screen.findByRole('checkbox', { name: /^UK all/ }))
    expect(await screen.findByText(/charges the same as control/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Run experiment' })).toBeEnabled()
  })

  it('opens a saved % change with the % unit selected', async () => {
    const spec: ExperimentSpec = {
      name: 'UK fee +10%', segment_ids: [1], eligible_share: 1, control_share: 0.5, duration_days: 28, seed: 42,
      variants: [{ name: 'A', share: 0.5, overrides: [{ corridor_id: null, fee_delta_pct: 10 }] }],
      prereg: { hypothesis: 'A ten per cent higher fee lifts GP.', primary_metric: 'gp_per_customer', guardrails: [], decision_rule: { mde_rel: 0.03, max_churn_increase_pp: 0.5, max_send_rate_drop_rel: 0.05 } },
    }
    vi.mocked(api.get).mockImplementation(async (path: string) => {
      if (path === '/api/segments') return SEGMENTS
      if (path === '/api/prices') return PRICES
      if (path === '/api/experiments/9') return { experiment_id: 9, name: spec.name, status: 'draft', spec } as unknown as Experiment
      throw new Error(`unexpected GET ${path}`)
    })
    vi.mocked(api.post).mockImplementation(async (path: string) => {
      if (path === '/api/experiments/power') return POWER
      if (path === '/api/experiments/validate') return { issues: [] }
      if (path === '/api/segments/corridors') return CORRIDORS
      throw new Error(`unexpected POST ${path}`)
    })
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={['/experiments/9/edit']}>
          <Routes>
            <Route path="/experiments/:id/edit" element={<ExperimentEdit />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    expect(await screen.findByDisplayValue('UK fee +10%')).toBeInTheDocument()
    expect(screen.getByLabelText('A bulk fee change')).toHaveValue('10')
    expect(within(screen.getByRole('radiogroup', { name: 'A bulk fee unit' })).getByRole('radio', { name: '%' })).toBeChecked()
    expect(within(screen.getByRole('radiogroup', { name: 'A bulk FX unit' })).getByRole('radio', { name: 'bps' })).toBeChecked()
    expect(screen.getAllByText('€1.09')[0]).toBeInTheDocument() // €0.99 + 10% = 108.9 cents
  })

  it('runs an existing draft and lands on its readout, not back on the cached draft', async () => {
    // A copy made by Duplicate: a saved draft opened in the editor, then run within the cache's 30 s.
    const spec: ExperimentSpec = {
      name: 'Copy of UK test', segment_ids: [1], eligible_share: 1, control_share: 0.5, duration_days: 28, seed: 42,
      variants: [{ name: 'A', share: 0.5, overrides: [{ corridor_id: null, fx_delta_bps: 5 }] }],
      prereg: { hypothesis: 'Five more bps lifts GP per customer.', primary_metric: 'gp_per_customer', guardrails: ['churn'], decision_rule: { mde_rel: 0.03, max_churn_increase_pp: 0.5, max_send_rate_drop_rel: 0.05 } },
    }
    let ran = false
    const exp = (): Experiment => ({
      experiment_id: 9, name: spec.name, status: ran ? 'completed' : 'draft', spec, market_params_version: ran ? 1 : null,
      market_params: null, readout: null, created_at: '2026-12-08T09:00:00', run_at: ran ? '2026-12-08T09:01:00' : null,
    } as unknown as Experiment)
    vi.mocked(api.get).mockImplementation(async (path: string) => {
      if (path === '/api/segments') return SEGMENTS
      if (path === '/api/prices') return PRICES
      if (path === '/api/experiments/9') return exp()
      throw new Error(`unexpected GET ${path}`)
    })
    vi.mocked(api.post).mockImplementation(async (path: string) => {
      if (path === '/api/experiments/power') return POWER
      if (path === '/api/experiments/validate') return { issues: [] }
      if (path === '/api/segments/corridors') return CORRIDORS
      if (path === '/api/experiments/9/run') {
        ran = true
        return {}
      }
      throw new Error(`unexpected POST ${path}`)
    })
    vi.mocked(api.put).mockResolvedValue(exp())
    // Stands in for the readout page: it reads the same query and, like it, sends a draft back to the editor.
    function Readout() {
      const { id } = useParams()
      const q = useQuery({ queryKey: ['experiment', id], queryFn: () => api.get<Experiment>(`/api/experiments/${id}`) })
      if (!q.data) return null
      return q.data.status === 'draft' ? <h1>Back in the editor by mistake</h1> : <h1>Readout of {q.data.name}</h1>
    }
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 } } })}>
        <MemoryRouter initialEntries={['/experiments/9/edit']}>
          <Routes>
            <Route path="/experiments/:id/edit" element={<ExperimentEdit key="edit" />} />
            <Route path="/experiments/:id" element={<Readout />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    const user = userEvent.setup()
    expect(await screen.findByDisplayValue('Copy of UK test')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Run experiment' }))
    expect(await screen.findByRole('heading', { name: 'Readout of Copy of UK test' })).toBeInTheDocument()
  })
})
