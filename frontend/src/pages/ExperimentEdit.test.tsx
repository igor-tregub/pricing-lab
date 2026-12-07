import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/client'
import type { PowerSuggestion, PriceRow, Segment } from '../api/types'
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
})
