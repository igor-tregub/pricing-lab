import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client'
import type { CustomerRow, Page, Summary } from '../api/types'
import { DataTable, type Column } from '../components/DataTable'
import { Alert, Badge, Field, PageHeader, Stat } from '../components/ui'
import { compactMoney, corridor, count, money, pct } from '../lib/format'
import { CorridorSelect } from './filters'

const PAGE_SIZE = 50

const COLUMNS: Column<CustomerRow>[] = [
  { key: 'id', header: 'ID', sortKey: 'customer_id', render: (r) => <span className="font-mono text-small">{r.customer_id}</span> },
  {
    key: 'name',
    header: 'Name',
    sortKey: 'full_name',
    render: (r) => (
      <Link to={`/customers/${r.customer_id}`} className="font-medium text-primary hover:underline">
        {r.full_name}
      </Link>
    ),
  },
  { key: 'email', header: 'Email', render: (r) => <span className="text-ink-muted">{r.email}</span> },
  { key: 'corridor', header: 'Corridor', sortKey: 'corridor_id', render: (r) => corridor(r.corridor_id) },
  { key: 'age', header: 'Age', numeric: true, sortKey: 'age', render: (r) => r.age },
  { key: 'income', header: 'Income / mo', numeric: true, sortKey: 'monthly_income_eur', render: (r) => money(r.monthly_income_eur) },
  { key: 'tx', header: 'Transfers 12m', numeric: true, sortKey: 'transfers_12m', render: (r) => count(r.transfers_12m) },
  { key: 'avg', header: 'Avg amount', numeric: true, sortKey: 'avg_amount_eur', render: (r) => money(r.avg_amount_eur) },
  { key: 'gp', header: 'GP 90d', numeric: true, sortKey: 'gp_90d_eur', render: (r) => money(r.gp_90d_eur) },
  {
    key: 'status',
    header: 'Status',
    render: (r) =>
      r.is_new ? <Badge tone="info">New</Badge> : r.is_active ? <Badge tone="success">Active</Badge> : <Badge>Inactive</Badge>,
  },
]

export default function Customers() {
  const [page, setPage] = useState(1)
  const [q, setQ] = useState('')
  const [corridorId, setCorridorId] = useState('')
  const [sort, setSort] = useState('customer_id')

  const summary = useQuery({ queryKey: ['summary'], queryFn: () => api.get<Summary>('/api/summary') })
  const list = useQuery({
    queryKey: ['customers', page, q, corridorId, sort],
    queryFn: () =>
      api.get<Page<CustomerRow>>('/api/customers', { page, page_size: PAGE_SIZE, q, corridor_id: corridorId, sort }),
    placeholderData: keepPreviousData,
  })

  const s = summary.data
  return (
    <>
      <PageHeader title="Customers" />
      {s && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-6">
          <Stat label="Customers" value={count(s.customers)} />
          <Stat label="Active (60 days)" value={`${count(s.active_customers)} · ${pct(s.active_customers / s.customers)}`} />
          <Stat label="Volume, 12 months" value={compactMoney(s.volume_12m_eur)} />
          <Stat label="Gross profit, 12 months" value={compactMoney(s.gp_12m_eur)} />
        </div>
      )}
      <div className="flex flex-wrap items-end gap-4">
        <Field
          label="Search"
          placeholder="Name or email"
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setPage(1)
          }}
          className="w-72"
        />
        <CorridorSelect
          value={corridorId}
          onChange={(v) => {
            setCorridorId(v)
            setPage(1)
          }}
        />
      </div>
      {list.isError && <Alert tone="danger" title="Couldn't load customers.">Check that the backend is running.</Alert>}
      <DataTable
        caption="Customers"
        columns={COLUMNS}
        rows={list.data?.items ?? []}
        rowKey={(r) => r.customer_id}
        total={list.data?.total ?? 0}
        page={page}
        pageSize={PAGE_SIZE}
        onPage={setPage}
        sort={sort}
        onSort={(v) => {
          setSort(v)
          setPage(1)
        }}
        loading={list.isFetching}
        empty="No customers match."
      />
    </>
  )
}
