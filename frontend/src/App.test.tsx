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
  it('groups the pages by job: Test, Configure, Data; the guides sit in the footer', () => {
    setup('/guide')
    const nav = screen.getByRole('navigation', { name: 'Main' })
    const groups = within(nav).getAllByRole('group')
    expect(groups.map((g) => g.getAttribute('aria-label'))).toEqual(['Test', 'Configure', 'Data'])
    const names = (name: string) =>
      within(within(nav).getByRole('group', { name })).getAllByRole('link').map((l) => l.textContent)
    expect(names('Test')).toEqual(['Segments', 'Clustering', 'Experiments'])
    expect(names('Configure')).toEqual(['Pricing', 'Market model'])
    expect(names('Data')).toEqual(['Customers', 'Transfers', 'Regenerate data'])
    const links = within(nav).getAllByRole('link').map((l) => l.textContent)
    expect(links.slice(-2)).toEqual(['Experiment guide', 'Style guide'])
  })

  it('gives every menu item an icon and no group header one, so headers read as labels', () => {
    setup('/guide')
    const nav = screen.getByRole('navigation', { name: 'Main' })
    for (const link of within(nav).getAllByRole('link').filter((l) => l.textContent !== 'Style guide')) {
      const icon = link.querySelector('svg')
      expect(icon, link.textContent ?? '').not.toBeNull()
      expect(icon).toHaveAttribute('aria-hidden', 'true')
    }
    for (const group of within(nav).getAllByRole('group')) {
      expect(group.firstElementChild?.querySelector('svg')).toBeNull()
    }
  })

  it('has a page for regenerating the data', async () => {
    setup('/regenerate')
    expect(await screen.findByRole('heading', { name: 'Regenerate data', level: 1 })).toBeInTheDocument()
  })

  it('opens on Experiments', async () => {
    setup('/')
    expect(await screen.findByRole('heading', { name: 'Experiments', level: 1 })).toBeInTheDocument()
    expect(api.get).toHaveBeenCalledWith('/api/experiments')
  })
})
