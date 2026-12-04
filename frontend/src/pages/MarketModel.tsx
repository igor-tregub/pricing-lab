import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, ApiError } from '../api/client'
import type { MarketParams, MarketState, SeedStats } from '../api/types'
import { Alert, Badge, Button, Card, ConfirmDialog, Field, PageHeader } from '../components/ui'
import { count, day, decimal, pct, signedPct } from '../lib/format'

type Scalar = Exclude<keyof MarketParams, 'weekday_factors'>
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

const FIELDS: { key: Scalar; label: string; hint: string }[] = [
  { key: 'price_weight', label: 'Price effect on send rate', hint: 'How strongly a price change moves the daily chance to send. 0 = no effect.' },
  { key: 'churn_weight', label: 'Price effect on churn', hint: 'How strongly a price change moves the daily churn hazard. 0 = no effect.' },
  { key: 'loss_aversion', label: 'Loss aversion', hint: 'Response to a cut, as a share of the response to an equal rise (0–1).' },
  { key: 'baseline_churn_daily', label: 'Baseline churn per day', hint: 'Daily churn hazard at today’s prices (0–0.02).' },
  { key: 'history_weight', label: 'History weight', hint: 'Weight of a customer’s own send rate vs their corridor’s mean (0–1).' },
  { key: 'noise_sd', label: 'Noise', hint: 'SD of the per-customer random factor on the send rate (0–1).' },
  { key: 'payday_factor', label: 'Payday factor', hint: 'Send-rate multiplier from the 25th to the 1st.' },
  { key: 'december_factor', label: 'December factor', hint: 'Send-rate multiplier for every day in December.' },
]

type Form = Record<Scalar, string> & { weekday_factors: string[] }

function toForm(p: MarketParams): Form {
  const f = Object.fromEntries(FIELDS.map(({ key }) => [key, String(p[key])])) as Record<Scalar, string>
  return { ...f, weekday_factors: p.weekday_factors.map(String) }
}

function num(text: string): number {
  const t = text.trim().replace(',', '.')
  return t === '' ? NaN : Number(t)
}

function toParams(f: Form): MarketParams {
  const p = Object.fromEntries(FIELDS.map(({ key }) => [key, num(f[key])])) as Record<Scalar, number>
  return { ...p, weekday_factors: f.weekday_factors.map(num) as MarketParams['weekday_factors'] }
}

/** Field errors from FastAPI's 422 list, keyed by field name. */
function fieldErrors(err: unknown): Record<string, string> {
  if (!(err instanceof ApiError) || err.status !== 422) return {}
  const detail = (err.body as { detail?: unknown })?.detail
  if (!Array.isArray(detail)) return {}
  const out: Record<string, string> = {}
  for (const d of detail as { loc?: (string | number)[]; msg?: string }[]) {
    const key = String(d.loc?.[1] ?? '')
    if (key && !out[key]) out[key] = d.msg ?? 'Not valid.'
  }
  return out
}

/** What the model does to one customer at sensitivity 1 for a change Δ in their total price (engine formulas). */
function response(p: MarketParams, rel: number): { send: number; churn: number } {
  const eff = rel > 0 ? rel : p.loss_aversion * rel
  return { send: Math.exp(-p.price_weight * eff) - 1, churn: Math.exp(p.churn_weight * eff) - 1 }
}

// A +15 bps FX change on a €400 UK→PL transfer at default prices (€0.99 + 45 bps): 0.15% / (0.99/400 + 0.45%).
const BPS15_UKPL = 0.0015 / (0.99 / 400 + 0.0045)

function Explainer({ p }: { p: MarketParams | null }) {
  const examples: [string, number][] = [
    ['Price up 10%', 0.1],
    ['Price down 10%', -0.1],
    [`+15 bps FX on a €400 UK→PL transfer (price ${signedPct(BPS15_UKPL)})`, BPS15_UKPL],
  ]
  const monthlyChurn = p ? 1 - (1 - p.baseline_churn_daily) ** 30 : null
  return (
    <Card title="How the model works">
      <pre className="overflow-x-auto rounded-control bg-canvas p-3 font-mono text-small leading-6 text-ink">
        {`Δ   = relative change in the customer's total price (fee + FX margin) at their usual amount
Δ'  = Δ                    if Δ > 0
    = loss_aversion × Δ    otherwise            (cuts move people less than rises)
rate      = history_weight × own rate + (1 − history_weight) × corridor rate
P(send)   = rate × noise × seasonality(day) × exp(−price_weight × s × Δ')
P(churn)  = baseline_churn_daily × exp(churn_weight × s × Δ')
s         = the customer's hidden price sensitivity (seen only in the ground truth)
seasonality = weekday factor × payday factor (25th–1st) × December factor`}
      </pre>
      {p && Object.values(p).every((v) => (Array.isArray(v) ? v.every(Number.isFinite) : Number.isFinite(v))) && (
        <>
          <div className="label">With these settings, for a customer with sensitivity 1</div>
          <div className="overflow-x-auto rounded-control border border-line">
            <table className="w-full text-body">
              <thead className="bg-canvas">
                <tr>
                  <th className="label px-3 py-2 text-left">Change</th>
                  <th className="label px-3 py-2 text-right">Chance to send</th>
                  <th className="label px-3 py-2 text-right">Churn hazard</th>
                </tr>
              </thead>
              <tbody>
                {examples.map(([label, rel]) => {
                  const r = response(p, rel)
                  return (
                    <tr key={label} className="border-t border-line">
                      <td className="px-3 py-2">{label}</td>
                      <td className="px-3 py-2 text-right">{signedPct(r.send)}</td>
                      <td className="px-3 py-2 text-right">{signedPct(r.churn)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {monthlyChurn !== null && (
            <p className="text-control text-ink-muted">Baseline churn {decimal(p.baseline_churn_daily, 4)} a day is about {pct(monthlyChurn)} a month.</p>
          )}
        </>
      )}
    </Card>
  )
}

export default function MarketModel() {
  const qc = useQueryClient()
  const state = useQuery({ queryKey: ['market-params'], queryFn: () => api.get<MarketState>('/api/market-params') })

  const [form, setForm] = useState<Form | null>(null)
  if (state.data && form === null) setForm(toForm(state.data.params))

  const save = useMutation({
    mutationFn: (p: MarketParams) => api.put<MarketState>('/api/market-params', p),
    onSuccess: (s) => {
      qc.setQueryData(['market-params'], s)
      setForm(toForm(s.params))
    },
  })
  const errors = fieldErrors(save.error)

  const [seed, setSeed] = useState('42')
  const [customers, setCustomers] = useState('50000')
  const [confirm, setConfirm] = useState(false)
  const regen = useMutation({
    mutationFn: () => api.post<SeedStats>('/api/admin/regenerate', { seed: num(seed), n_customers: num(customers) }),
    onSuccess: () => {
      setConfirm(false)
      qc.invalidateQueries()
      setForm(null)
    },
    onError: () => setConfirm(false),
  })
  const regenErrors = fieldErrors(regen.error)

  const params = form ? toParams(form) : null
  const dirty = form && state.data ? JSON.stringify(toParams(form)) !== JSON.stringify(state.data.params) : false

  return (
    <>
      <PageHeader
        title="Market model"
        status={state.data && <Badge tone="info">Version {state.data.version}</Badge>}
        actions={
          <>
            <Button onClick={() => state.data && setForm(toForm(state.data.defaults))} disabled={!state.data}>
              Reset to defaults
            </Button>
            <Button variant="primary" onClick={() => params && save.mutate(params)} disabled={!dirty || save.isPending}>
              Save as new version
            </Button>
          </>
        }
      />

      <Alert tone="info" title="Changes apply to new experiments;">
        existing readouts keep the version they ran with.
      </Alert>
      {save.isSuccess && !dirty && <Alert tone="info" title={`Saved as version ${save.data.version}.`} />}
      {save.isError && Object.keys(errors).length === 0 && <Alert tone="danger" title="Saving failed." />}

      <Card title="How customers respond to price">
        {form && (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-4">
            {FIELDS.map(({ key, label, hint }) => (
              <Field
                key={key}
                label={label}
                inputMode="decimal"
                value={form[key]}
                onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                hint={state.data ? `${hint} Default ${state.data.defaults[key]}.` : hint}
                error={errors[key]}
              />
            ))}
          </div>
        )}
        {form && (
          <fieldset className="flex flex-col gap-2">
            <legend className="pb-1.5 text-control font-semibold text-ink-muted">Weekday factors (send-rate multipliers)</legend>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-3">
              {WEEKDAYS.map((d, i) => (
                <Field
                  key={d}
                  label={d}
                  inputMode="decimal"
                  value={form.weekday_factors[i]}
                  onChange={(e) => setForm({ ...form, weekday_factors: form.weekday_factors.map((v, k) => (k === i ? e.target.value : v)) })}
                />
              ))}
            </div>
            {errors.weekday_factors && <span className="text-small text-verdict-stop">{errors.weekday_factors}</span>}
          </fieldset>
        )}
      </Card>

      <Explainer p={params} />

      {state.data && (
        <Card title="Versions">
          <ul className="flex flex-col gap-1 text-body">
            {state.data.history.map((h) => (
              <li key={h.version} className="flex items-center gap-2">
                Version {h.version} · {day(h.created_at.slice(0, 10))}
                {h.version === state.data.version && <Badge tone="info">Current</Badge>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="Regenerate data">
        <p className="text-control text-ink-muted">
          Rebuild customers and 12 months of history from a seed, with the default market model. The same seed always gives the same data.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Seed" className="w-40" inputMode="numeric" value={seed} onChange={(e) => setSeed(e.target.value)} error={regenErrors.seed} />
          <Field
            label="Customers"
            className="w-48"
            inputMode="numeric"
            value={customers}
            onChange={(e) => setCustomers(e.target.value)}
            error={regenErrors.n_customers}
            hint="100 to 100,000"
          />
          <Button variant="danger" onClick={() => setConfirm(true)} disabled={regen.isPending}>
            Regenerate data…
          </Button>
        </div>
        {regen.isSuccess && (
          <Alert tone="info" title="Data regenerated.">
            {count(regen.data.customers)} customers and {count(regen.data.transfers)} transfers in {decimal(regen.data.seconds, 1)} s.
          </Alert>
        )}
        {regen.isError && Object.keys(regenErrors).length === 0 && <Alert tone="danger" title="Regeneration failed." />}
      </Card>

      <ConfirmDialog
        open={confirm}
        title="Regenerate the data?"
        confirmLabel="Delete experiments and regenerate"
        danger
        busy={regen.isPending}
        onCancel={() => setConfirm(false)}
        onConfirm={() => regen.mutate()}
      >
        <p>This deletes all experiments. Segment definitions are kept.</p>
        <p className="mt-2">Market model settings go back to the defaults (version 1). This takes a few seconds.</p>
      </ConfirmDialog>
    </>
  )
}
