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
import type { Attributes, ClusterAttribute, ClusterProfile, ClusterRun, ElbowPoint, ProposedRules, Segment } from '../api/types'
import { Alert, Badge, Button, Card, CheckboxGroup, Field, PageHeader, Select } from '../components/ui'
import { corridor, count, decimal, money, pct, wholePct } from '../lib/format'
import { describeRules } from '../lib/rules'
import { COLORS, SEGMENT_COLORS, SEGMENT_FILL_OPACITY } from '../lib/tokens'

const KS = [2, 3, 4, 5, 6, 7, 8]
const GROUP_TITLES: Record<ClusterAttribute['group'], string> = { behaviour: 'Behaviour', demographics: 'Demographics' }
const ALGORITHM_NOTE = {
  'k-means': 'numbers only',
  'k-modes': 'categories only',
  'k-prototypes': 'numbers and categories',
} as const

/** Numbers only → k-means, categories only → k-modes, both → k-prototypes (decision 32). */
function algorithmOf(selected: string[], list: ClusterAttribute[]): keyof typeof ALGORITHM_NOTE {
  const kinds = new Set(list.filter((a) => selected.includes(a.name)).map((a) => a.kind))
  return kinds.size === 2 ? 'k-prototypes' : kinds.has('category') ? 'k-modes' : 'k-means'
}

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
  const [picked, setPicked] = useState<string[] | null>(null) // null until the user changes it: all attributes

  const attrs = useQuery({ queryKey: ['attributes'], queryFn: () => api.get<Attributes>('/api/segments/attributes') })
  const list = useQuery({ queryKey: ['cluster-attributes'], queryFn: () => api.get<ClusterAttribute[]>('/api/clustering/attributes') })
  // Mutations, not queries: nothing is cached, and a new selection starts from a clean page (decision 32).
  const elbow = useMutation({ mutationFn: (attributes: string[]) => api.post<ElbowPoint[]>('/api/clustering/elbow', { attributes }) })
  const run = useMutation({ mutationFn: (body: { k: number; attributes: string[] }) => api.post<ClusterRun>('/api/clustering/run', body) })
  const r = run.data

  const all = list.data?.map((a) => a.name) ?? []
  const selected = picked ?? all
  const labelOf = (name: string) => attrs.data?.[name]?.label ?? name
  const groups = (Object.keys(GROUP_TITLES) as ClusterAttribute['group'][]).map((g) => ({
    title: GROUP_TITLES[g],
    options: (list.data ?? []).filter((a) => a.group === g).map((a) => ({ value: a.name, label: labelOf(a.name) })),
  }))
  const select = (next: string[]) => {
    setPicked(next)
    elbow.reset()
    run.reset()
  }
  const none = selected.length === 0
  const algo = list.data && !none ? algorithmOf(selected, list.data) : null

  return (
    <>
      <PageHeader title="Clustering" />

      <Card title="1. Attributes">
        <p className="text-control text-ink-muted">
          Choose what the customers are grouped on. Numbers only use k-means, categories only k-modes, a mix k-prototypes.
        </p>
        {list.isError && <Alert tone="danger" title="The attributes failed to load." />}
        {list.data && (
          <CheckboxGroup
            label="Attributes"
            groups={groups}
            presets={[{ label: 'Behaviour only', values: list.data.filter((a) => a.group === 'behaviour').map((a) => a.name) }]}
            value={selected}
            onChange={select}
            hint={none ? 'Select at least one attribute.' : `${selected.length} selected: ${algo} (${ALGORITHM_NOTE[algo!]}).`}
          />
        )}
      </Card>

      <Card title="2. How many clusters?">
        <p className="text-control text-ink-muted">
          Optional: the elbow chart fits k = 2 to 8 on the selected attributes. The cost falls as k grows; pick the k where it stops
          falling much (the elbow).
        </p>
        <div>
          <Button onClick={() => elbow.mutate(selected)} disabled={none || !list.data || elbow.isPending}>
            {elbow.isPending ? 'Working out the elbow…' : 'Show elbow chart'}
          </Button>
        </div>
        {elbow.isPending && (
          <Alert tone="info" title="Working out the elbow…">
            {algo === 'k-prototypes' ? 'A mix of numbers and categories takes about 30 seconds.' : 'This takes a few seconds.'}
          </Alert>
        )}
        {elbow.isError && <Alert tone="danger" title="The elbow chart failed to load." />}
        {elbow.data && (
          <div className="h-56" role="img" aria-label="Elbow chart: clustering cost by number of clusters">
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
          <Button variant="primary" onClick={() => run.mutate({ k, attributes: selected })} disabled={none || !list.data || run.isPending}>
            {run.isPending ? 'Clustering…' : 'Run clustering'}
          </Button>
          {run.isPending && (
            <span className="text-control text-ink-muted">
              {algo === 'k-prototypes' ? 'About 10 seconds for 50,000 customers.' : 'A few seconds.'}
            </span>
          )}
        </div>
      </Card>

      {run.isError && <Alert tone="danger" title="Clustering failed.">Try again; if it keeps failing, check the backend log.</Alert>}

      {r && (
        <>
          <Card title={`3. Map of ${r.k} clusters`}>
            <p className="text-control text-ink-muted">
              {r.algorithm} on {r.attributes.length} attributes: {r.attributes.map(labelOf).join(', ')}.
            </p>
            <p className="text-control text-ink-muted">
              A sample of customers projected to two dimensions (PCA) using those attributes. Nearby points are similar; the axes have
              no units.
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
