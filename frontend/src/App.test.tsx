import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { api } from './api/client'
import App from './App'

vi.mock('./api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('./api/client')>()
  return { ...real, api: { get: vi.fn(async () => []), put: vi.fn(), post: vi.fn(), delete: vi.fn() } }
})

function setup(path: string) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('side panel', () => {
  it('groups the pages into Experiment and Data, Experiment first', () => {
    setup('/guide')
    const nav = screen.getByRole('navigation', { name: 'Main' })
    const groups = within(nav).getAllByRole('group')
    expect(groups.map((g) => g.getAttribute('aria-label') ?? within(g).getByText(/^(Experiment|Data)$/).textContent)).toEqual(['Experiment', 'Data'])
    const names = (name: string) =>
      within(within(nav).getByRole('group', { name })).getAllByRole('link').map((l) => l.textContent)
    expect(names('Experiment')).toEqual(['Segments', 'Clustering', 'Experiments', 'Experiment guide', 'Market model'])
    expect(names('Data')).toEqual(['Customers', 'Transfers', 'Pricing'])
    expect(within(nav).getByRole('link', { name: 'Style guide' })).toBeInTheDocument()
  })

  it('opens on Experiments', async () => {
    setup('/')
    expect(await screen.findByRole('heading', { name: 'Experiments', level: 1 })).toBeInTheDocument()
    expect(api.get).toHaveBeenCalledWith('/api/experiments')
  })
})
