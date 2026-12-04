import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, ApiError } from '../api/client'
import { REFERENCE_AMOUNTS, type PriceCell, type PriceRow, type ValidationIssue } from '../api/types'
import { DataTable, type Column } from '../components/DataTable'
import { Alert, Button, NumberCell, PageHeader } from '../components/ui'
import { bps, corridor, count, money, signedBps, signedMoney } from '../lib/format'
import { grossProfit } from '../lib/economics'

type Draft = Record<string, { fee: string; fx: string }>

interface Row extends PriceRow {
  fee: number
  fx: number
  feeText: string
  fxText: string
  changed: boolean
  issues: string[]
}

/** Accepts "0.99" or "0,99"; anything else is NaN (and blocks saving). */
function parse(text: string): number {
  const t = text.trim().replace(',', '.')
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN
}

export default function Pricing() {
  const qc = useQueryClient()
  const prices = useQuery({ queryKey: ['prices'], queryFn: () => api.get<PriceRow[]>('/api/prices') })
  const [draft, setDraft] = useState<Draft>({})
  const [issues, setIssues] = useState<ValidationIssue[]>([])
  const [saved, setSaved] = useState<number | null>(null)

  const rows: Row[] = (prices.data ?? []).map((p) => {
    const d = draft[p.corridor_id]
    const feeText = d?.fee ?? String(p.fee_eur)
    const fxText = d?.fx ?? String(p.fx_margin_bps)
    const fee = parse(feeText)
    const fx = parse(fxText)
    return {
      ...p,
      fee,
      fx,
      feeText,
      fxText,
      changed: fee !== p.fee_eur || fx !== p.fx_margin_bps,
      issues: issues.filter((i) => i.corridor_id === p.corridor_id).map((i) => i.message),
    }
  })
  const changed = rows.filter((r) => r.changed)
  const unparsable = rows.some((r) => Number.isNaN(r.fee) || Number.isNaN(r.fx))

  const save = useMutation({
    mutationFn: (cells: PriceCell[]) => api.put<PriceRow[]>('/api/prices', cells),
    onSuccess: (data, cells) => {
      qc.setQueryData(['prices'], data)
      setDraft({})
      setIssues([])
      setSaved(cells.length)
    },
    onError: (err) => {
      setSaved(null)
      const body = err instanceof ApiError ? (err.body as { issues?: ValidationIssue[] } | null) : null
      setIssues(body?.issues ?? [])
    },
  })

  function edit(id: string, field: 'fee' | 'fx', value: string) {
    const row = rows.find((r) => r.corridor_id === id)!
    setDraft((d) => ({ ...d, [id]: { ...(d[id] ?? { fee: row.feeText, fx: row.fxText }), [field]: value } }))
    setIssues((list) => list.filter((i) => i.corridor_id !== id))
    setSaved(null)
  }

  const columns: Column<Row>[] = [
    {
      key: 'corridor',
      header: 'Corridor',
      render: (r) => (
        <div className="flex min-w-44 flex-col py-1">
          <span className="font-medium">{corridor(r.corridor_id)}</span>
          {r.issues.map((m) => (
            <span key={m} className="text-small font-medium whitespace-normal text-verdict-stop">
              {m}
            </span>
          ))}
        </div>
      ),
    },
    {
      key: 'fee',
      header: 'Fee',
      numeric: true,
      render: (r) => (
        <div className="flex flex-col items-end gap-0.5 py-1">
          <NumberCell
            label={`${corridor(r.corridor_id)} fee`}
            suffix="€"
            value={r.feeText}
            changed={r.fee !== r.fee_eur}
            invalid={r.issues.length > 0 || Number.isNaN(r.fee)}
            onChange={(e) => edit(r.corridor_id, 'fee', e.target.value)}
          />
          {r.fee !== r.fee_eur && !Number.isNaN(r.fee) && (
            <span className="text-small text-ink-muted">
              {signedMoney(r.fee - r.fee_eur)} vs {money(r.fee_eur)}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'fx',
      header: 'FX margin',
      numeric: true,
      render: (r) => (
        <div className="flex flex-col items-end gap-0.5 py-1">
          <NumberCell
            label={`${corridor(r.corridor_id)} FX margin`}
            suffix="bps"
            value={r.fxText}
            changed={r.fx !== r.fx_margin_bps}
            invalid={r.issues.length > 0 || Number.isNaN(r.fx)}
            onChange={(e) => edit(r.corridor_id, 'fx', e.target.value)}
          />
          {r.fx !== r.fx_margin_bps && !Number.isNaN(r.fx) && (
            <span className="text-small text-ink-muted">
              {signedBps(r.fx - r.fx_margin_bps)} vs {r.fx_margin_bps}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'cost',
      header: 'Our cost',
      numeric: true,
      render: (r) => (
        <span className="text-ink-muted">
          {money(r.cost_fixed_eur)} + {bps(r.cost_bps)}
        </span>
      ),
    },
    ...REFERENCE_AMOUNTS.map(
      (a): Column<Row> => ({
        key: `gp${a}`,
        header: `GP at €${count(a)}`,
        numeric: true,
        changed: (r) => r.changed,
        render: (r) => {
          if (Number.isNaN(r.fee) || Number.isNaN(r.fx)) return '–'
          const gp = grossProfit(a, r.fee, r.fx, r.cost_fixed_eur, r.cost_bps)
          return <span className={gp < 0 ? 'font-semibold text-verdict-stop' : ''}>{money(gp)}</span>
        },
      }),
    ),
  ]

  return (
    <>
      <PageHeader
        title="Pricing"
        status={changed.length > 0 ? <span className="text-control text-ink-muted">{changed.length} unsaved</span> : undefined}
        actions={
          <>
            <Button variant="ghost" disabled={changed.length === 0 || save.isPending} onClick={() => { setDraft({}); setIssues([]) }}>
              Discard changes
            </Button>
            <Button
              variant="primary"
              disabled={changed.length === 0 || unparsable || save.isPending}
              onClick={() => save.mutate(changed.map((r) => ({ corridor_id: r.corridor_id, fee_eur: r.fee, fx_margin_bps: r.fx })))}
            >
              Save prices
            </Button>
          </>
        }
      />
      <p className="max-w-3xl text-body text-ink-muted">
        Default price per corridor: a fixed fee plus an FX margin in basis points of the amount. These are what control
        arms and new transfers are charged. History keeps the prices it was sent at. A price can't be saved if it loses
        money at any reference amount.
      </p>
      {issues.length > 0 && (
        <Alert tone="danger" title="Not saved.">
          {issues.length === 1 ? '1 corridor has a problem' : `${issues.length} problems`}, shown under the corridor name.
        </Alert>
      )}
      {save.isError && issues.length === 0 && <Alert tone="danger" title="Not saved.">The server didn't accept the change.</Alert>}
      {saved !== null && <Alert tone="info">Saved {saved === 1 ? '1 corridor' : `${saved} corridors`}.</Alert>}
      {prices.isError && <Alert tone="danger" title="Couldn't load prices.">Check that the backend is running.</Alert>}
      <DataTable caption="Prices per corridor" columns={columns} rows={rows} rowKey={(r) => r.corridor_id} loading={prices.isLoading} />
    </>
  )
}
