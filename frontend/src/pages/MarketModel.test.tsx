import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/client'
import type { MarketParams, MarketState } from '../api/types'
import MarketModel from './MarketModel'

vi.mock('../api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('../api/client')>()
  return { ...real, api: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() } }
})

const DEFAULTS: MarketParams = {
  history_weight: 0.8, price_weight: 1, churn_weight: 4, baseline_churn_daily: 0.0015, loss_aversion: 0.5, noise_sd: 0.25,
  weekday_factors: [1, 1, 1, 1.05, 1.25, 0.85, 0.7], payday_factor: 1.3, december_factor: 1.25,
}
const STATE: MarketState = { version: 1, params: DEFAULTS, defaults: DEFAULTS, history: [{ version: 1, created_at: '2026-12-04T09:00:00' }] }

function setup() {
  vi.mocked(api.get).mockResolvedValue(STATE)
  vi.mocked(api.put).mockImplementation(async (_p, body) => ({ ...STATE, version: 2, params: body as MarketParams }))
  vi.mocked(api.post).mockResolvedValue({ customers: 50000, transfers: 886793, seconds: 3.6 })
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MarketModel />
    </QueryClientProvider>,
  )
}

describe('MarketModel', () => {
  beforeEach(() => vi.clearAllMocks())

  it('saves edited params as a new version', async () => {
    setup()
    const user = userEvent.setup()
    const churn = await screen.findByLabelText('Price effect on churn')
    await user.clear(churn)
    await user.type(churn, '2')
    await user.click(screen.getByRole('button', { name: 'Save as new version' }))
    expect(api.put).toHaveBeenCalledWith('/api/market-params', { ...DEFAULTS, churn_weight: 2 })
    expect(await screen.findByText(/Saved as version 2/)).toBeInTheDocument()
  })

  it('asks before regenerating, then regenerates', async () => {
    setup()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Regenerate data…' }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('This deletes all experiments. Segment definitions are kept.')
    expect(api.post).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Delete experiments and regenerate' }))
    expect(api.post).toHaveBeenCalledWith('/api/admin/regenerate', { seed: 42, n_customers: 50000 })
    expect(await screen.findByText(/886,793 transfers/)).toBeInTheDocument()
  })

  it('cancel closes the dialog without regenerating', async () => {
    setup()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Regenerate data…' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(api.post).not.toHaveBeenCalled()
  })
})
