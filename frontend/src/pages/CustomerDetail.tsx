import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, ApiError } from '../api/client'
import type { CustomerDetail as Detail, TransferRow } from '../api/types'
import { DataTable, type Column } from '../components/DataTable'
import { Alert, Badge, Card, PageHeader } from '../components/ui'
import { bps, compactMoney, corridor, count, day, money } from '../lib/format'
import { COLORS } from '../lib/tokens'

const PAGE_SIZE = 50

const COLUMNS: Column<TransferRow>[] = [
  { key: 'date', header: 'Date', render: (r) => day(r.date) },
  { key: 'amount', header: 'Amount', numeric: true, render: (r) => money(r.amount_eur) },
  { key: 'fee', header: 'Fee', numeric: true, render: (r) => money(r.fee_eur) },
  { key: 'fx', header: 'FX margin', numeric: true, render: (r) => bps(r.fx_margin_bps) },
  { key: 'gp', header: 'GP', numeric: true, render: (r) => money(r.gp_eur) },
  { key: 'recipient', header: 'Recipient address', render: (r) => <span className="text-ink-muted">{r.recipient_address}</span> },
]

function Attr({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="label">{label}</dt>
      <dd className="text-body">{children}</dd>
    </div>
  )
}

function monthlyVolume(transfers: TransferRow[]) {
  const byMonth = new Map<string, number>()
  for (const t of transfers) {
    const m = t.date.slice(0, 7)
    byMonth.set(m, (byMonth.get(m) ?? 0) + t.amount_eur)
  }
  return [...byMonth.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, volume]) => ({ month, volume }))
}

export default function CustomerDetail() {
  const { id } = useParams()
  const [page, setPage] = useState(1)
  const q = useQuery({ queryKey: ['customer', id], queryFn: () => api.get<Detail>(`/api/customers/${id}`), retry: false })
  const chart = useMemo(() => monthlyVolume(q.data?.transfers ?? []), [q.data])

  const breadcrumb = <Link to="/customers" className="text-primary hover:underline">Customers</Link>

  if (q.isError) {
    const notFound = q.error instanceof ApiError && q.error.status === 404
    return (
      <>
        <PageHeader breadcrumb={breadcrumb} title={`Customer ${id}`} />
        <Alert tone="danger" title={notFound ? 'No such customer.' : "Couldn't load this customer."} />
      </>
    )
  }
  if (!q.data) return <PageHeader breadcrumb={breadcrumb} title="Loading…" />

  const c = q.data.customer
  const status = c.churned_on ? (
    <Badge tone="danger">Churned {day(c.churned_on)}</Badge>
  ) : c.is_new ? (
    <Badge tone="info">New</Badge>
  ) : c.is_active ? (
    <Badge tone="success">Active</Badge>
  ) : (
    <Badge>Inactive</Badge>
  )
  const transfers = q.data.transfers

  return (
    <>
      <PageHeader breadcrumb={<>{breadcrumb} / <span className="font-mono">{c.customer_id}</span></>} title={c.full_name} status={status} />
      <Card title="Profile">
        <dl className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-4">
          <Attr label="Email">{c.email}</Attr>
          <Attr label="Address">{c.address}</Attr>
          <Attr label="Gender / age">{c.gender} · {c.age}</Attr>
          <Attr label="Nationality">{c.nationality}</Attr>
          <Attr label="Income / month">{money(c.monthly_income_eur)}</Attr>
          <Attr label="Corridor">{corridor(c.corridor_id)}</Attr>
          <Attr label="Signed up">{day(c.signup_date)} ({count(c.tenure_days)} days)</Attr>
          <Attr label="Transfers, 12 months">{count(c.transfers_12m)} · {c.freq_per_month.toFixed(1)} / month</Attr>
          <Attr label="Average amount">{money(c.avg_amount_eur)}</Attr>
          <Attr label="Last transfer">{c.days_since_last === 9999 ? 'Never' : `${count(c.days_since_last)} days ago`}</Attr>
          <Attr label="GP, 90 days">{money(c.gp_90d_eur)}</Attr>
        </dl>
      </Card>
      <Card title="Monthly volume">
        {chart.length === 0 ? (
          <p className="text-body text-ink-muted">No transfers yet.</p>
        ) : (
          <div className="h-56" role="img" aria-label={`Monthly volume sent over ${chart.length} months`}>
            <ResponsiveContainer>
              <BarChart data={chart} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
                <CartesianGrid vertical={false} stroke={COLORS.line} />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: COLORS.inkMuted }} tickLine={false} axisLine={{ stroke: COLORS.line }} />
                <YAxis tickFormatter={(v: number) => compactMoney(v)} tick={{ fontSize: 12, fill: COLORS.inkMuted }} tickLine={false} axisLine={false} width={64} />
                <Tooltip formatter={(v) => money(Number(v))} labelFormatter={(m) => `Month ${m}`} />
                <Bar dataKey="volume" name="Volume" fill={COLORS.primary} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>
      <Card title={`Transfers (latest ${count(transfers.length)})`}>
        <DataTable
          caption="Transfers of this customer"
          columns={COLUMNS}
          rows={transfers.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)}
          rowKey={(r) => r.transfer_id}
          total={transfers.length}
          page={page}
          pageSize={PAGE_SIZE}
          onPage={setPage}
          empty="No transfers yet."
        />
      </Card>
    </>
  )
}
