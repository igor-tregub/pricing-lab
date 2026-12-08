import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useParams } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { api } from '../api/client'
import type { ExperimentSummary } from '../api/types'
import Experiments from './Experiments'

vi.mock('../api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('../api/client')>()
  return { ...real, api: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() } }
})

const LIST: ExperimentSummary[] = [
  {
    experiment_id: 5, name: 'High-margin corridors, FX +3%', status: 'completed', segment_names: ['High-margin corridors'],
    variants: ['A'], duration_days: 56, verdicts: { A: 'unclear' }, created_at: '2026-12-08T08:00:00', run_at: '2026-12-08T08:05:00',
  },
]

function Editing() {
  return <h1>Editing {useParams().id}</h1>
}

describe('Experiments', () => {
  it('duplicates a row and opens the copy to change and run', async () => {
    vi.mocked(api.get).mockResolvedValue(LIST)
    vi.mocked(api.post).mockResolvedValue({ experiment_id: 6, status: 'draft' })
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={['/experiments']}>
          <Routes>
            <Route path="/experiments" element={<Experiments />} />
            <Route path="/experiments/:id/edit" element={<Editing />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Duplicate High-margin corridors, FX +3%' }))
    expect(api.post).toHaveBeenCalledWith('/api/experiments/5/duplicate', {})
    expect(await screen.findByRole('heading', { name: 'Editing 6' })).toBeInTheDocument()
  })
})
