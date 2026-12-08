import { FlaskConical, Pencil, Trash2, UsersRound } from 'lucide-react'
import { useState } from 'react'
import {
  bps,
  compactMoney,
  compactRange,
  count,
  effect,
  interval,
  money,
  pct,
  numInterval,
  pp,
  ppInterval,
  signedBps,
  signedMoney,
  signedNumber,
} from '../lib/format'
import { MetricCI } from '../components/MetricCI'
import { VerdictBadge } from '../components/VerdictBadge'
import { ARM_COLORS, SEGMENT_COLORS, VERDICT_STYLES, type Verdict } from '../lib/tokens'
import {
  Alert,
  Badge,
  Button,
  Card,
  ChapterLabel,
  Checkbox,
  CheckboxGroup,
  ConfirmDialog,
  Disclosure,
  EmptyState,
  Field,
  IconButton,
  InlineSelect,
  NumberCell,
  PageHeader,
  Select,
  Stat,
  Table,
  TableHead,
  Tabs,
  Td,
  TextArea,
  Th,
  Tr,
  UnitToggle,
} from '../components/ui'

/** Tailwind needs literal class names, so each swatch names its class and value. */
const SWATCHES: { group: string; items: { name: string; cls: string; value: string; note: string }[] }[] = [
  {
    group: 'Neutrals',
    items: [
      { name: 'ink', cls: 'bg-ink', value: '#0F172A', note: 'Text' },
      { name: 'ink-muted', cls: 'bg-ink-muted', value: '#334155', note: 'Labels' },
      { name: 'ink-subtle', cls: 'bg-ink-subtle', value: '#64748B', note: 'Hints, ≥ 14 px' },
      { name: 'line', cls: 'bg-line', value: '#E2E8F0', note: 'Borders' },
      { name: 'line-strong', cls: 'bg-line-strong', value: '#94A3B8', note: 'Control borders, 2.6:1' },
      { name: 'canvas', cls: 'bg-canvas', value: '#F8FAFC', note: 'Page background' },
      { name: 'surface', cls: 'bg-surface', value: '#FFFFFF', note: 'Cards' },
    ],
  },
  {
    group: 'Primary',
    items: [
      { name: 'primary', cls: 'bg-primary', value: '#1D4ED8', note: 'Clickable things only' },
      { name: 'primary-hover', cls: 'bg-primary-hover', value: '#1E40AF', note: 'Hover, pressed' },
      { name: 'primary-tint', cls: 'bg-primary-tint', value: '#EFF6FF', note: 'Selected rows' },
    ],
  },
]

const VERDICTS: Verdict[] = ['scale', 'hold', 'stop', 'unclear']

const NUMBERS: [string, string][] = [
  ['bps(45)', bps(45)],
  ['signedBps(15)', signedBps(15)],
  ['signedBps(-25)', signedBps(-25)],
  ['money(1.99)', money(1.99)],
  ['signedMoney(0.21)', signedMoney(0.21)],
  ['effect(0.21, 0.061)', effect(0.21, 0.061)],
  ['interval(0.05, 0.37)', interval(0.05, 0.37)],
  ['interval(-0.41, 0.37)', interval(-0.41, 0.37)],
  ['pct(0.314)', pct(0.314)],
  ['pp(-0.005)', pp(-0.005)],
  ['count(50000)', count(50000)],
  ['compactMoney(412000)', compactMoney(412000)],
  ['compactMoney(2910000)', compactMoney(2_910_000)],
  ['compactRange(−18200, 2284.41)', compactRange(-18_200, 2284.41)],
  ['signedNumber(0.523)', signedNumber(0.523)],
  ['ppInterval(-0.005, 0.012)', ppInterval(-0.005, 0.012)],
  ['numInterval(-0.25, 0.1)', numInterval(-0.25, 0.1)],
]

const est = (diff: number, lo: number, hi: number, base: number) => ({
  diff, rel: diff / base, ci_low: lo, ci_high: hi, rel_ci_low: lo / base, rel_ci_high: hi / base,
})

function DialogDemo() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)}>
        Regenerate data…
      </Button>
      <ConfirmDialog
        open={open}
        title="Regenerate the data?"
        confirmLabel="Delete experiments and regenerate"
        danger
        onCancel={() => setOpen(false)}
        onConfirm={() => setOpen(false)}
      >
        This deletes all experiments. Segment definitions are kept.
      </ConfirmDialog>
    </>
  )
}

function Swatch({ cls, name, value, note }: { cls: string; name: string; value: string; note: string }) {
  return (
    <div className="flex flex-col gap-2">
      <div className={`h-14 rounded-control border border-line ${cls}`} />
      <div>
        <div className="font-mono text-small text-ink">{name}</div>
        <div className="text-small text-ink-muted">
          {value} · {note}
        </div>
      </div>
    </div>
  )
}

function RawSwatch({ color, name }: { color: string; name: string }) {
  return (
    <div className="flex items-center gap-2 text-control font-medium">
      {/* Chart colours come from tokens.ts, so they are applied inline here, as charts do. */}
      <span className="h-3 w-3 rounded-sm" style={{ background: color }} />
      {name} <span className="font-mono text-small text-ink-muted">{color}</span>
    </div>
  )
}

export default function StyleGuide() {
  const [tab, setTab] = useState('readout')
  const [checked, setChecked] = useState(['amount', 'freq', 'age', 'gender'])
  const [box, setBox] = useState(true)
  const [unit, setUnit] = useState('pct')

  return (
    <div className="flex max-w-6xl flex-col gap-6">
      <PageHeader
        breadcrumb="Design system"
        title="Style guide"
        status={<Badge tone="info">Task 1b</Badge>}
        actions={<Button variant="secondary">Secondary action</Button>}
      />

      <Card title="Colour tokens">
        {SWATCHES.map((g) => (
          <div key={g.group} className="flex flex-col gap-3">
            <div className="label">{g.group}</div>
            <div className="grid grid-cols-7 gap-4">
              {g.items.map((s) => (
                <Swatch key={s.name} {...s} />
              ))}
            </div>
          </div>
        ))}
        <div className="flex flex-col gap-3">
          <div className="label">Verdicts and states</div>
          <div className="grid grid-cols-4 gap-4">
            {VERDICTS.map((v) => {
              const s = VERDICT_STYLES[v]
              const Icon = s.icon
              return (
                <div key={v} className="flex flex-col gap-2">
                  <span
                    className="inline-flex h-7 w-fit items-center gap-1.5 rounded-full px-3 text-control font-semibold"
                    style={{ background: s.bg, color: s.fg }}
                  >
                    <Icon size={14} strokeWidth={2.5} aria-hidden="true" />
                    {s.label}
                  </span>
                  <span className="font-mono text-small text-ink-muted">
                    verdict-{v} {s.fg} / {s.bg}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
        <div className="flex flex-col gap-3">
          <div className="label">Chart colours (tokens.ts)</div>
          <div className="flex flex-wrap gap-6">
            {Object.entries(ARM_COLORS).map(([arm, c]) => (
              <RawSwatch key={arm} color={c} name={arm === 'control' ? 'Control (dashed)' : `Variant ${arm}`} />
            ))}
          </div>
          <div className="flex flex-wrap gap-6">
            {SEGMENT_COLORS.map((c, i) => (
              <RawSwatch key={c} color={c} name={`Segment ${i + 1}`} />
            ))}
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-6">
        <Card title="Type">
          <div className="text-display font-bold">Display 28/36</div>
          <div className="text-h1 font-semibold">Heading 1 · 22/28</div>
          <div className="text-h2 font-semibold">Heading 2 · 17/24</div>
          <div className="text-body">Body 14/20. Inter everywhere, tabular numbers: 1,234.56</div>
          <div className="text-small text-ink-muted">Small 12/16 for notes and axis ticks</div>
          <div className="label">Label 12/16 uppercase</div>
          <div className="font-mono text-control">EXP-004 · corridor_id eq "UK-PL"</div>
        </Card>

        <Card title="Numbers (lib/format.ts)">
          <table className="w-full text-body">
            <tbody>
              {NUMBERS.map(([call, out]) => (
                <tr key={call} className="border-b border-line last:border-0">
                  <td className="py-1.5 font-mono text-small text-ink-muted">{call}</td>
                  <td className="py-1.5 text-right font-medium">{out}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>

      <div className="grid grid-cols-2 gap-6">
        <Card title="Button">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary">Launch experiment</Button>
            <Button variant="secondary">Save draft</Button>
            <Button variant="ghost">Cancel</Button>
            <Button variant="danger">Stop experiment</Button>
            <Button variant="primary" disabled>
              Disabled
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" size="sm">
              Small primary
            </Button>
            <Button variant="secondary" size="sm">
              Small secondary
            </Button>
            <Button variant="ghost" size="sm">
              Small ghost
            </Button>
          </div>
          <p className="text-control text-ink-muted">
            One primary per screen, in the page header. On a long form the header is <code>sticky</code>, so the primary action
            stays in reach (New experiment).
          </p>
        </Card>

        <Card title="Field and Select">
          <div className="grid grid-cols-3 gap-4">
            <Field label="Experiment name" defaultValue="UK→PL fee +€0.50" />
            <Field label="FX margin" type="number" suffix="bps" defaultValue="60" hint="+15 bps vs default 45" />
            <Select
              label="Primary metric"
              options={[
                { value: 'gp', label: 'GP per eligible customer' },
                { value: 'transfers', label: 'Transfers per customer' },
              ]}
            />
          </div>
          <div className="grid grid-cols-3 gap-4">
            <Field label="Fixed fee" suffix="€" defaultValue="-0.20" error="Fee can't be negative." />
            <Field label="Disabled" defaultValue="Locked after launch" disabled />
          </div>
        </Card>

        <Card title="NumberCell (editable table cells)">
          <div className="flex flex-wrap items-center gap-3">
            <NumberCell label="Example fee" suffix="€" defaultValue="0.99" />
            <NumberCell label="Example FX changed" suffix="bps" defaultValue="60" changed />
            <NumberCell label="Example invalid" suffix="bps" defaultValue="10" invalid />
          </div>
        </Card>

        <Card title="UnitToggle (the unit of a number beside it)">
          <div className="flex items-center gap-2">
            <UnitToggle label="Example unit" options={[{ value: 'eur', label: '€' }, { value: 'pct', label: '%' }]} value={unit} onChange={setUnit} />
            <NumberCell label="Example change" suffix={unit === 'pct' ? '± %' : '± €'} defaultValue="10" changed />
          </div>
          <p className="text-small text-ink-muted">Switching the unit clears the number, so it is never silently re-read.</p>
        </Card>

        <Card title="CheckboxGroup (multi-select)">
          <CheckboxGroup
            label="Attributes"
            groups={[
              { title: 'Behaviour', options: [{ value: 'amount', label: 'Average amount (€)' }, { value: 'freq', label: 'Transfers per month' }] },
              { title: 'Demographics', options: [{ value: 'age', label: 'Age' }, { value: 'gender', label: 'Gender' }] },
            ]}
            value={checked}
            onChange={setChecked}
            hint={`${checked.length} selected.`}
          />
        </Card>

        <Card title="Checkbox">
          <div className="flex flex-col gap-1">
            <Checkbox label="Send rate (transfers per customer)" checked={box} onChange={setBox} />
            <Checkbox label="Churn" checked={!box} onChange={(c) => setBox(!c)} />
            <Checkbox label="Disabled" checked={false} onChange={() => {}} disabled />
          </div>
          <div className="flex items-center gap-2 text-body">
            <Checkbox label="Compare UK senders" hideLabel checked={box} onChange={setBox} /> Label hidden, still named, 24 px target
          </div>
        </Card>

        <Card title="IconButton">
          <div className="flex items-center gap-1">
            <IconButton icon={Pencil} aria-label="Edit segment" />
            <IconButton icon={Trash2} aria-label="Delete segment" tone="danger" />
            <IconButton icon={Pencil} aria-label="Disabled" disabled />
          </div>
          <p className="text-small text-ink-muted">32 px target; the aria-label is required and also shows as a tooltip.</p>
        </Card>

        <Card title="Side panel (App.tsx)">
          <div className="flex w-56 flex-col gap-1 rounded-control border border-line bg-surface p-2">
            <div className="label px-3 pb-1 text-ink-subtle">Test</div>
            <span className="flex items-center gap-2.5 rounded-control px-3 py-2.5 text-body font-medium text-ink-muted">
              <UsersRound size={16} aria-hidden="true" /> Segments
            </span>
            <span className="flex items-center gap-2.5 rounded-control bg-primary-tint px-3 py-2.5 text-body font-semibold text-primary-hover">
              <FlaskConical size={16} aria-hidden="true" /> Experiments
            </span>
          </div>
          <p className="text-control text-ink-muted">
            Group headers are small-caps labels in <code>ink-subtle</code>, with no icon. Every item has a 16 px Lucide icon
            (<code>aria-hidden</code>), so the two never look alike.
          </p>
        </Card>

        <Card title="EmptyState">
          <EmptyState title="No segments yet." action={<Button size="sm">New segment</Button>}>
            Segments are groups of customers to compare and test prices on.
          </EmptyState>
        </Card>

        <Card title="Table">
          <Table caption="Example table">
            <TableHead>
              <Th>Corridor</Th>
              <Th numeric>GP per customer</Th>
              <Th numeric>95% CI</Th>
            </TableHead>
            <tbody>
              <Tr>
                <Td head>UK→PL</Td>
                <Td numeric strong>
                  +€0.21 (+6.1%)
                </Td>
                <Td numeric muted>
                  [−€0.05, +€0.47]
                </Td>
              </Tr>
            </tbody>
          </Table>
        </Card>

        <div className="col-span-2 flex flex-col gap-4">
          <ChapterLabel number={1} title="ChapterLabel: the story's chapters" />
          <Card
            title="Card with description and help"
            description="One or two plain sentences under the title say what the card presents, for someone new to the topic."
            help={
              <>
                <p className="font-semibold">What this shows</p>
                <p>The help panel opens under the description and closes again; each card's helper works on its own.</p>
              </>
            }
          >
            <p className="text-body">Card body.</p>
          </Card>
        </div>

        <div className="col-span-2">
          <Disclosure
            title="Disclosure (folded details)"
            summary="Split matches the plan ✓ · one line shown when closed"
            description="The description and the helper stay visible when folded."
            help={<p>Help for a folded section.</p>}
          >
            <p className="text-body">The body opens on demand: records and check tables the reader may want, but not first.</p>
          </Disclosure>
        </div>

        <Card title="InlineSelect (rows of controls)">
          <div className="flex flex-wrap items-center gap-2">
            <InlineSelect label="Example attribute" options={[{ value: 'age', label: 'Age' }, { value: 'gender', label: 'Gender' }]} />
            <InlineSelect label="Example operator" options={[{ value: 'gt', label: '>' }, { value: 'between', label: 'between' }]} />
          </div>
        </Card>

        <div className="grid grid-cols-2 gap-6">
          <Stat label="Stat" value="50,000" />
          <Stat label="Stat with note" value="€2.65m" note="last 12 months" />
        </div>

        <Card title="Badge">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="neutral">Draft</Badge>
            <Badge tone="info">Running · day 9 of 28</Badge>
            <Badge tone="success">Valid</Badge>
            <Badge tone="warning">Underpowered</Badge>
            <Badge tone="danger">Negative margin</Badge>
            <Badge dashed>Exploratory</Badge>
          </div>
        </Card>

        <Card title="Alert">
          <Alert tone="warning" title="Underpowered.">
            14 days gives 61% power for a €0.15 effect. The calculator suggests 28 days.
          </Alert>
          <Alert tone="danger" title="Can't launch.">
            2 cells have negative margin: DE→NG, PL→UA.
          </Alert>
          <Alert tone="info">Segment membership will be frozen at launch: 8,412 customers.</Alert>
        </Card>

        <Card title="ConfirmDialog (before irreversible actions)">
          <DialogDemo />
        </Card>
        <Card title="TextArea">
          <TextArea label="Hypothesis" hint="Primary metric: gross profit per eligible customer." defaultValue="A 15 bps higher FX margin raises GP per customer." />
          <TextArea label="Hypothesis" error="Write the hypothesis (at least 20 characters)." defaultValue="Raise it" />
        </Card>
        <Card title="VerdictBadge (experiments)">
          <div className="flex flex-wrap gap-2">
            {VERDICTS.map((v) => (
              <VerdictBadge key={v} verdict={v} />
            ))}
            <VerdictBadge verdict="scale" untrusted />
          </div>
          <p className="text-small text-ink-muted">With a failed trust check, the verdict is kept and marked untrusted.</p>
        </Card>
        <Card title="MetricCI (readout rows)" className="col-span-2">
          <div>
            <MetricCI label="GP per customer: clearly up" estimate={est(0.35, 0.12, 0.6, 13.5)} unit="eur" higherIsBetter />
            <MetricCI label="GP per customer: includes 0" estimate={est(0.08, -0.15, 0.31, 13.5)} unit="eur" higherIsBetter />
            <MetricCI label="Transfers per 30 days: down" estimate={est(-0.12, -0.18, -0.06, 1.6)} unit="count" higherIsBetter />
            <MetricCI label="Churn rate: up (bad)" estimate={est(0.011, 0.004, 0.018, 0.08)} unit="rate" higherIsBetter={false} />
            <MetricCI
              label="Transfers: guardrail not yet shown"
              estimate={est(-0.03, -0.1, 0.03, 1.7)}
              unit="count"
              higherIsBetter
              guardrail={{ limit: -0.05, unit: 'pct' }}
            />
          </div>
        </Card>
        <Card title="Tabs" actions={<Button size="sm">Card action</Button>} className="col-span-2">
          <Tabs
            label="Readout sections"
            value={tab}
            onChange={setTab}
            tabs={[
              { value: 'readout', label: 'Readout' },
              { value: 'design', label: 'Design' },
              { value: 'truth', label: 'Ground truth' },
            ]}
          />
          <p className="text-body text-ink-muted">Selected tab: {tab}</p>
        </Card>
      </div>
    </div>
  )
}
