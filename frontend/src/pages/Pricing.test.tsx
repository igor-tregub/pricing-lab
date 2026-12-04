import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError } from '../api/client'
import type { PriceRow } from '../api/types'
import Pricing from './Pricing'

vi.mock('../api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('../api/client')>()
  return { ...real, api: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() } }
})

const ROWS: PriceRow[] = [
  {
    corridor_id: 'UK-PL', fee_eur: 0.99, fx_margin_bps: 45, cost_fixed_eur: 0.25, cost_bps: 15,
    gp_at_reference: { '50': 0.89, '200': 1.34, '1000': 3.74, '5000': 15.74 },
  },
  {
    corridor_id: 'UK-NG', fee_eur: 2.99, fx_margin_bps: 180, cost_fixed_eur: 1.2, cost_bps: 80,
    gp_at_reference: { '50': 2.29, '200': 3.79, '1000': 11.79, '5000': 51.79 },
  },
]

function rowFor(label: string): HTMLElement {
  const row = screen.getAllByRole('row').find((r) => r.textContent?.includes(label))
  if (!row) throw new Error(`no row for ${label}`)
  return row
}

describe('Pricing page', () => {
  beforeEach(() => {
    vi.mocked(api.get).mockResolvedValue(ROWS)
    vi.mocked(api.put).mockRejectedValue(
      new ApiError(422, {
        issues: [{ corridor_id: 'UK-NG', field: 'margin', message: 'negative margin at €50' }],
      }),
    )
  })

  it('shows a 422 issue inline in the matching corridor row only', async () => {
    const user = userEvent.setup()
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <Pricing />
      </QueryClientProvider>,
    )

    const fee = await screen.findByLabelText('UK→NG fee')
    await user.clear(fee)
    await user.type(fee, '0')
    const fx = screen.getByLabelText('UK→NG FX margin')
    await user.clear(fx)
    await user.type(fx, '10')
    await user.click(screen.getByRole('button', { name: 'Save prices' }))

    expect(await within(rowFor('UK→NG')).findByText('negative margin at €50')).toBeInTheDocument()
    expect(within(rowFor('UK→PL')).queryByText(/negative margin/)).not.toBeInTheDocument()
    expect(api.put).toHaveBeenCalledWith('/api/prices', [{ corridor_id: 'UK-NG', fee_eur: 0, fx_margin_bps: 10 }])
  })
})
