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
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MarketModel />
    </QueryClientProvider>,
  )
}

describe('MarketModel', () => {
  beforeEach(() => vi.clearAllMocks())

  it('cannot save until something changes, whatever order the server sends the params in', async () => {
    const { december_factor, payday_factor, ...rest } = DEFAULTS
    vi.mocked(api.get).mockResolvedValue({ ...STATE, params: { december_factor, payday_factor, ...rest } })
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MarketModel />
      </QueryClientProvider>,
    )
    const user = userEvent.setup()
    const churn = await screen.findByLabelText('Price effect on churn')
    const save = screen.getByRole('button', { name: 'Save as new version' })
    expect(save).toBeDisabled()
    await user.clear(churn)
    await user.type(churn, '2')
    expect(save).toBeEnabled()
    await user.clear(churn)
    await user.type(churn, '4')
    expect(save).toBeDisabled()
  })

  it('does not offer to regenerate data (it has its own page)', async () => {
    setup()
    await screen.findByLabelText('Price effect on churn')
    expect(screen.queryByRole('button', { name: /Regenerate/ })).not.toBeInTheDocument()
  })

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
})
