import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts'
import { api, ApiError } from '../api/client'
import type { Attributes, ClusterProfile, ClusterRun, ElbowPoint, ProposedRules, Segment } from '../api/types'
import { Alert, Badge, Button, Card, Field, PageHeader, Select } from '../components/ui'
import { corridor, count, decimal, money, pct, wholePct } from '../lib/format'
import { describeRules } from '../lib/rules'
import { COLORS, SEGMENT_COLORS, SEGMENT_FILL_OPACITY } from '../lib/tokens'

const KS = [2, 3, 4, 5, 6, 7, 8]

function colorOf(cluster: number): string {
  return SEGMENT_COLORS[cluster % SEGMENT_COLORS.length]
}

/** Clusters are numbered from 1 on screen (0 in the API). */
function label(cluster: number): string {
  return `Cluster ${cluster + 1}`
}

function ProfileCard({ profile, proposal, runId, attrs }: { profile: ClusterProfile; proposal: ProposedRules; runId: string; attrs?: Attributes }) {
  const qc = useQueryClient()
  const [name, setName] = useState(label(profile.cluster))
  const save = useMutation({
    mutationFn: () => api.post<Segment>(`/api/clustering/${runId}/save`, { cluster: profile.cluster, name: name.trim() }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['segments'] }),
  })
  const error = save.error instanceof ApiError ? ((save.error.body as { detail?: unknown })?.detail as string | undefined) : undefined

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-full" style={{ background: colorOf(profile.cluster) }} aria-hidden="true" />
          {label(profile.cluster)}
        </span>
      }
      actions={<Badge>{pct(profile.share)}</Badge>}
    >
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-body">
        <div>
          <dt className="label">Customers</dt>
          <dd>{count(profile.size)}</dd>
        </div>
        <div>
          <dt className="label">Average amount</dt>
          <dd>{money(profile.avg_amount_eur)}</dd>
        </div>
        <div>
          <dt className="label">Transfers a month</dt>
          <dd>{decimal(profile.freq_per_month)}</dd>
        </div>
        <div>
          <dt className="label">Days since last (median)</dt>
          <dd>{profile.days_since_last >= 9999 ? 'Never sent' : count(profile.days_since_last)}</dd>
        </div>
        <div>
          <dt className="label">GP, 90 days</dt>
          <dd>{money(profile.gp_90d_eur)}</dd>
        </div>
        <div>
          <dt className="label">Top nationality</dt>
          <dd>{profile.top_nationality}</dd>
        </div>
        <div className="col-span-2">
          <dt className="label">Top corridors</dt>
          <dd>{profile.top_corridors.map(([id, s]) => `${corridor(id)} ${wholePct(s)}`).join(' · ')}</dd>
        </div>
        <div className="col-span-2">
          <dt className="label">Gender</dt>
          <dd>
            {Object.entries(profile.gender_mix)
              .map(([g, s]) => `${g} ${wholePct(s)}`)
              .join(' · ')}
          </dd>
        </div>
      </dl>

      <div className="flex flex-col gap-2 border-t border-line pt-4">
        <div className="label">Proposed rules</div>
        <p className="font-mono text-control text-ink">
          {proposal.rules.length === 0 ? 'No rule separates this cluster.' : attrs ? describeRules(proposal.rules, attrs) : '…'}
        </p>
        <p className="text-control text-ink-muted">
          precision {wholePct(proposal.precision)} · recall {wholePct(proposal.recall)} · {count(proposal.member_count)} customers match
        </p>
        <p className="text-small text-ink-muted">
          Precision: share of matching customers who are in the cluster. Recall: share of the cluster the rules catch.
        </p>
      </div>

      <div className="flex items-end gap-2">
        <Field label="Segment name" className="flex-1" value={name} onChange={(e) => setName(e.target.value)} error={error} />
        <Button onClick={() => save.mutate()} disabled={!name.trim() || save.isPending || save.isSuccess || proposal.rules.length === 0}>
          Save as segment
        </Button>
      </div>
      {save.isSuccess && (
        <Alert tone="info" title="Saved.">
          <Link to={`/segments/${save.data.segment_id}`} className="text-primary underline">
            Open the segment
          </Link>{' '}
          — it is rule-based, so its members update with the data.
        </Alert>
      )}
    </Card>
  )
}

export default function Clustering() {
  const [k, setK] = useState(4)
  const [runK, setRunK] = useState<number | null>(null)

  const attrs = useQuery({ queryKey: ['attributes'], queryFn: () => api.get<Attributes>('/api/segments/attributes') })
  const elbow = useQuery({
    queryKey: ['elbow'],
    queryFn: () => api.post<ElbowPoint[]>('/api/clustering/elbow', {}),
    staleTime: Infinity,
  })
  const run = useQuery({
    queryKey: ['cluster-run', runK],
    queryFn: () => api.post<ClusterRun>('/api/clustering/run', { k: runK }),
    enabled: runK !== null,
    staleTime: Infinity,
  })
  const r = run.data

  return (
    <>
      <PageHeader title="Clustering" />

      <Card title="1. How many clusters?">
        <p className="text-control text-ink-muted">
          k-prototypes on behaviour and demographics. The cost falls as k grows; pick the k where it stops falling much (the elbow).
        </p>
        {elbow.isLoading && <Alert tone="info" title="Working out the elbow…">This fits seven clusterings and can take about 30 seconds.</Alert>}
        {elbow.isError && <Alert tone="danger" title="The elbow chart failed to load." />}
        {elbow.data && (
          <div className="h-56">
            <ResponsiveContainer>
              <LineChart data={elbow.data} margin={{ top: 8, right: 16, bottom: 8, left: 8 }}>
                <CartesianGrid stroke={COLORS.line} vertical={false} />
                <XAxis dataKey="k" tick={{ fontSize: 12, fill: COLORS.inkMuted }} label={{ value: 'k', position: 'insideBottomRight', offset: -4, fontSize: 12 }} />
                <YAxis domain={["auto", "auto"]} tickFormatter={(v: number) => count(v)} tick={{ fontSize: 12, fill: COLORS.inkMuted }} width={64} />
                <Tooltip formatter={(v) => count(Number(v))} labelFormatter={(v) => `k = ${v}`} />
                <ReferenceLine x={k} stroke={COLORS.primary} strokeDasharray="4 4" />
                <Line type="monotone" dataKey="cost" name="Cost" stroke={COLORS.primary} strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <Select
            label="Number of clusters (k)"
            className="w-48"
            value={String(k)}
            onChange={(e) => setK(Number(e.target.value))}
            options={KS.map((x) => ({ value: String(x), label: String(x) }))}
          />
          <Button variant="primary" onClick={() => setRunK(k)} disabled={run.isFetching}>
            {run.isFetching ? 'Clustering…' : 'Run clustering'}
          </Button>
          {run.isFetching && <span className="text-control text-ink-muted">About 10 seconds for 50,000 customers.</span>}
        </div>
      </Card>

      {run.isError && <Alert tone="danger" title="Clustering failed.">Try again; if it keeps failing, check the backend log.</Alert>}

      {r && (
        <>
          <Card title={`2. Map of ${r.k} clusters`}>
            <p className="text-control text-ink-muted">
              A sample of customers projected to two dimensions (PCA). Nearby points are similar; the axes have no units.
            </p>
            <div className="h-80">
              <ResponsiveContainer>
                <ScatterChart margin={{ top: 8, right: 16, bottom: 8, left: 8 }}>
                  <CartesianGrid stroke={COLORS.line} />
                  <XAxis type="number" dataKey="x" tick={false} name="PC1" />
                  <YAxis type="number" dataKey="y" tick={false} name="PC2" width={16} />
                  <ZAxis range={[16, 16]} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  {r.profiles.map((p) => (
                    <Scatter
                      key={p.cluster}
                      name={label(p.cluster)}
                      data={r.projection.filter((pt) => pt.cluster === p.cluster)}
                      fill={colorOf(p.cluster)}
                      fillOpacity={Math.min(1, SEGMENT_FILL_OPACITY * 5)}
                      isAnimationActive={false}
                    />
                  ))}
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <div className="grid grid-cols-[repeat(auto-fill,minmax(340px,1fr))] gap-6">
            {r.profiles.map((p) => (
              <ProfileCard
                key={`${r.run_id}-${p.cluster}`}
                profile={p}
                proposal={r.proposed.find((x) => x.cluster === p.cluster)!}
                runId={r.run_id}
                attrs={attrs.data}
              />
            ))}
          </div>
        </>
      )}
    </>
  )
}
