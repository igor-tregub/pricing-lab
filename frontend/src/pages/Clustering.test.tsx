import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/client'
import type { Attributes, ClusterAttribute, ClusterRun, ElbowPoint } from '../api/types'
import Clustering from './Clustering'

vi.mock('../api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('../api/client')>()
  return { ...real, api: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() } }
})

const ATTRS: Attributes = {
  avg_amount_eur: { type: 'number', label: 'Average amount (€)', options: null },
  freq_per_month: { type: 'number', label: 'Transfers per month', options: null },
  gender: { type: 'category', label: 'Gender', options: ['F', 'M', 'X'] },
}
const CLUSTER_ATTRS: ClusterAttribute[] = [
  { name: 'avg_amount_eur', group: 'behaviour', kind: 'number' },
  { name: 'freq_per_month', group: 'behaviour', kind: 'number' },
  { name: 'gender', group: 'demographics', kind: 'category' },
]
const ALL = ['avg_amount_eur', 'freq_per_month', 'gender']
const ELBOW: ElbowPoint[] = [2, 3, 4].map((k) => ({ k, cost: 100 / k }))
const profile = (cluster: number) => ({
  cluster, size: 500, share: 0.5, avg_amount_eur: 300, freq_per_month: 2, days_since_last: 10, gp_90d_eur: 12,
  top_corridors: [['UK-PL', 0.6]] as [string, number][], top_nationality: 'PL', gender_mix: { F: 0.5, M: 0.5 },
})
const RUN: ClusterRun = {
  run_id: 'r1',
  k: 2,
  seed: 42,
  attributes: ALL,
  algorithm: 'k-prototypes',
  profiles: [profile(0), profile(1)],
  projection: [{ x: 0, y: 0, cluster: 0 }, { x: 1, y: 1, cluster: 1 }],
  proposed: [
    { cluster: 0, rules: [{ attribute: 'freq_per_month', op: 'lte', value: 3 }], precision: 0.81, recall: 0.7, member_count: 480 },
    { cluster: 1, rules: [{ attribute: 'avg_amount_eur', op: 'gt', value: 1000 }], precision: 0.92, recall: 0.88, member_count: 470 },
  ],
}

describe('Clustering', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.get).mockImplementation(async (path: string) => (path === '/api/clustering/attributes' ? CLUSTER_ATTRS : ATTRS))
    vi.mocked(api.post).mockImplementation(async (path: string) => {
      if (path === '/api/clustering/elbow') return ELBOW
      if (path === '/api/clustering/run') return RUN
      if (path === '/api/clustering/r1/save') return { segment_id: 7, name: 'High senders', source: 'cluster' }
      throw new Error(`unexpected POST ${path}`)
    })
  })

  function renderPage() {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>
          <Clustering />
        </MemoryRouter>
      </QueryClientProvider>,
    )
    return userEvent.setup()
  }

  async function tickAll(user: ReturnType<typeof userEvent.setup>) {
    for (const name of ['Average amount (€)', 'Transfers per month', 'Gender']) await user.click(await screen.findByLabelText(name))
  }

  it('starts with no attribute selected and nothing to run', async () => {
    renderPage()
    for (const name of ['Average amount (€)', 'Transfers per month', 'Gender']) expect(await screen.findByLabelText(name)).not.toBeChecked()
    expect(screen.getByRole('button', { name: 'Run clustering' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Show elbow chart' })).toBeDisabled()
    expect(screen.getByText('Select at least one attribute.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'All' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Behaviour only' })).not.toBeInTheDocument()
  })

  it('computes the elbow only on request, for the selected attributes', async () => {
    const user = renderPage()
    const button = await screen.findByRole('button', { name: 'Show elbow chart' })
    expect(api.post).not.toHaveBeenCalled()

    await user.click(await screen.findByLabelText('Gender'))
    expect(button).toBeEnabled()
    await user.click(button)
    expect(api.post).toHaveBeenCalledWith('/api/clustering/elbow', { attributes: ['gender'] })
    expect(await screen.findByRole('img', { name: /elbow chart/i })).toBeInTheDocument()

    await user.click(screen.getByLabelText('Transfers per month'))
    expect(screen.queryByRole('img', { name: /elbow chart/i })).not.toBeInTheDocument()
  })

  it('runs on the selected attributes, names the algorithm and clears when the selection changes', async () => {
    const user = renderPage()
    await tickAll(user)
    await user.click(screen.getByRole('button', { name: 'Run clustering' }))
    expect(api.post).toHaveBeenCalledWith('/api/clustering/run', { k: 4, attributes: ALL })
    expect(await screen.findByText(/k-prototypes on 3 attributes/)).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Cluster 1' })).toBeInTheDocument()

    await user.click(screen.getByLabelText('Average amount (€)'))
    expect(screen.queryByRole('region', { name: 'Cluster 1' })).not.toBeInTheDocument()
  })

  it('needs at least one attribute again after unticking them all', async () => {
    const user = renderPage()
    await tickAll(user)
    expect(screen.getByRole('button', { name: 'Run clustering' })).toBeEnabled()
    await tickAll(user)
    expect(screen.getByRole('button', { name: 'Run clustering' })).toBeDisabled()
    expect(screen.getByText('Select at least one attribute.')).toBeInTheDocument()
  })

  it('shows precision on each card and saves the cluster as a segment', async () => {
    const user = renderPage()
    await tickAll(user)
    await user.selectOptions(await screen.findByLabelText('Number of clusters (k)'), '2')
    await user.click(screen.getByRole('button', { name: 'Run clustering' }))

    const card = (await screen.findByRole('region', { name: 'Cluster 2' })) as HTMLElement
    expect(within(card).getByText(/precision 92%/)).toBeInTheDocument()

    const name = within(card).getByLabelText('Segment name')
    await user.clear(name)
    await user.type(name, 'High senders')
    await user.click(within(card).getByRole('button', { name: 'Save as segment' }))

    expect(api.post).toHaveBeenCalledWith('/api/clustering/r1/save', { cluster: 1, name: 'High senders' })
    expect(await within(card).findByText(/Saved/)).toBeInTheDocument()
  })
})
