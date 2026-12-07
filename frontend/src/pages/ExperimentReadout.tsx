import { useQuery } from '@tanstack/react-query'
import { Eye, EyeOff } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import { CartesianGrid, ComposedChart, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts'
import { api } from '../api/client'
import type { AnnualImpact, Estimate, Experiment, GpCurve, MetricKey, PriceResponse, Readout, Segment, TrustChecks } from '../api/types'
import { MetricCI, type MetricUnit } from '../components/MetricCI'
import { ReadoutSummary } from '../components/ReadoutSummary'
import { VerdictBadge } from '../components/VerdictBadge'
import { Alert, Badge, Button, Card, Disclosure, PageHeader, Stat, Table, TableHead, Td, Th, Tr } from '../components/ui'
import {
  ciLevel,
  compactInterval,
  compactMoney,
  compactRange,
  corridor,
  count,
  day,
  decimal,
  effect,
  interval,
  money,
  numInterval,
  pct,
  pctInterval,
  pValue,
  signedBps,
  signedMoney,
  signedNumber,
  signedPct,
} from '../lib/format'
import { ARM_COLORS, COLORS } from '../lib/tokens'
import { annualRange } from '../lib/verdict'

const METRICS: { key: MetricKey; label: string; unit: MetricUnit; higherIsBetter: boolean }[] = [
  { key: 'gp_per_customer', label: 'GP per customer (primary)', unit: 'eur', higherIsBetter: true },
  { key: 'send_rate', label: 'Transfers per customer per 30 days', unit: 'count', higherIsBetter: true },
  { key: 'churn_rate', label: 'Churn rate', unit: 'rate', higherIsBetter: false },
  { key: 'volume_per_customer', label: 'Volume per customer', unit: 'eur', higherIsBetter: true },
  { key: 'revenue_per_customer', label: 'Revenue per customer', unit: 'eur', higherIsBetter: true },
]

function armColor(arm: string): string {
  return ARM_COLORS[arm as keyof typeof ARM_COLORS] ?? COLORS.inkSubtle
}

function includesZero(e: Estimate): boolean {
  return e.ci_low <= 0 && e.ci_high >= 0
}

/** One line per arm; control dashed. */
function DailyChart({ readout, field, title, money: isMoney }: { readout: Readout; field: 'transfers' | 'gp'; title: string; money?: boolean }) {
  const arms = Object.keys(readout.n_by_arm)
  const data = useMemo(() => {
    const byDate = new Map<string, Record<string, number | string>>()
    for (const d of readout.daily) {
      const row = byDate.get(d.date) ?? { date: d.date }
      // Per customer in the arm, so arms of different sizes compare.
      row[d.arm] = d[field] / Math.max(1, readout.n_by_arm[d.arm] ?? 1)
      byDate.set(d.date, row)
    }
    return [...byDate.values()].sort((a, b) => String(a.date).localeCompare(String(b.date)))
  }, [readout, field])
  const fmt = (v: number) => (isMoney ? money(v) : decimal(v, 3))
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-body font-semibold">{title}</h3>
      <div className="h-56">
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 8 }}>
            <CartesianGrid stroke={COLORS.line} vertical={false} />
            <XAxis dataKey="date" tickFormatter={(d: string) => day(d).slice(0, 6)} tick={{ fontSize: 12, fill: COLORS.inkMuted }} minTickGap={24} />
            <YAxis tickFormatter={fmt} tick={{ fontSize: 12, fill: COLORS.inkMuted }} width={60} />
            <Tooltip formatter={(v) => fmt(Number(v))} labelFormatter={(d) => day(String(d))} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            {arms.map((arm) => (
              <Line
                key={arm}
                type="monotone"
                dataKey={arm}
                name={arm === 'control' ? 'Control' : `Variant ${arm}`}
                stroke={armColor(arm)}
                strokeWidth={2}
                strokeDasharray={arm === 'control' ? '6 4' : undefined}
                dot={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

function Exploratory() {
  return <Badge dashed>Exploratory</Badge>
}

/** GP change vs price change: the arms as points, the fitted curve, and the true curve when revealed. */
type TrueCurve = { x: number; gp_rel: number }[]

function CurveChart({ curve, trueCurve, trueAnnual }: { curve: GpCurve; trueCurve: TrueCurve | null; trueAnnual: TrueCurve | null }) {
  const xs = curve.points.map((p) => p.x)
  const [lo, hi] = [Math.min(0, ...xs), Math.max(0, ...xs)]
  const pad = (hi - lo) * 0.25
  const fitted = Array.from({ length: 41 }, (_, i) => {
    const x = lo - pad + ((hi - lo + 2 * pad) * i) / 40
    return { x, y: curve.b * x + curve.c * x * x }
  })
  return (
    <div className="h-64">
      <ResponsiveContainer>
        <ComposedChart margin={{ top: 8, right: 16, bottom: 0, left: 8 }}>
          <CartesianGrid stroke={COLORS.line} />
          <XAxis type="number" dataKey="x" domain={['auto', 'auto']} tickFormatter={(v: number) => signedPct(v)} tick={{ fontSize: 12, fill: COLORS.inkMuted }} />
          <YAxis type="number" dataKey="y" tickFormatter={(v: number) => signedPct(v)} tick={{ fontSize: 12, fill: COLORS.inkMuted }} width={60} />
          <Tooltip formatter={(v) => signedPct(Number(v))} labelFormatter={(v) => `Price change ${signedPct(Number(v))}`} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Line data={fitted} dataKey="y" name="Fitted curve" stroke={COLORS.primary} strokeWidth={2} dot={false} isAnimationActive={false} />
          {trueCurve && (
            <Line
              data={trueCurve.map((p) => ({ x: p.x, y: p.gp_rel }))}
              dataKey="y"
              name={trueAnnual ? 'True curve, test period' : 'True curve'}
              stroke={COLORS.inkSubtle}
              strokeDasharray="6 4"
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
            />
          )}
          {trueAnnual && (
            <Line
              data={trueAnnual.map((p) => ({ x: p.x, y: p.gp_rel }))}
              dataKey="y"
              name="True curve, 12 months"
              stroke={COLORS.ink}
              strokeDasharray="2 3"
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
            />
          )}
          {curve.points.map((p) => (
            <Scatter key={p.arm} data={[p]} dataKey="y" name={p.arm === 'control' ? 'Control' : `Variant ${p.arm}`} fill={armColor(p.arm)} isAnimationActive={false} />
          ))}
          {curve.best_x != null && <ReferenceLine x={curve.best_x} stroke={COLORS.primary} strokeDasharray="3 3" />}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Elasticity per variant and, with two or more variants, the GP curve and best price (decisions 27, 28). */
function PriceResponseCard({ pr, readout, truth }: { pr: PriceResponse; readout: Readout; truth: boolean }) {
  const variants = Object.keys(pr.x_by_arm).filter((a) => a !== 'control')
  const trueCurve = readout.ground_truth.true_curve ?? []
  const trueBest = readout.ground_truth.true_best_x
  const trueAnnual = readout.ground_truth.true_curve_annual ?? []
  const trueBestAnnual = readout.ground_truth.true_best_x_annual
  const gridMax = Math.max(...trueCurve.map((p) => p.x))
  const gridMin = Math.min(...trueCurve.map((p) => p.x))
  const atEdge = (x: number) => `${signedPct(x)}${x >= gridMax ? ' or more' : x <= gridMin ? ' or less' : ''}`
  const curve = pr.curve
  return (
    <Card title="Price response" actions={<Exploratory />}>
      <p className="text-small text-ink-muted">
        Over the test's {readout.duration_days} days only: the 12-month range above includes customers lost along the way and can point the other way.
        An arm's price change is the average change in its customers' total price (fee plus FX margin).
      </p>
      <Table>
          <TableHead>
              <Th>Variant</Th>
              <Th numeric>Price change</Th>
              <Th numeric>Elasticity of transfers</Th>
              <Th numeric>{ciLevel(Object.values(pr.elasticity_by_arm).find((e) => e != null)?.level)}</Th>
            </TableHead>
          <tbody>
            {variants.map((a) => {
              const e = pr.elasticity_by_arm[a]
              return (
                <Tr key={a} >
                  <Td head>{a}</Td>
                  <Td numeric>{signedPct(pr.x_by_arm[a])}</Td>
                  <Td numeric>{e ? signedNumber(e.diff) : '–'}</Td>
                  <Td numeric muted className="whitespace-nowrap">{e ? numInterval(e.ci_low, e.ci_high) : '–'}</Td>
                </Tr>
              )
            })}
          </tbody>
        </Table>
      <p className="text-small text-ink-muted">Elasticity of transfers: the % change in transfers per customer for each 1% change in price.</p>
      {curve ? (
        <>
          <CurveChart curve={curve} trueCurve={truth && trueCurve.length ? trueCurve : null} trueAnnual={truth && trueAnnual.length ? trueAnnual : null} />
          <p className="text-body">
            {curve.in_range && curve.best_x != null
              ? curve.best_ci
                ? `GP peaks at a price change of ${signedPct(curve.best_x)} ${pctInterval(curve.best_ci[0], curve.best_ci[1])} (95% CI).`
                : `GP peaks at a price change of about ${signedPct(curve.best_x)}; the bootstrap couldn't pin down a range.`
              : 'The best price lies beyond the tested range: test a wider spread of prices to find it.'}
          </p>
        </>
      ) : (
        <p className="text-body text-ink-muted">The GP curve and best price need two or more variants at different prices.</p>
      )}
      {truth && trueBest != null && trueCurve.length > 0 && (
        <p className="text-body font-semibold">
          True best price change: {atEdge(trueBest)}
          {trueBestAnnual != null && trueAnnual.length > 0 && ` over the test's ${readout.duration_days} days, ${atEdge(trueBestAnnual)} over 12 months`} (simulated
          from {signedPct(gridMin)} to {signedPct(gridMax)}).
        </p>
      )}
    </Card>
  )
}

/** The 12-month impact: a range between the two churn scenarios (decision 31), or one figure for older readouts. */
function AnnualStat({ a }: { a: AnnualImpact }) {
  const who = `If rolled out to all ${count(a.population)} customers in the segments.`
  const range = annualRange(a)
  if (!range) {
    return <Stat label="12-month GP impact" value={compactMoney(a.total_eur)} note={`${ciLevel(a.per_customer.level)} ${compactInterval(a.total_ci_low, a.total_ci_high)}. ${who}`} />
  }
  return <Stat label="12-month GP impact" value={<span className="whitespace-nowrap">{compactRange(...range)}</span>} note={who} />
}

/** What each churn scenario gives, with its CI: the detail behind the range in the tile. */
function scenarios(a: AnnualImpact): string {
  if (a.total_eur_fading == null || a.total_fading_ci_low == null || a.total_fading_ci_high == null) return ''
  const lasting = `${compactMoney(a.total_eur)} ${compactInterval(a.total_ci_low, a.total_ci_high)}`
  const fading = `${compactMoney(a.total_eur_fading)} ${compactInterval(a.total_fading_ci_low, a.total_fading_ci_high)}`
  return `If the churn changes last all year: ${lasting}. If they fade within 3 months: ${fading} (${ciLevel(a.per_customer.level)}s). `
}

/** One line: does the split match, and did the arms look alike before the test. */
function trustLine(trust: TrustChecks): string {
  const split = trust.srm.ok ? 'Split matches the plan ✓' : "Split doesn't match the plan ✗"
  const n = trust.balance.filter((b) => b.ci_low > 0 || b.ci_high < 0).length
  const balance = n === 0 ? 'Arms looked alike before the test ✓' : `${n} pre-test difference${n > 1 ? 's' : ''} (information only)`
  return `${split} · ${balance}`
}

function TrustCard({ trust, nByArm }: { trust: TrustChecks; nByArm: Record<string, number> }) {
  const arms = Object.keys(trust.srm.expected_by_arm)
  const armName = (a: string) => (a === 'control' ? 'Control' : a)
  return (
    <Disclosure title="Trust checks" summary={trustLine(trust)} defaultOpen={!trust.srm.ok}>
      <p className="text-body">
        {trust.srm.ok ? (
          <Badge tone="success">Split matches the plan</Badge>
        ) : (
          <Badge tone="danger">Split doesn't match the plan</Badge>
        )}{' '}
        <span className="text-ink-muted">
          Chi-squared test of customers per arm against the planned split, {pValue(trust.srm.p_value)}; it fails below p = 0.001.
        </span>
      </p>
      <Table>
          <TableHead>
              <Th>Arm</Th>
              <Th numeric>Planned</Th>
              <Th numeric>Observed</Th>
            </TableHead>
          <tbody>
            {arms.map((a) => (
              <Tr key={a} >
                <Td head>{armName(a)}</Td>
                <Td numeric>{count(trust.srm.expected_by_arm[a])}</Td>
                <Td numeric>{count(nByArm[a] ?? 0)}</Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      <h3 className="text-body font-semibold">Before the test: did the arms look alike?</h3>
      <p className="text-small text-ink-muted">
        Information only: each variant vs control over the same number of days before the test, with 95% intervals. With several metrics, some differ by chance.
      </p>
      <Table>
          <TableHead>
              <Th>Variant</Th>
              <Th>Metric</Th>
              <Th numeric>Difference</Th>
              <Th numeric>95% CI</Th>
            </TableHead>
          <tbody>
            {trust.balance.map((b) => (
              <Tr key={`${b.arm}-${b.metric}`} >
                <Td head>{b.arm}</Td>
                <Td>{b.metric === 'gp_per_customer' ? 'GP per customer' : 'Transfers per customer per 30 days'}</Td>
                <Td numeric>{b.metric === 'gp_per_customer' ? signedMoney(b.diff) : signedNumber(b.diff)}</Td>
                <Td numeric muted className="whitespace-nowrap">
                  {b.metric === 'gp_per_customer' ? interval(b.ci_low, b.ci_high) : numInterval(b.ci_low, b.ci_high)}
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
    </Disclosure>
  )
}

export default function ExperimentReadout() {
  const { id } = useParams()
  const [truth, setTruth] = useState(false)
  const exp = useQuery({ queryKey: ['experiment', id], queryFn: () => api.get<Experiment>(`/api/experiments/${id}`), retry: false })
  const segments = useQuery({ queryKey: ['segments'], queryFn: () => api.get<Segment[]>('/api/segments') })

  const breadcrumb = (
    <Link to="/experiments" className="text-primary hover:underline">
      Experiments
    </Link>
  )
  if (exp.isError) {
    return (
      <>
        <PageHeader breadcrumb={breadcrumb} title="Experiment" />
        <Alert tone="danger" title="No such experiment." />
      </>
    )
  }
  if (!exp.data) return <PageHeader breadcrumb={breadcrumb} title="Loading…" />
  if (exp.data.status === 'draft' || !exp.data.readout) return <Navigate to={`/experiments/${id}/edit`} replace />

  const { spec } = exp.data
  const r = exp.data.readout
  const rule = spec.prereg.decision_rule
  const names = new Map(segments.data?.map((s) => [s.segment_id, s.name]))
  const hasAnnualTruth = Object.keys(r.ground_truth.true_annual_effect_per_customer ?? {}).length > 0
  const annualByArm = new Map(
    r.variants.map((v) => {
      const a = v.annual_impact
      if (!a) return [v.arm, null]
      if (a.per_customer_fading == null) return [v.arm, signedMoney(a.per_customer.diff)]
      const [lo, hi] = [a.per_customer.diff, a.per_customer_fading.diff].sort((x, y) => x - y)
      return [v.arm, `${signedMoney(lo)} to ${signedMoney(hi)}`]
    }),
  )
  const guardrailText = spec.prereg.guardrails.length
    ? spec.prereg.guardrails.map((g) => (g === 'churn' ? `churn ≤ +${rule.max_churn_increase_pp} pp` : `send rate ≥ −${pct(rule.max_send_rate_drop_rel)}`)).join(', ')
    : 'none'
  const planLine = `MDE ${rule.mde_rel != null ? pct(rule.mde_rel) : '–'} · guardrails: ${guardrailText} · ${r.duration_days} days`
  const priceSummary = (overrides: Experiment['spec']['variants'][number]['overrides']) =>
    overrides.length === 0
      ? 'Same as control'
      : overrides
          .map((o) => {
            const where = o.corridor_id ? corridor(o.corridor_id) : 'all corridors'
            const parts = [
              o.fee_eur != null && `fee ${money(o.fee_eur)}`,
              o.fee_delta_eur != null && `fee ${signedMoney(o.fee_delta_eur)}`,
              o.fx_margin_bps != null && `FX ${o.fx_margin_bps} bps`,
              o.fx_delta_bps != null && `FX ${signedBps(o.fx_delta_bps)}`,
            ].filter(Boolean)
            return `${where}: ${parts.join(', ')}`
          })
          .join('; ')

  return (
    <>
      <PageHeader
        breadcrumb={<>{breadcrumb} / <span className="font-mono">{id}</span></>}
        title={exp.data.name}
        status={<Badge tone="info">Completed{exp.data.run_at ? ` · ${day(exp.data.run_at.slice(0, 10))}` : ''}</Badge>}
      />

      {r.trust && !r.trust.srm.ok && (
        <Alert tone="danger" title="The split doesn't match the plan.">
          Don't trust this result until the cause is found: the assignment or the data may be broken.
        </Alert>
      )}

      <ReadoutSummary readout={r} rule={rule} guardrails={spec.prereg.guardrails} />

      {r.trust && <TrustCard trust={r.trust} nByArm={r.n_by_arm} />}

      <Disclosure title="What was planned" summary={planLine}>
        <dl className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-x-6 gap-y-3 text-body">
          <div className="col-span-full">
            <dt className="label">Hypothesis</dt>
            <dd>{spec.prereg.hypothesis}</dd>
          </div>
          <div>
            <dt className="label">Segments</dt>
            <dd>{spec.segment_ids.map((s) => names.get(s) ?? `Segment ${s}`).join(', ')}</dd>
          </div>
          <div>
            <dt className="label">Who and how long</dt>
            <dd>
              {count(r.segment_member_total)} in the segments, {pct(spec.eligible_share)} eligible; {r.duration_days} days
            </dd>
          </div>
          <div>
            <dt className="label">Arms</dt>
            <dd>
              {Object.entries(r.n_by_arm)
                .map(([arm, n]) => `${arm === 'control' ? 'Control' : arm} ${count(n)}`)
                .join(' · ')}
            </dd>
          </div>
          <div>
            <dt className="label">Decision rule</dt>
            <dd>
              MDE {rule.mde_rel != null ? pct(rule.mde_rel) : '–'}; guardrails: {guardrailText}
            </dd>
          </div>
          {spec.variants.map((v) => (
            <div key={v.name}>
              <dt className="label">Variant {v.name}</dt>
              <dd>{priceSummary(v.overrides)}</dd>
            </div>
          ))}
          <div>
            <dt className="label">Market model</dt>
            <dd>Parameters version {r.params_version}</dd>
          </div>
        </dl>
      </Disclosure>

      {r.variants.map((v) => (
        <Card
          key={v.arm}
          id={`variant-${v.arm}`}
          title={<span className="flex items-center gap-3">Variant {v.arm} vs control <VerdictBadge verdict={v.verdict} untrusted={r.trust ? !r.trust.srm.ok : false} /></span>}
        >
          <div className="grid gap-6 sm:grid-cols-2">
            {v.annual_impact ? (
              <AnnualStat a={v.annual_impact} />
            ) : (
              <Stat
                label="Annualised GP impact"
                value={compactMoney(v.annualised_gp_impact_eur)}
                note="If rolled out to every eligible customer in the segments, at this effect."
              />
            )}
            <Stat
              label="GP per customer"
              value={effect(v.metrics.gp_per_customer.diff, v.metrics.gp_per_customer.rel)}
              note={`Control: ${money(r.baseline_gp_per_customer)} over ${r.duration_days} days`}
            />
          </div>
          {v.annual_impact && (
            <p className="text-small text-ink-muted">
              {scenarios(v.annual_impact)}The 12-month range is projected from the test, with lost customers staying lost. {v.annual_impact.assumptions.join(' ')}
            </p>
          )}
          <div>
            {METRICS.map((m) => (
              <MetricCI key={m.key} label={m.label} estimate={v.metrics[m.key]} unit={m.unit} higherIsBetter={m.higherIsBetter} />
            ))}
          </div>
          <p className="text-small text-ink-muted">
            Bootstrap intervals ({ciLevel(v.metrics.gp_per_customer.level)}
            {r.variants.length > 1 && `, widened for ${r.variants.length} variants so the chance of any false verdict stays at 5%`}). GP uses CUPED with pre-period GP; volume, revenue and transfers are winsorised at the 99.5th percentile.
          </p>
        </Card>
      ))}

      {r.price_response && <PriceResponseCard pr={r.price_response} readout={r} truth={truth} />}

      <Card title="Daily, per customer in each arm">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(420px,1fr))] gap-6">
          <DailyChart readout={r} field="transfers" title="Transfers per customer" />
          <DailyChart readout={r} field="gp" title="GP per customer" money />
        </div>
      </Card>

      <Card title="By corridor" actions={<Exploratory />}>
        <p className="text-control text-ink-muted">
          Not pre-registered. With many cuts, some will look significant by chance; use these to form the next hypothesis, not to decide.
        </p>
        <Table>
            <TableHead>
                <Th>Corridor</Th>
                <Th>Variant</Th>
                <Th numeric>Customers (variant / control)</Th>
                <Th numeric>GP per customer</Th>
                <Th numeric>95% CI</Th>
              </TableHead>
            <tbody>
              {r.by_corridor.map((c) => (
                <Tr key={`${c.corridor_id}-${c.arm}`} >
                  <Td head>{corridor(c.corridor_id)}</Td>
                  <Td>{c.arm}</Td>
                  <Td numeric>
                    {count(c.n_treatment)} / {count(c.n_control)}
                  </Td>
                  <Td numeric strong>{effect(c.gp_per_customer.diff, c.gp_per_customer.rel)}</Td>
                  <Td numeric muted>
                    <span className="whitespace-nowrap">{interval(c.gp_per_customer.ci_low, c.gp_per_customer.ci_high)}</span>
                    {includesZero(c.gp_per_customer) && <span className="block text-small">includes 0</span>}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
      </Card>

      {r.by_segment.length > 0 && (
        <Card title="By segment" actions={<Exploratory />}>
          <Table>
              <TableHead>
                  <Th>Segment</Th>
                  <Th>Variant</Th>
                  <Th numeric>Customers (variant / control)</Th>
                  <Th numeric>GP per customer</Th>
                  <Th numeric>95% CI</Th>
                </TableHead>
              <tbody>
                {r.by_segment.map((s) => (
                  <Tr key={`${s.segment_id}-${s.arm}`} >
                    <Td head>{s.segment_name}</Td>
                    <Td>{s.arm}</Td>
                    <Td numeric>
                      {count(s.n_treatment)} / {count(s.n_control)}
                    </Td>
                    <Td numeric strong>{effect(s.gp_per_customer.diff, s.gp_per_customer.rel)}</Td>
                    <Td numeric muted>
                      <span className="whitespace-nowrap">{interval(s.gp_per_customer.ci_low, s.gp_per_customer.ci_high)}</span>
                      {includesZero(s.gp_per_customer) && <span className="block text-small">includes 0</span>}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
        </Card>
      )}

      <Card title="Before and after" actions={<Badge dashed>Secondary: not a controlled comparison</Badge>}>
        <p className="text-control text-ink-muted">
          Each arm's last {r.duration_days} days of history against its {r.duration_days} days in the test. Seasonality and churn move both
          periods, so read the difference between arms above, not this.
        </p>
        <Table>
            <TableHead>
                <Th>Arm</Th>
                <Th numeric>GP per customer, before</Th>
                <Th numeric>GP per customer, during</Th>
                <Th numeric>Transfers per 30 days, before</Th>
                <Th numeric>Transfers per 30 days, during</Th>
              </TableHead>
            <tbody>
              {r.before_after.map((b) => (
                <Tr key={b.arm} >
                  <Td head>{b.arm === 'control' ? 'Control' : `Variant ${b.arm}`}</Td>
                  <Td numeric>{money(b.pre.gp_per_customer)}</Td>
                  <Td numeric>{money(b.post.gp_per_customer)}</Td>
                  <Td numeric>{decimal(b.pre.send_rate)}</Td>
                  <Td numeric>{decimal(b.post.send_rate)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
      </Card>

      <Card
        title="Ground truth"
        actions={
          <Button size="sm" onClick={() => setTruth((t) => !t)} aria-expanded={truth}>
            {truth ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
            {truth ? 'Hide ground truth' : 'Reveal ground truth'}
          </Button>
        }
      >
        {!truth ? (
          <p className="text-control text-ink-muted">
            The simulator knows what really happened: the same customers at the old price. Reveal it to check the estimate, after reading the
            result.
          </p>
        ) : (
          <>
            <p className="text-control text-ink-muted">
              True effect = each variant customer's simulated GP minus their GP at the old price, same luck. A real test never sees this.
              The 12-month columns are per customer: the projection against the same customers simulated for a year.
            </p>
            <Table>
                <TableHead>
                    <Th>Variant</Th>
                    <Th numeric>Estimated GP effect</Th>
                    <Th numeric>{ciLevel(r.variants[0]?.metrics.gp_per_customer.level)}</Th>
                    <Th numeric>True GP effect</Th>
                    <Th numeric>CI contains the truth</Th>
                    {hasAnnualTruth && <Th numeric>Estimated 12-month effect</Th>}
                    {hasAnnualTruth && <Th numeric>True 12-month effect</Th>}
                  </TableHead>
                <tbody>
                  {Object.entries(r.ground_truth.estimate_vs_truth).map(([arm, t]) => (
                    <Tr key={arm} >
                      <Td head>{arm}</Td>
                      <Td numeric>{signedMoney(t.estimate)}</Td>
                      <Td numeric muted>{interval(t.ci_low, t.ci_high)}</Td>
                      <Td numeric strong>{signedMoney(t.truth)}</Td>
                      <Td numeric>
                        {t.covered ? <Badge tone="success">Yes</Badge> : <Badge tone="danger">No</Badge>}
                      </Td>
                      {hasAnnualTruth && (
                        <Td numeric>
                          {annualByArm.get(arm) ?? '–'}
                        </Td>
                      )}
                      {hasAnnualTruth && (
                        <Td numeric strong>
                          {r.ground_truth.true_annual_effect_per_customer?.[arm] != null
                            ? signedMoney(r.ground_truth.true_annual_effect_per_customer[arm])
                            : '–'}
                        </Td>
                      )}
                    </Tr>
                  ))}
                </tbody>
              </Table>
            <div className="flex flex-wrap gap-6 text-body">
              <span className="label self-center">Mean price sensitivity (latent)</span>
              {Object.entries(r.ground_truth.mean_sensitivity_by_arm).map(([arm, s]) => (
                <span key={arm} className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-sm" style={{ background: armColor(arm) }} />
                  {arm === 'control' ? 'Control' : arm}: {decimal(s, 2)}
                </span>
              ))}
            </div>
          </>
        )}
      </Card>
    </>
  )
}
