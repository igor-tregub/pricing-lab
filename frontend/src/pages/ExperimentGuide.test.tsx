import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/client'
import type { ExperimentSummary } from '../api/types'
import App from '../App'
import { GLOSSARY, SECTIONS } from '../content/experimentHelp'

vi.mock('../api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('../api/client')>()
  return { ...real, api: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() } }
})

const summary = (id: number, status: ExperimentSummary['status']): ExperimentSummary => ({
  experiment_id: id, name: `Test ${id}`, status, segment_names: ['UK'], variants: ['A'], duration_days: 28,
  verdicts: status === 'completed' ? { A: 'hold' } : {}, created_at: '2026-12-01T00:00:00', run_at: status === 'completed' ? '2026-12-02T00:00:00' : null,
})

function setup(list: ExperimentSummary[], path = '/guide') {
  vi.mocked(api.get).mockImplementation(async (path: string) => {
    if (path === '/api/experiments') return list
    throw new Error(`unexpected GET ${path}`)
  })
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('ExperimentGuide', () => {
  beforeEach(() => vi.clearAllMocks())

  it('sits in the menu footer, beside the style guide', async () => {
    setup([])
    const links = within(screen.getByRole('navigation', { name: 'Main' })).getAllByRole('link').map((l) => l.textContent)
    expect(links.indexOf('Style guide')).toBe(links.indexOf('Experiment guide') + 1)
    expect(await screen.findByRole('heading', { name: 'Experiment guide', level: 1 })).toBeInTheDocument()
  })

  it('walks through the steps with links to each screen', async () => {
    setup([])
    const steps = await screen.findByRole('region', { name: '1. The steps' })
    const hrefs = within(steps).getAllByRole('link').map((l) => l.getAttribute('href'))
    expect(hrefs).toEqual(expect.arrayContaining(['/segments', '/clustering', '/experiments/new', '/experiments']))
  })

  it('defines every glossary term, each with its own anchor', async () => {
    setup([])
    const concepts = await screen.findByRole('region', { name: '2. Main concepts' })
    for (const [id, g] of Object.entries(GLOSSARY)) {
      const term = within(concepts).getByText(g.term, { selector: 'dt' })
      expect(term.closest('[id]')).toHaveAttribute('id', `term-${id}`)
    }
  })

  it('explains how to read each section of a readout', async () => {
    setup([])
    const reading = await screen.findByRole('region', { name: '3. How to read results' })
    for (const [id, s] of Object.entries(SECTIONS)) {
      expect(within(reading).getByText(s.description)).toBeInTheDocument()
      expect(reading.querySelector(`#read-${id}`)).not.toBeNull()
    }
    expect(within(reading).getByText('1 · The answer')).toBeInTheDocument()
  })

  it('links to the latest completed readout', async () => {
    setup([summary(5, 'draft'), summary(4, 'completed'), summary(2, 'completed')])
    expect(await screen.findByRole('link', { name: /Open the latest readout/ })).toHaveAttribute('href', '/experiments/4')
  })

  it('says when there is no readout to open yet', async () => {
    setup([summary(5, 'draft')])
    expect(await screen.findByText(/No experiment has run yet/)).toBeInTheDocument()
  })

  it('shows live examples of verdicts and intervals', async () => {
    setup([])
    await screen.findByRole('region', { name: '3. How to read results' })
    for (const v of ['Scale', 'Hold', 'Stop', 'Unclear']) expect(screen.getAllByText(v).length).toBeGreaterThan(0)
    expect(screen.getByText('Clearly up')).toBeInTheDocument()
    expect(screen.getByText('Includes 0: direction unknown')).toBeInTheDocument()
    expect(screen.getByText('Clearly down')).toBeInTheDocument()
  })

  it('scrolls to the section a helper links to', async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    setup([], '/guide#read-evidence')
    await screen.findByRole('region', { name: '3. How to read results' })
    expect(scroll).toHaveBeenCalled()
    expect(scroll.mock.instances[0]).toHaveAttribute('id', 'read-evidence')
  })
})
