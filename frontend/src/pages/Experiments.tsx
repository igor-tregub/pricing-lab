import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { api } from '../api/client'
import type { ExperimentSummary } from '../api/types'
import { DataTable, type Column } from '../components/DataTable'
import { VerdictBadge } from '../components/VerdictBadge'
import { Copy } from 'lucide-react'
import { Alert, Badge, Card, IconButton, PageHeader } from '../components/ui'
import { day } from '../lib/format'
import { useDuplicateExperiment } from '../lib/useDuplicateExperiment'

function href(e: ExperimentSummary): string {
  return e.status === 'draft' ? `/experiments/${e.experiment_id}/edit` : `/experiments/${e.experiment_id}`
}

const BASE_COLUMNS: Column<ExperimentSummary>[] = [
  {
    key: 'name',
    header: 'Experiment',
    render: (e) => (
      <Link to={href(e)} className="font-medium text-primary hover:underline">
        {e.name}
      </Link>
    ),
  },
  {
    key: 'status',
    header: 'Status',
    render: (e) => (e.status === 'draft' ? <Badge>Draft</Badge> : <Badge tone="info">Completed</Badge>),
  },
  { key: 'segments', header: 'Segments', render: (e) => e.segment_names.join(', ') },
  { key: 'variants', header: 'Variants', render: (e) => e.variants.join(', ') },
  { key: 'duration', header: 'Days', numeric: true, render: (e) => e.duration_days },
  {
    key: 'verdicts',
    header: 'Verdict',
    render: (e) =>
      e.verdicts ? (
        <span className="flex flex-wrap gap-2">
          {Object.entries(e.verdicts).map(([arm, v]) => (
            <span key={arm} className="flex items-center gap-1">
              {Object.keys(e.verdicts ?? {}).length > 1 && <span className="text-control text-ink-muted">{arm}</span>}
              <VerdictBadge verdict={v} />
            </span>
          ))}
        </span>
      ) : (
        <span className="text-ink-subtle">–</span>
      ),
  },
  {
    key: 'date',
    header: 'Run on',
    render: (e) => (e.run_at ? day(e.run_at.slice(0, 10)) : <span className="text-ink-subtle">Not run</span>),
  },
]

export default function Experiments() {
  const list = useQuery({ queryKey: ['experiments'], queryFn: () => api.get<ExperimentSummary[]>('/api/experiments') })
  const duplicate = useDuplicateExperiment()
  const columns: Column<ExperimentSummary>[] = [
    ...BASE_COLUMNS,
    {
      key: 'actions',
      header: '',
      render: (e) => (
        <IconButton
          icon={Copy}
          aria-label={`Duplicate ${e.name}`}
          disabled={duplicate.isPending}
          onClick={() => duplicate.mutate(e.experiment_id)}
        />
      ),
    },
  ]
  return (
    <>
      <PageHeader
        title="Experiments"
        actions={
          <Link
            to="/experiments/new"
            className="inline-flex h-10 items-center rounded-control border border-primary bg-primary px-4 text-body font-semibold text-white hover:bg-primary-hover"
          >
            New experiment
          </Link>
        }
      />
      {duplicate.isError && <Alert tone="danger" title="Couldn't duplicate the experiment." />}
      <Card>
        <DataTable
          caption="Experiments"
          columns={columns}
          rows={list.data ?? []}
          rowKey={(e) => e.experiment_id}
          loading={list.isLoading}
          empty="No experiments yet. Start one to test a price change on a segment."
        />
      </Card>
    </>
  )
}
