import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client'
import type { Page, TransferRow } from '../api/types'
import { DataTable, type Column } from '../components/DataTable'
import { Alert, Field, PageHeader } from '../components/ui'
import { bps, corridor, day, money } from '../lib/format'
import { CorridorSelect } from './filters'

const PAGE_SIZE = 50

const COLUMNS: Column<TransferRow>[] = [
  { key: 'id', header: 'ID', render: (r) => <span className="font-mono text-small">{r.transfer_id}</span> },
  { key: 'date', header: 'Date', render: (r) => day(r.date) },
  {
    key: 'customer',
    header: 'Customer',
    render: (r) => (
      <Link to={`/customers/${r.customer_id}`} className="font-mono text-small text-primary hover:underline">
        {r.customer_id}
      </Link>
    ),
  },
  { key: 'corridor', header: 'Corridor', render: (r) => corridor(r.corridor_id) },
  { key: 'amount', header: 'Amount', numeric: true, render: (r) => money(r.amount_eur) },
  { key: 'fee', header: 'Fee', numeric: true, render: (r) => money(r.fee_eur) },
  { key: 'fx', header: 'FX margin', numeric: true, render: (r) => bps(r.fx_margin_bps) },
  { key: 'revenue', header: 'Revenue', numeric: true, render: (r) => money(r.revenue_eur) },
  { key: 'cost', header: 'Cost', numeric: true, render: (r) => money(r.cost_eur) },
  { key: 'gp', header: 'GP', numeric: true, render: (r) => money(r.gp_eur) },
]

export default function Transfers() {
  const [page, setPage] = useState(1)
  const [corridorId, setCorridorId] = useState('')
  const [customerId, setCustomerId] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  const reset = <T,>(set: (v: T) => void) => (v: T) => {
    set(v)
    setPage(1)
  }

  const list = useQuery({
    queryKey: ['transfers', page, corridorId, customerId, from, to],
    queryFn: () =>
      api.get<Page<TransferRow>>('/api/transfers', {
        page,
        page_size: PAGE_SIZE,
        corridor_id: corridorId,
        customer_id: customerId,
        date_from: from,
        date_to: to,
      }),
    placeholderData: keepPreviousData,
  })

  return (
    <>
      <PageHeader title="Transfers" />
      <div className="flex flex-wrap items-end gap-4">
        <CorridorSelect value={corridorId} onChange={reset(setCorridorId)} />
        <Field label="Customer ID" type="number" min={1} value={customerId} onChange={(e) => reset(setCustomerId)(e.target.value)} className="w-36" />
        <Field label="From" type="date" value={from} onChange={(e) => reset(setFrom)(e.target.value)} />
        <Field label="To" type="date" value={to} onChange={(e) => reset(setTo)(e.target.value)} />
      </div>
      {list.isError && <Alert tone="danger" title="Couldn't load transfers.">Check that the backend is running.</Alert>}
      <DataTable
        caption="Transfers"
        columns={COLUMNS}
        rows={list.data?.items ?? []}
        rowKey={(r) => r.transfer_id}
        total={list.data?.total ?? 0}
        page={page}
        pageSize={PAGE_SIZE}
        onPage={setPage}
        loading={list.isFetching}
        empty="No transfers match."
      />
    </>
  )
}
