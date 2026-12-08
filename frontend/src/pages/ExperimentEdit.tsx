import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { api, ApiError } from '../api/client'
import type {
  Experiment,
  ExperimentSpec,
  Guardrail,
  PowerSuggestion,
  PriceRow,
  Segment,
  ValidationIssue,
} from '../api/types'
import { CORRIDOR_IDS } from '../api/types'
import { PriceChangeList } from '../components/PriceChangeList'
import { Alert, Button, Card, Checkbox, EmptyState, Field, PageHeader, Select, TextArea } from '../components/ui'
import { draftsOf, ruleOf, type DraftChange } from '../lib/experiments'
import { count, pct, wholePct } from '../lib/format'
import { useDebounced } from '../lib/useDebounced'

const DURATIONS = Array.from({ length: 12 }, (_, i) => (i + 1) * 7)
const VARIANT_NAMES = ['A', 'B', 'C']
const GUARDRAILS: { key: Guardrail; label: string }[] = [
  { key: 'send_rate', label: 'Send rate (transfers per customer)' },
  { key: 'churn', label: 'Churn' },
]

/** What the form holds: numbers as typed (strings), turned into a spec by `toSpec`. */
interface Form {
  name: string
  segmentIds: number[]
  eligiblePct: string
  controlPct: string
  variants: { name: string; sharePct: string; changes: DraftChange[] }[]
  hypothesis: string
  guardrails: Guardrail[]
  mdePct: string
  churnPp: string
  sendDropPct: string
  /** null: follow the power suggestion. */
  duration: number | null
  seed: number
}

const NEW_FORM: Form = {
  name: '',
  segmentIds: [],
  eligiblePct: '100',
  controlPct: '50',
  variants: [{ name: 'A', sharePct: '50', changes: [] }],
  hypothesis: '',
  guardrails: ['send_rate', 'churn'],
  mdePct: '',
  churnPp: '0.5',
  sendDropPct: '5',
  duration: null,
  seed: 42,
}

function fromSpec(s: ExperimentSpec): Form {
  const r = s.prereg.decision_rule
  const p = (x: number) => String(Math.round(x * 1000) / 10)
  return {
    name: s.name,
    segmentIds: s.segment_ids,
    eligiblePct: p(s.eligible_share),
    controlPct: p(s.control_share),
    variants: s.variants.map((v) => ({ name: v.name, sharePct: p(v.share), changes: draftsOf(v.changes) })),
    hypothesis: s.prereg.hypothesis,
    guardrails: s.prereg.guardrails,
    mdePct: r.mde_rel == null ? '' : p(r.mde_rel),
    churnPp: String(r.max_churn_increase_pp),
    sendDropPct: p(r.max_send_rate_drop_rel),
    duration: s.duration_days,
    seed: s.seed,
  }
}

function num(text: string): number | null {
  const t = text.trim().replace(',', '.')
  if (t === '') return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

/** The spec the backend gets, or the problems that stop us building one. */
function toSpec(f: Form, duration: number): { spec: ExperimentSpec | null; problems: ValidationIssue[] } {
  const problems: ValidationIssue[] = []
  const issue = (field: string, message: string) => problems.push({ corridor_id: '', field, message, severity: 'error' })
  const share = (text: string, field: string, label: string) => {
    const n = num(text)
    if (n === null || n <= 0 || n >= 100) issue(field, `${label} must be a percentage between 0 and 100.`)
    return (n ?? 0) / 100
  }
  if (!f.name.trim()) issue('name', 'Give the experiment a name.')
  if (f.segmentIds.length === 0) issue('segment_ids', 'Pick at least one segment.')
  const eligible = num(f.eligiblePct)
  if (eligible === null || eligible <= 0 || eligible > 100) issue('eligible_share', 'Eligible share must be above 0% and at most 100%.')
  const control = share(f.controlPct, 'control_share', 'Control share')
  const variants = f.variants.map((v, i) => ({
    name: v.name,
    share: share(v.sharePct, `variants.${i}.share`, `${v.name} share`),
    changes: v.changes.flatMap((d, j) => {
      const rule = ruleOf(d)
      if (!rule) {
        const what = d.value === null ? 'needs a value' : 'needs at least one corridor'
        issue(`variants.${v.name}.changes.${j}`, `${v.name} rule ${j + 1} ${what}.`)
      }
      return rule ? [rule] : []
    }),
  }))
  const mde = num(f.mdePct)
  const churn = num(f.churnPp)
  const drop = num(f.sendDropPct)
  if (churn === null || churn < 0) issue('prereg.decision_rule.max_churn_increase_pp', 'Max churn increase must be 0 or more.')
  if (drop === null || drop < 0 || drop > 100) issue('prereg.decision_rule.max_send_rate_drop_rel', 'Max send-rate drop must be 0–100%.')
  if (problems.length) return { spec: null, problems }
  return {
    spec: {
      name: f.name.trim(),
      segment_ids: f.segmentIds,
      eligible_share: (eligible ?? 100) / 100,
      control_share: control,
      variants,
      duration_days: duration,
      seed: f.seed,
      prereg: {
        hypothesis: f.hypothesis,
        primary_metric: 'gp_per_customer',
        guardrails: f.guardrails,
        decision_rule: {
          mde_rel: mde === null ? null : mde / 100,
          max_churn_increase_pp: churn ?? 0.5,
          max_send_rate_drop_rel: (drop ?? 5) / 100,
        },
      },
    },
    problems,
  }
}

/** Issues from a 422: our own `{issues}` or FastAPI's list of field errors. */
function issuesOf(err: unknown): ValidationIssue[] | null {
  if (!(err instanceof ApiError) || err.status !== 422) return null
  const detail = (err.body as { detail?: unknown } | null)?.detail
  if (detail && typeof detail === 'object' && 'issues' in detail) return (detail as { issues: ValidationIssue[] }).issues
  if (Array.isArray(detail)) {
    return detail.map((d: { loc?: unknown[]; msg?: string }) => ({
      corridor_id: '',
      field: (d.loc ?? []).slice(1).join('.'),
      message: d.msg ?? 'Not valid.',
      severity: 'error' as const,
    }))
  }
  return null
}

function IssueList({ issues }: { issues: ValidationIssue[] }) {
  const errors = issues.filter((i) => i.severity !== 'warning')
  const warnings = issues.filter((i) => i.severity === 'warning')
  return (
    <div className="flex flex-col gap-2">
      {errors.length > 0 && (
        <Alert tone="danger" title={`${errors.length} to fix before running.`}>
          <ul className="mt-1 list-disc pl-5">
            {errors.map((i, k) => (
              <li key={k}>{i.message}</li>
            ))}
          </ul>
        </Alert>
      )}
      {warnings.length > 0 && (
        <Alert tone="warning" title="Worth a look.">
          <ul className="mt-1 list-disc pl-5">
            {warnings.map((i, k) => (
              <li key={k}>{i.message}</li>
            ))}
          </ul>
        </Alert>
      )}
    </div>
  )
}

/** " with CUPED (variance −36%)" when the suggestion used CUPED (decision 24). */
function cupedNote(p: PowerSuggestion): string {
  return p.variance_reduction ? ` with CUPED (variance ${wholePct(-p.variance_reduction)})` : ''
}

/** The plain plan next to the CUPED one, so the gain is visible. */
function plainNote(p: PowerSuggestion): string {
  if (!p.variance_reduction) return ''
  return p.duration_days_plain != null
    ? ` Without CUPED: ${p.duration_days_plain} days.`
    : ' Without CUPED, no duration up to 84 days would be enough.'
}

export default function ExperimentEdit() {
  const { id } = useParams()
  const isNew = id === undefined
  const navigate = useNavigate()
  const qc = useQueryClient()

  const segments = useQuery({ queryKey: ['segments'], queryFn: () => api.get<Segment[]>('/api/segments') })
  const prices = useQuery({ queryKey: ['prices'], queryFn: () => api.get<PriceRow[]>('/api/prices') })
  const existing = useQuery({
    queryKey: ['experiment', id],
    queryFn: () => api.get<Experiment>(`/api/experiments/${id}`),
    enabled: !isNew,
    retry: false,
  })

  const [form, setForm] = useState<Form>(NEW_FORM)
  const [loaded, setLoaded] = useState(isNew)
  useEffect(() => {
    if (existing.data && !loaded) {
      setForm(fromSpec(existing.data.spec))
      setLoaded(true)
    }
  }, [existing.data, loaded])
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }))
  // Errors show for fields the user has left, or all of them once Run is pressed (decision 35).
  const [touched, setTouched] = useState<string[]>([])
  const [showAll, setShowAll] = useState(false)
  const touch = (...keys: string[]) => setTouched((t) => [...t, ...keys.filter((k) => !t.includes(k))])

  // --- Members per corridor of the chosen segments: the union size and the corridors to price ---
  const ids = form.segmentIds
  const corridors = useQuery({
    queryKey: ['segment-corridors', ids],
    queryFn: () => api.post<Record<string, number>>('/api/segments/corridors', { segment_ids: ids }),
    enabled: ids.length >= 1,
  })
  const union = ids.length === 0 ? 0 : corridors.data && Object.values(corridors.data).reduce((a, n) => a + n, 0)
  const targeted = ids.length > 0 && corridors.data ? Object.keys(corridors.data) : [...CORRIDOR_IDS]
  const hidden = (prices.data ?? []).filter((c) => !targeted.includes(c.corridor_id)).length

  // --- Power suggestion ---
  const mde = num(form.mdePct)
  const eligibleShare = (num(form.eligiblePct) ?? 100) / 100
  const controlShare = (num(form.controlPct) ?? 50) / 100
  const powerInput = useDebounced(
    { segment_ids: ids, eligible_share: eligibleShare, control_share: controlShare, variants_count: form.variants.length, mde_rel: (mde ?? 0) / 100 },
    300,
  )
  const power = useQuery({
    queryKey: ['power', powerInput],
    queryFn: () => api.post<PowerSuggestion>('/api/experiments/power', powerInput),
    enabled:
      loaded &&
      powerInput.segment_ids.length > 0 &&
      powerInput.mde_rel > 0 &&
      powerInput.control_share > 0 &&
      powerInput.control_share < 1 &&
      powerInput.eligible_share > 0 &&
      powerInput.eligible_share <= 1,
    retry: false,
  })
  const suggested = power.data?.duration_days ?? null
  const duration = form.duration ?? suggested ?? 28
  const underpowered = power.data !== undefined && (suggested === null || duration < suggested)

  // --- Validation, live ---
  const { spec, problems } = useMemo(() => toSpec(form, duration), [form, duration])
  const debouncedSpec = useDebounced(spec, 300)
  const validation = useQuery({
    queryKey: ['validate', debouncedSpec],
    queryFn: () => api.post<{ issues: ValidationIssue[] }>('/api/experiments/validate', debouncedSpec),
    enabled: loaded && debouncedSpec !== null,
    retry: false,
  })
  const serverIssues = validation.data?.issues ?? issuesOf(validation.error) ?? []
  const issues = spec ? serverIssues : problems
  const settled = spec !== null && debouncedSpec === spec && !validation.isFetching
  const hasErrors = issues.some((i) => i.severity !== 'warning')
  const shown = (i: ValidationIssue) =>
    i.severity === 'warning' || showAll || touched.some((t) => i.field === t || i.field.startsWith(`${t}.`))
  const visibleIssues = issues.filter(shown)
  const errorCount = issues.filter((i) => i.severity !== 'warning').length
  const errorFor = (field: string) => visibleIssues.find((i) => i.field === field && i.severity !== 'warning')?.message
  /** Messages for one variant's rules, by 0-based rule index (field `variants.<name>.changes.<j>`). */
  const ruleMessages = (name: string): Record<number, string> => {
    const out: Record<number, string> = {}
    const prefix = `variants.${name}.changes.`
    for (const i of visibleIssues) if (i.field.startsWith(prefix)) out[Number(i.field.slice(prefix.length))] ??= i.message
    return out
  }

  // --- Save and run ---
  const save = async (): Promise<number> => {
    if (!spec) throw new Error('spec is incomplete')
    if (isNew) return (await api.post<Experiment>('/api/experiments', spec)).experiment_id
    await api.put<Experiment>(`/api/experiments/${id}`, spec)
    return Number(id)
  }
  const saveDraft = useMutation({
    mutationFn: save,
    onSuccess: (eid) => {
      qc.invalidateQueries({ queryKey: ['experiments'] })
      if (isNew) navigate(`/experiments/${eid}/edit`, { replace: true })
    },
  })
  const run = useMutation({
    mutationFn: async () => {
      const eid = await save()
      await api.post(`/api/experiments/${eid}/run`, {})
      // The cache still holds this experiment as a draft (the editor loaded it), and the readout sends drafts back to
      // the editor: store the completed experiment first, so the readout opens on it.
      qc.setQueryData(['experiment', String(eid)], await api.get<Experiment>(`/api/experiments/${eid}`))
      return eid
    },
    onSuccess: (eid) => {
      qc.invalidateQueries({ queryKey: ['experiments'] })
      navigate(`/experiments/${eid}`)
    },
  })
  const runIssues = issuesOf(run.error)
  const onRun = () => {
    // While validation is still catching up, run anyway: the server checks again and its issues show in Checks.
    if (spec && !(settled && hasErrors)) {
      run.mutate()
      return
    }
    setShowAll(true)
    document.getElementById('checks')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }

  const breadcrumb = (
    <Link to="/experiments" className="text-primary hover:underline">
      Experiments
    </Link>
  )
  if (existing.isError) {
    return (
      <>
        <PageHeader breadcrumb={breadcrumb} title="Experiment" />
        <Alert tone="danger" title="No such experiment." />
      </>
    )
  }
  if (existing.data?.status === 'completed') return <Navigate to={`/experiments/${id}`} replace />

  const shareTotal = (num(form.controlPct) ?? 0) + form.variants.reduce((a, v) => a + (num(v.sharePct) ?? 0), 0)
  const setVariant = (i: number, patch: Partial<Form['variants'][number]>) =>
    set({ variants: form.variants.map((v, k) => (k === i ? { ...v, ...patch } : v)) })

  return (
    <>
      <PageHeader
        sticky
        breadcrumb={<>{breadcrumb} / {isNew ? 'New' : <span className="font-mono">{id}</span>}</>}
        title={isNew ? 'New experiment' : form.name || 'Experiment'}
        actions={
          <>
            <Button onClick={() => saveDraft.mutate()} disabled={!spec || saveDraft.isPending}>
              Save draft
            </Button>
            {showAll && errorCount > 0 && (
              <a href="#checks" className="text-control font-semibold text-verdict-stop hover:underline">
                {errorCount} to fix
              </a>
            )}
            <Button variant="primary" onClick={onRun} disabled={run.isPending || (showAll && hasErrors)}>
              {run.isPending ? 'Running…' : 'Run experiment'}
            </Button>
          </>
        }
      />

      {/* 1. Name and segments */}
      <Card title="1. Name and who is in it">
        <Field
          label="Name"
          value={form.name}
          onChange={(e) => set({ name: e.target.value })}
          onBlur={() => touch('name')}
          error={errorFor('name')}
          placeholder="e.g. UK FX +15 bps"
        />
        <fieldset className="flex flex-col gap-2">
          <legend className="pb-1.5 text-control font-semibold text-ink-muted">Segments (customers in any of them)</legend>
          {segments.data?.length === 0 && (
            <EmptyState
              title="No segments yet."
              action={
                <Link to="/segments/new" className="text-control font-semibold text-primary hover:underline">
                  Create a segment
                </Link>
              }
            >
              An experiment tests prices on the customers in one or more segments.
            </EmptyState>
          )}
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {segments.data?.map((s) => (
              <Checkbox
                key={s.segment_id}
                label={
                  <>
                    {s.name} <span className="text-ink-muted">({count(s.member_count)})</span>
                  </>
                }
                checked={ids.includes(s.segment_id)}
                onChange={(on) => {
                  touch('segment_ids')
                  set({ segmentIds: on ? [...ids, s.segment_id] : ids.filter((x) => x !== s.segment_id) })
                }}
              />
            ))}
          </div>
          {errorFor('segment_ids') && <span className="text-small text-verdict-stop">{errorFor('segment_ids')}</span>}
          <div className="text-control text-ink-muted">
            {ids.length === 0
              ? 'No segments picked.'
              : union === undefined
                ? 'Counting…'
                : `${count(union)} customers in the union${ids.length > 1 ? ', each counted once' : ''}.`}
          </div>
        </fieldset>
      </Card>

      {/* 2. Eligible share and split */}
      <Card title="2. Eligible share and split">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-4">
          <Field
            label="Eligible share"
            suffix="%"
            inputMode="decimal"
            value={form.eligiblePct}
            onChange={(e) => set({ eligiblePct: e.target.value })}
            onBlur={() => touch('eligible_share')}
            error={errorFor('eligible_share')}
            hint={union ? `${count(Math.round(union * eligibleShare))} customers in the test` : undefined}
          />
          <Field
            label="Control"
            suffix="%"
            inputMode="decimal"
            value={form.controlPct}
            onChange={(e) => set({ controlPct: e.target.value })}
            onBlur={() => touch('control_share')}
            error={errorFor('control_share')}
          />
          {form.variants.map((v, i) => (
            <Field
              key={v.name}
              label={`Variant ${v.name}`}
              suffix="%"
              inputMode="decimal"
              value={v.sharePct}
              onChange={(e) => setVariant(i, { sharePct: e.target.value })}
              onBlur={() => touch('control_share', `variants.${i}.share`)}
              error={errorFor(`variants.${i}.share`)}
            />
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className={`text-control ${Math.abs(shareTotal - 100) > 0.01 ? 'font-semibold text-verdict-stop' : 'text-ink-muted'}`}>
            Arms add up to {pct(shareTotal / 100)}.
          </span>
          {form.variants.length < 3 && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => set({ variants: [...form.variants, { name: VARIANT_NAMES[form.variants.length], sharePct: '0', changes: [] }] })}
            >
              <Plus size={16} aria-hidden="true" /> Add variant
            </Button>
          )}
          {form.variants.length > 1 && (
            <Button size="sm" variant="ghost" onClick={() => set({ variants: form.variants.slice(0, -1) })}>
              <Trash2 size={16} aria-hidden="true" /> Remove variant {form.variants[form.variants.length - 1].name}
            </Button>
          )}
        </div>
      </Card>

      {/* 3. Variant prices */}
      <Card title="3. Variant prices">
        <p className="text-control text-ink-muted">
          Each variant's prices are a list of changes, applied top to bottom: a new price replaces the price so far, ± amount
          and ± % build on it. The table shows what each corridor will charge and which changes set it.
          {hidden > 0 &&
            ` ${hidden} ${hidden === 1 ? 'corridor has' : 'corridors have'} no customers in these segments and ${hidden === 1 ? 'is' : 'are'} not shown.`}
        </p>
        {form.variants.map((v, i) => (
          <div key={v.name} className="flex flex-col gap-2">
            <h3 className="text-body font-semibold">Variant {v.name}</h3>
            <PriceChangeList
              name={v.name}
              base={prices.data ?? []}
              targetedCorridors={targeted}
              value={v.changes}
              warnings={ruleMessages(v.name)}
              onChange={(changes) => {
                touch('variants')
                setVariant(i, { changes })
              }}
            />
          </div>
        ))}
      </Card>

      {/* 4. Pre-registration */}
      <Card title="4. Pre-registration">
        <TextArea
          label="Hypothesis"
          value={form.hypothesis}
          onChange={(e) => set({ hypothesis: e.target.value })}
          onBlur={() => touch('prereg.hypothesis')}
          error={errorFor('prereg.hypothesis')}
          placeholder="e.g. A 15 bps higher FX margin in the UK raises GP per customer without hurting send rate."
          hint="Primary metric: gross profit per eligible customer."
        />
        <fieldset className="flex flex-col gap-2">
          <legend className="pb-1.5 text-control font-semibold text-ink-muted">Guardrails</legend>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {GUARDRAILS.map((g) => (
              <Checkbox
                key={g.key}
                label={g.label}
                checked={form.guardrails.includes(g.key)}
                onChange={(on) => {
                  touch('prereg.guardrails')
                  set({ guardrails: on ? [...form.guardrails, g.key] : form.guardrails.filter((x) => x !== g.key) })
                }}
              />
            ))}
          </div>
          {errorFor('prereg.guardrails') && <span className="text-small text-verdict-stop">{errorFor('prereg.guardrails')}</span>}
        </fieldset>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4">
          <Field
            label="Minimum detectable effect"
            suffix="%"
            inputMode="decimal"
            value={form.mdePct}
            onChange={(e) => set({ mdePct: e.target.value })}
            onBlur={() => touch('prereg.decision_rule.mde_rel')}
            error={errorFor('prereg.decision_rule.mde_rel')}
            hint="Smallest lift in GP per customer worth acting on."
          />
          <Field
            label="Max churn increase"
            suffix="pp"
            inputMode="decimal"
            value={form.churnPp}
            onChange={(e) => set({ churnPp: e.target.value })}
            onBlur={() => touch('prereg.decision_rule.max_churn_increase_pp')}
            error={errorFor('prereg.decision_rule.max_churn_increase_pp')}
            hint="Stop if churn rises more than this."
          />
          <Field
            label="Max send-rate drop"
            suffix="%"
            inputMode="decimal"
            value={form.sendDropPct}
            onChange={(e) => set({ sendDropPct: e.target.value })}
            onBlur={() => touch('prereg.decision_rule.max_send_rate_drop_rel')}
            error={errorFor('prereg.decision_rule.max_send_rate_drop_rel')}
            hint="Stop if customers send this much less."
          />
        </div>
        <p className="text-control text-ink-muted">
          Verdict, in order: <strong>Stop</strong> if GP is clearly down or a guardrail is breached; <strong>Scale</strong> if GP is clearly up by
          at least the MDE and every guardrail is shown to stay within its limit; <strong>Hold</strong> if the effect is clearly smaller than the MDE either way; otherwise <strong>Unclear</strong>.
        </p>
      </Card>

      {/* 5. Duration */}
      <Card title="5. Duration">
        <div className="flex flex-wrap items-end gap-4">
          <Select
            label="Duration"
            className="w-48"
            value={String(duration)}
            onChange={(e) => set({ duration: Number(e.target.value) })}
            options={DURATIONS.map((d) => ({ value: String(d), label: `${d} days (${d / 7} wk)` }))}
          />
          {form.duration !== null && suggested !== null && form.duration !== suggested && (
            <Button variant="ghost" onClick={() => set({ duration: null })}>
              Use the suggestion
            </Button>
          )}
        </div>
        <div className="text-control text-ink-muted">
          {mde === null || mde <= 0
            ? 'Set the MDE to get a suggested duration.'
            : ids.length === 0
              ? 'Pick a segment to get a suggested duration.'
              : power.isFetching && !power.data
                ? 'Working out the duration…'
                : power.data
                  ? suggested !== null
                    ? `Suggested: ${suggested} days${cupedNote(power.data)}. Needs ${count(power.data.required_per_arm)} customers per arm; ${count(power.data.available_per_arm)} available.${plainNote(power.data)}`
                    : `No duration up to 84 days is enough: even 84 days needs ${count(power.data.required_per_arm)} per arm; ${count(power.data.available_per_arm)} available.`
                  : null}
        </div>
        {underpowered && (
          <Alert tone="warning" title="Underpowered.">
            {suggested === null
              ? 'This test is unlikely to detect the MDE at any duration. Widen the segments, raise the eligible share, or accept a larger MDE.'
              : `At ${duration} days the test is unlikely to detect a ${mde}% lift; the suggestion is ${suggested} days.`}
          </Alert>
        )}
      </Card>

      {/* 6. Checks */}
      <Card id="checks" title="6. Checks" className="scroll-mt-32">
        {issues.length === 0 && settled ? (
          <Alert tone="info" title="Ready to run.">
            Membership is frozen at launch; the run takes a few seconds.
          </Alert>
        ) : visibleIssues.length > 0 ? (
          <IssueList issues={visibleIssues} />
        ) : (
          <p className="text-control text-ink-muted">
            {validation.isFetching ? 'Checking…' : 'Problems show here as you fill in the form, and all of them when you press Run experiment.'}
          </p>
        )}
        {runIssues && <IssueList issues={runIssues} />}
        {run.isError && !runIssues && <Alert tone="danger" title="The run failed.">Try again; if it keeps failing, check the backend log.</Alert>}
        {saveDraft.isSuccess && !isNew && <Alert tone="info" title="Draft saved." />}
      </Card>
    </>
  )
}
