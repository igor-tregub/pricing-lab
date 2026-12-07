import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { api, ApiError } from '../api/client'
import type { Attributes, CorridorSummary, Overlap, Segment, Summary } from '../api/types'
import { DataTable, type Column } from '../components/DataTable'
import { Alert, Badge, Button, Card, Checkbox, IconButton, iconButtonClass, PageHeader, Stat } from '../components/ui'
import { VennOrUpset } from '../components/VennOrUpset'
import { compactMoney, corridor, count, money, pct } from '../lib/format'
import { describeRules } from '../lib/rules'

const CORRIDOR_COLUMNS: Column<CorridorSummary>[] = [
  { key: 'corridor', header: 'Corridor', render: (r) => corridor(r.corridor_id) },
  { key: 'customers', header: 'Customers', numeric: true, render: (r) => count(r.customers) },
  { key: 'volume', header: 'Volume, 12m', numeric: true, render: (r) => compactMoney(r.volume_12m_eur) },
  { key: 'gp', header: 'GP, 12m', numeric: true, render: (r) => compactMoney(r.gp_12m_eur) },
  { key: 'gpc', header: 'GP per customer', numeric: true, render: (r) => money(r.gp_12m_eur / Math.max(1, r.customers)) },
]

export default function SegmentsDashboard() {
  const qc = useQueryClient()
  const summary = useQuery({ queryKey: ['summary'], queryFn: () => api.get<Summary>('/api/summary') })
  const segments = useQuery({ queryKey: ['segments'], queryFn: () => api.get<Segment[]>('/api/segments') })
  const attrs = useQuery({ queryKey: ['attributes'], queryFn: () => api.get<Attributes>('/api/segments/attributes') })
  const [selected, setSelected] = useState<number[]>([])
  const [confirming, setConfirming] = useState<number | null>(null)

  const ids = selected.filter((id) => segments.data?.some((s) => s.segment_id === id))
  const overlap = useQuery({
    queryKey: ['overlap', ids],
    queryFn: () => api.post<Overlap>('/api/segments/overlap', { segment_ids: ids }),
    enabled: ids.length >= 2 && ids.length <= 8,
  })

  const remove = useMutation({
    mutationFn: (id: number) => api.delete<void>(`/api/segments/${id}`),
    onSuccess: (_, id) => {
      setConfirming(null)
      setSelected((s) => s.filter((x) => x !== id))
      qc.invalidateQueries({ queryKey: ['segments'] })
    },
  })
  const removeError = remove.error instanceof ApiError ? (remove.error.body as { detail?: string } | null)?.detail : null

  function toggle(id: number) {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length >= 8 ? s : [...s, id]))
  }

  const base = summary.data?.customers ?? 0
  const columns: Column<Segment>[] = [
    {
      key: 'pick',
      header: 'Compare',
      render: (s) => (
        <Checkbox
          label={`Compare ${s.name}`}
          hideLabel
          checked={selected.includes(s.segment_id)}
          disabled={!selected.includes(s.segment_id) && selected.length >= 8}
          onChange={() => toggle(s.segment_id)}
        />
      ),
    },
    {
      key: 'name',
      header: 'Segment',
      render: (s) => (
        <div className="flex flex-col py-1">
          <Link to={`/segments/${s.segment_id}`} className="font-medium text-primary hover:underline">
            {s.name}
          </Link>
          <span className="max-w-xl truncate text-small text-ink-muted">{attrs.data ? describeRules(s.rules, attrs.data) : ''}</span>
        </div>
      ),
    },
    { key: 'source', header: 'Source', render: (s) => (s.source === 'cluster' ? <Badge tone="info">Cluster</Badge> : <Badge>Rules</Badge>) },
    { key: 'members', header: 'Members', numeric: true, render: (s) => count(s.member_count) },
    { key: 'share', header: 'Share of base', numeric: true, render: (s) => (base ? pct(s.member_count / base) : '–') },
    {
      key: 'actions',
      header: '',
      render: (s) =>
        confirming === s.segment_id ? (
          <span className="inline-flex items-center gap-2">
            <span className="text-control">Delete?</span>
            <Button size="sm" variant="danger" onClick={() => remove.mutate(s.segment_id)} disabled={remove.isPending}>
              Delete
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirming(null)}>
              Keep
            </Button>
          </span>
        ) : (
          <span className="inline-flex gap-1">
            <Link to={`/segments/${s.segment_id}`} aria-label={`Edit ${s.name}`} title={`Edit ${s.name}`} className={iconButtonClass()}>
              <Pencil size={16} aria-hidden />
            </Link>
            <IconButton
              icon={Trash2}
              tone="danger"
              aria-label={`Delete ${s.name}`}
              onClick={() => {
                remove.reset()
                setConfirming(s.segment_id)
              }}
            />
          </span>
        ),
    },
  ]

  const s = summary.data
  return (
    <>
      <PageHeader
        title="Segments"
        actions={
          <Link
            to="/segments/new"
            className="inline-flex h-10 items-center gap-2 rounded-control border border-primary bg-primary px-4 text-body font-semibold text-white hover:bg-primary-hover"
          >
            <Plus size={16} aria-hidden /> New segment
          </Link>
        }
      />
      {s && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-6">
          <Stat label="Customers" value={count(s.customers)} />
          <Stat label="Active (60 days)" value={pct(s.active_customers / s.customers)} note={`${count(s.active_customers)} customers`} />
          <Stat label="Transfers, 12 months" value={count(s.transfers_12m)} />
          <Stat label="Gross profit, 12 months" value={compactMoney(s.gp_12m_eur)} note={`on ${compactMoney(s.volume_12m_eur)} sent`} />
        </div>
      )}

      <Card title="Saved segments">
        {removeError && <Alert tone="danger" title="Can't delete.">{removeError}</Alert>}
        <DataTable
          caption="Saved segments"
          columns={columns}
          rows={segments.data ?? []}
          rowKey={(r) => r.segment_id}
          loading={segments.isLoading}
          empty="No segments yet. Create one to start comparing groups of customers."
        />
        <p className="text-control text-ink-muted">Tick 2 to 8 segments to see how they overlap.</p>
      </Card>

      {ids.length >= 2 && (
        <Card title="Overlap">
          {overlap.isError && <Alert tone="danger" title="Couldn't load the overlap." />}
          {overlap.data && <VennOrUpset key={ids.join(',')} overlap={overlap.data} />}
        </Card>
      )}

      <Card title="By corridor">
        <DataTable caption="Customers and profit by corridor" columns={CORRIDOR_COLUMNS} rows={s?.by_corridor ?? []} rowKey={(r) => r.corridor_id} />
      </Card>
    </>
  )
}
