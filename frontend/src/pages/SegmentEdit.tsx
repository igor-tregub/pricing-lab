import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api, ApiError } from '../api/client'
import type { Attributes, Rule, Segment, Summary } from '../api/types'
import { RuleEditor } from '../components/RuleEditor'
import { Alert, Badge, Button, Card, Field, PageHeader } from '../components/ui'
import { count, pct } from '../lib/format'
import { describeRules } from '../lib/rules'
import { useDebounced } from '../lib/useDebounced'

function detail(err: unknown): string | null {
  if (!(err instanceof ApiError)) return null
  const d = (err.body as { detail?: unknown } | null)?.detail
  if (typeof d === 'string') return d
  return 'Some values are missing or not valid.'
}

export default function SegmentEdit() {
  const { id } = useParams()
  const isNew = id === undefined
  const navigate = useNavigate()
  const qc = useQueryClient()

  const attrs = useQuery({ queryKey: ['attributes'], queryFn: () => api.get<Attributes>('/api/segments/attributes') })
  const summary = useQuery({ queryKey: ['summary'], queryFn: () => api.get<Summary>('/api/summary') })
  const existing = useQuery({
    queryKey: ['segment', id],
    queryFn: () => api.get<Segment>(`/api/segments/${id}`),
    enabled: !isNew,
    retry: false,
  })

  const [name, setName] = useState('')
  const [rules, setRules] = useState<Rule[]>([])
  const [loaded, setLoaded] = useState(isNew)
  useEffect(() => {
    if (existing.data && !loaded) {
      setName(existing.data.name)
      setRules(existing.data.rules)
      setLoaded(true)
    }
  }, [existing.data, loaded])

  const debouncedRules = useDebounced(rules, 300)
  const preview = useQuery({
    queryKey: ['preview', debouncedRules],
    queryFn: () => api.post<{ member_count: number }>('/api/segments/preview', { rules: debouncedRules }),
    enabled: loaded,
    retry: false,
    placeholderData: (prev) => prev,
  })

  const save = useMutation({
    mutationFn: () =>
      isNew ? api.post<Segment>('/api/segments', { name, rules }) : api.put<Segment>(`/api/segments/${id}`, { name, rules }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['segments'] })
      navigate('/segments')
    },
  })

  const breadcrumb = (
    <Link to="/segments" className="text-primary hover:underline">
      Segments
    </Link>
  )
  if (existing.isError) {
    return (
      <>
        <PageHeader breadcrumb={breadcrumb} title="Segment" />
        <Alert tone="danger" title="No such segment." />
      </>
    )
  }

  const base = summary.data?.customers ?? 0
  const previewError = detail(preview.error)
  const n = preview.data?.member_count

  return (
    <>
      <PageHeader
        breadcrumb={<>{breadcrumb} / {isNew ? 'New' : <span className="font-mono">{id}</span>}</>}
        title={isNew ? 'New segment' : name || 'Segment'}
        status={existing.data?.source === 'cluster' ? <Badge tone="info">From clustering</Badge> : undefined}
        actions={
          <>
            <Link to="/segments" className="inline-flex h-10 items-center rounded-control px-4 text-body font-semibold text-primary hover:bg-primary-tint">
              Cancel
            </Link>
            <Button variant="primary" disabled={!name.trim() || save.isPending || !loaded} onClick={() => save.mutate()}>
              Save segment
            </Button>
          </>
        }
      />
      {save.isError && <Alert tone="danger" title="Not saved.">{detail(save.error) ?? 'The server rejected the segment.'}</Alert>}
      <div className="grid grid-cols-[minmax(0,2fr)_minmax(240px,1fr)] items-start gap-6">
        <Card title="Definition">
          <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. UK high value" className="max-w-md" />
          <div className="flex flex-col gap-2">
            <span className="text-control font-semibold text-ink-muted">Customers who match all of these rules</span>
            {attrs.data && <RuleEditor value={rules} onChange={setRules} attributes={attrs.data} />}
          </div>
        </Card>
        <Card title="Members now">
          {previewError ? (
            <Alert tone="warning" title="Can't count yet.">{previewError}</Alert>
          ) : (
            <>
              <div className={`text-display font-bold ${preview.isFetching ? 'opacity-60' : ''}`} aria-live="polite">
                {n === undefined ? '–' : count(n)}
              </div>
              <div className="text-body text-ink-muted">{n !== undefined && base ? `${pct(n / base)} of ${count(base)} customers` : ' '}</div>
            </>
          )}
          {attrs.data && <p className="font-mono text-control text-ink-muted">{describeRules(rules, attrs.data)}</p>}
          <p className="text-control text-ink-muted">Membership is worked out from the rules each time, so it follows the data.</p>
        </Card>
      </div>
    </>
  )
}
