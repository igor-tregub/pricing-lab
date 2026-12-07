import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/client'
import RegenerateData from './RegenerateData'

vi.mock('../api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('../api/client')>()
  return { ...real, api: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() } }
})

function setup() {
  vi.mocked(api.post).mockResolvedValue({ customers: 50000, transfers: 886793, seconds: 3.6 })
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RegenerateData />
    </QueryClientProvider>,
  )
}

describe('RegenerateData', () => {
  beforeEach(() => vi.clearAllMocks())

  it('says what it deletes before the button', () => {
    setup()
    expect(screen.getByRole('heading', { name: 'Regenerate data', level: 1 })).toBeInTheDocument()
    expect(screen.getByText(/deletes every experiment/)).toBeInTheDocument()
  })

  it('asks before regenerating, then regenerates', async () => {
    setup()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Regenerate data…' }))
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
    await user.click(screen.getByRole('button', { name: 'Regenerate data…' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(api.post).not.toHaveBeenCalled()
  })
})
