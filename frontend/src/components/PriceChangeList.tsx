import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react'
import { useState } from 'react'
import type { PriceCell, PriceChange } from '../api/types'
import { changesBehind, resolvePrice, ruleOf, type DraftChange } from '../lib/experiments'
import { bps, corridor, money, signedBps, signedMoney, signedPct } from '../lib/format'
import { Button, Checkbox, IconButton, InlineSelect, NumberCell, Table, TableHead, Td, Th, Tr } from './ui'

export interface PriceChangeListProps {
  /** Default prices, one per corridor. */
  base: PriceCell[]
  /** Corridors the experiment's customers send on; only these can be chosen and are shown. */
  targetedCorridors: string[]
  value: DraftChange[]
  onChange: (changes: DraftChange[]) => void
  /** The variant name, used in accessible names ("A rule 1 value"). */
  name: string
  /** Server warnings by 0-based rule index, shown under the rule. */
  warnings?: Record<number, string>
}

const FIELDS = [
  { value: 'fx', label: 'FX margin' },
  { value: 'fee', label: 'Fee' },
]
const METHODS = [
  { value: 'set', label: 'New price' },
  { value: 'add', label: '± amount' },
  { value: 'pct', label: '± %' },
]
const SCOPES = [
  { value: 'all', label: 'All corridors' },
  { value: 'some', label: 'Chosen corridors' },
]

function suffixOf(c: DraftChange): string {
  if (c.method === 'pct') return '± %'
  const unit = c.field === 'fee' ? '€' : 'bps'
  return c.method === 'add' ? `± ${unit}` : unit
}

function parse(text: string): number | null | undefined {
  const t = text.trim().replace(',', '.').replace('−', '-')
  if (t === '') return null
  const n = Number(t)
  return Number.isFinite(n) ? n : undefined // undefined: not a number yet
}

/** A number input that keeps what the person typed and reports a number (or null when cleared). */
function DraftCell({ label, value, suffix, integer, onCommit }: { label: string; value: number | null; suffix: string; integer: boolean; onCommit: (v: number | null) => void }) {
  const [text, setText] = useState(value == null ? '' : String(value))
  // Re-sync when the value changes from outside (e.g. a rule moved), keeping what was typed otherwise.
  const [seen, setSeen] = useState(value)
  if (value !== seen) {
    setSeen(value)
    if (parse(text) !== value) setText(value == null ? '' : String(value))
  }
  const ok = (n: number | null | undefined) => n !== undefined && !(integer && n != null && !Number.isInteger(n))
  return (
    <NumberCell
      label={label}
      suffix={suffix}
      value={text}
      invalid={!ok(parse(text))}
      changed={value != null}
      onChange={(e) => {
        setText(e.target.value)
        const n = parse(e.target.value)
        if (ok(n)) onCommit(n ?? null)
      }}
    />
  )
}

function rulesText(numbers: number[]): string {
  return numbers.length === 1 ? `rule ${numbers[0]}` : `rules ${numbers.join(', ')}`
}

function ResultCell({ from, to, numbers, field }: { from: number; to: number; numbers: number[]; field: PriceChange['field'] }) {
  const d = to - from
  if (Math.abs(d) < 1e-9) return <span className="text-ink-subtle">–</span>
  const pct = from ? `, ${signedPct(d / from)}` : ''
  const text = field === 'fee' ? `${money(from)} → ${money(to)} (${signedMoney(d)}${pct})` : `${bps(from)} → ${bps(to)} (${signedBps(d)}${pct})`
  return (
    <div className="flex flex-col">
      <span className="font-semibold text-ink">{text}</span>
      <span className="text-small text-ink-muted">{rulesText(numbers)}</span>
    </div>
  )
}

/**
 * A variant's prices as an ordered list of change rules, applied top to bottom, over a read-only table of what each
 * targeted corridor will charge and which rules set it.
 */
export function PriceChangeList({ base, targetedCorridors, value, onChange, name, warnings = {} }: PriceChangeListProps) {
  const rules = value.map(ruleOf)
  const rows = base.filter((c) => targetedCorridors.includes(c.corridor_id))
  const update = (j: number, patch: Partial<DraftChange>) => onChange(value.map((c, k) => (k === j ? { ...c, ...patch } : c)))
  const move = (j: number, to: number) => {
    const next = [...value]
    ;[next[j], next[to]] = [next[to], next[j]]
    onChange(next)
  }
  const add = () => onChange([...value, { scope: 'all', corridor_ids: [], field: 'fx', method: 'add', value: null }])

  return (
    <div className="flex flex-col gap-3">
      {value.length === 0 ? (
        <p className="text-control text-ink-muted">Same as control. Add a change to price this variant.</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {value.map((c, j) => {
            const n = j + 1
            const label = `${name} rule ${n}`
            return (
              <li key={j} className="flex flex-col gap-2 rounded-control border border-line bg-surface p-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="w-6 text-right text-control font-semibold text-ink-muted">{n}.</span>
                  <InlineSelect
                    label={`${label} scope`}
                    value={c.scope}
                    options={SCOPES}
                    onChange={(e) => update(j, { scope: e.target.value as DraftChange['scope'], corridor_ids: [] })}
                  />
                  <InlineSelect
                    label={`${label} field`}
                    value={c.field}
                    options={FIELDS}
                    onChange={(e) => update(j, { field: e.target.value as DraftChange['field'], value: null })}
                  />
                  <InlineSelect
                    label={`${label} method`}
                    value={c.method}
                    options={METHODS}
                    onChange={(e) => update(j, { method: e.target.value as DraftChange['method'], value: null })}
                  />
                  <DraftCell
                    key={`${c.field}-${c.method}`}
                    label={`${label} value`}
                    suffix={suffixOf(c)}
                    integer={c.field === 'fx' && c.method !== 'pct'}
                    value={c.value}
                    onCommit={(v) => update(j, { value: v })}
                  />
                  <div className="ml-auto flex gap-1">
                    <IconButton icon={ArrowUp} aria-label={`Move ${label} up`} disabled={j === 0} onClick={() => move(j, j - 1)} />
                    <IconButton icon={ArrowDown} aria-label={`Move ${label} down`} disabled={j === value.length - 1} onClick={() => move(j, j + 1)} />
                    <IconButton icon={X} tone="danger" aria-label={`Remove ${label}`} onClick={() => onChange(value.filter((_, k) => k !== j))} />
                  </div>
                </div>
                {c.scope === 'some' && (
                  <fieldset aria-label={`${label} corridors`} className="ml-8 flex flex-wrap gap-x-4 gap-y-1">
                    {targetedCorridors.map((id) => (
                      <Checkbox
                        key={id}
                        label={corridor(id)}
                        checked={c.corridor_ids.includes(id)}
                        onChange={(on) =>
                          update(j, { corridor_ids: targetedCorridors.filter((x) => (x === id ? on : c.corridor_ids.includes(x))) })
                        }
                      />
                    ))}
                  </fieldset>
                )}
                {warnings[j] && <span className="ml-8 text-small text-alert-warning-text">{warnings[j]}</span>}
              </li>
            )
          })}
        </ol>
      )}
      <div>
        <Button size="sm" variant="ghost" aria-label={`Add change to ${name}`} onClick={add}>
          <Plus size={16} aria-hidden="true" /> Add change
        </Button>
      </div>
      <Table>
        <TableHead>
          <Th>Corridor</Th>
          <Th>Fee</Th>
          <Th>FX margin</Th>
        </TableHead>
        <tbody>
          {rows.map((c) => {
            const p = resolvePrice(c, rules)
            return (
              <Tr key={c.corridor_id}>
                <Td dense head>
                  {corridor(c.corridor_id)}
                </Td>
                <Td dense>
                  <ResultCell field="fee" from={c.fee_eur} to={p.fee_eur} numbers={changesBehind(c, rules, 'fee')} />
                </Td>
                <Td dense>
                  <ResultCell field="fx" from={c.fx_margin_bps} to={p.fx_margin_bps} numbers={changesBehind(c, rules, 'fx')} />
                </Td>
              </Tr>
            )
          })}
        </tbody>
      </Table>
    </div>
  )
}
