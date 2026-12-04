import { Plus, X } from 'lucide-react'
import type { AttrSpec, Attributes, Rule, RuleOp, RuleValue } from '../api/types'
import { OP_LABEL, opsFor, optionLabel } from '../lib/rules'
import { Button, InlineSelect, NumberCell } from './ui'

export interface RuleEditorProps {
  value: Rule[]
  onChange: (rules: Rule[]) => void
  attributes: Attributes
}

/** Text while typing; a number once it parses. The server rejects leftovers with a clear message. */
function parseNum(text: string): number | string {
  const t = text.trim().replace(',', '.')
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : text
}

function firstNumber(v: RuleValue): number | string {
  if (Array.isArray(v)) return v[0] ?? 0
  return typeof v === 'number' ? v : 0
}

function defaultValue(spec: AttrSpec, op: RuleOp, current?: RuleValue): RuleValue {
  if (spec.type === 'boolean') return typeof current === 'boolean' ? current : true
  if (spec.type === 'category') {
    const options = spec.options ?? []
    const keep = typeof current === 'string' && options.includes(current) ? current : undefined
    const list = Array.isArray(current) ? current.filter((x): x is string => typeof x === 'string' && options.includes(x)) : []
    if (op === 'in') return keep ? [keep] : list.length ? list : options.slice(0, 1)
    return keep ?? list[0] ?? options[0] ?? ''
  }
  const n = current === undefined ? 0 : firstNumber(current)
  if (op === 'between') return [n, n]
  if (op === 'in') return [n]
  return n
}

function ValueInput({ rule, spec, n, set }: { rule: Rule; spec: AttrSpec; n: number; set: (v: RuleValue) => void }) {
  const v = rule.value
  if (spec.type === 'boolean') {
    return (
      <InlineSelect
        label={`Rule ${n} value`}
        value={v === true ? 'true' : 'false'}
        onChange={(e) => set(e.target.value === 'true')}
        options={[
          { value: 'true', label: 'yes' },
          { value: 'false', label: 'no' },
        ]}
      />
    )
  }
  if (spec.type === 'category') {
    const options = spec.options ?? []
    if (rule.op === 'in') {
      const chosen = Array.isArray(v) ? v : []
      return (
        <fieldset className="flex flex-wrap gap-x-3 gap-y-1" aria-label={`Rule ${n} values`}>
          {options.map((o) => (
            <label key={o} className="inline-flex items-center gap-1.5 text-body">
              <input
                type="checkbox"
                className="accent-primary"
                checked={chosen.includes(o)}
                onChange={(e) => set(options.filter((x) => (x === o ? e.target.checked : chosen.includes(x))))}
              />
              {optionLabel(rule.attribute, o)}
            </label>
          ))}
        </fieldset>
      )
    }
    return (
      <InlineSelect
        label={`Rule ${n} value`}
        value={String(v)}
        onChange={(e) => set(e.target.value)}
        options={options.map((o) => ({ value: o, label: optionLabel(rule.attribute, o) }))}
      />
    )
  }
  if (rule.op === 'between') {
    const [lo, hi] = Array.isArray(v) ? v : [firstNumber(v), firstNumber(v)]
    return (
      <span className="inline-flex items-center gap-2">
        <NumberCell label={`Rule ${n} minimum`} value={String(lo ?? '')} onChange={(e) => set([parseNum(e.target.value), hi ?? 0])} />
        <span className="text-ink-muted">and</span>
        <NumberCell label={`Rule ${n} maximum`} value={String(hi ?? '')} onChange={(e) => set([lo ?? 0, parseNum(e.target.value)])} />
      </span>
    )
  }
  if (rule.op === 'in') {
    return (
      <input
        aria-label={`Rule ${n} values`}
        placeholder="e.g. 25, 30, 35"
        className="h-8 w-48 rounded-control border border-line-strong bg-surface px-2 text-body"
        value={Array.isArray(v) ? v.join(', ') : String(v)}
        onChange={(e) => set(e.target.value.split(',').map((x) => parseNum(x)).filter((x) => x !== ''))}
      />
    )
  }
  return <NumberCell label={`Rule ${n} value`} value={String(v)} onChange={(e) => set(parseNum(e.target.value))} />
}

/** Edits a flat AND list of rules. Operators are limited to what the attribute's type allows. */
export function RuleEditor({ value, onChange, attributes }: RuleEditorProps) {
  const keys = Object.keys(attributes)

  function update(i: number, rule: Rule) {
    onChange(value.map((r, j) => (j === i ? rule : r)))
  }

  function changeAttribute(i: number, attribute: string) {
    const spec = attributes[attribute]
    const ops = opsFor(spec.type)
    const op = ops.includes(value[i].op) ? value[i].op : ops[0]
    update(i, { attribute, op, value: defaultValue(spec, op) })
  }

  function changeOp(i: number, op: RuleOp) {
    const spec = attributes[value[i].attribute]
    update(i, { ...value[i], op, value: defaultValue(spec, op, value[i].value) })
  }

  function add() {
    const attribute = keys[0]
    const spec = attributes[attribute]
    onChange([...value, { attribute, op: 'eq', value: defaultValue(spec, 'eq') }])
  }

  return (
    <div className="flex flex-col gap-3">
      {value.length === 0 && <p className="text-body text-ink-muted">No rules: the segment is every customer.</p>}
      {value.map((rule, i) => {
        const n = i + 1
        const spec = attributes[rule.attribute]
        return (
          <div key={i} className="flex flex-col gap-3">
            {i > 0 && <span className="label">and</span>}
            <div className="flex flex-wrap items-center gap-2">
              <InlineSelect
                label={`Rule ${n} attribute`}
                value={rule.attribute}
                onChange={(e) => changeAttribute(i, e.target.value)}
                options={keys.map((k) => ({ value: k, label: attributes[k].label }))}
              />
              <InlineSelect
                label={`Rule ${n} operator`}
                value={rule.op}
                onChange={(e) => changeOp(i, e.target.value as RuleOp)}
                options={(spec ? opsFor(spec.type) : []).map((op) => ({ value: op, label: OP_LABEL[op] }))}
              />
              {spec && <ValueInput rule={rule} spec={spec} n={n} set={(v) => update(i, { ...rule, value: v })} />}
              <Button variant="ghost" size="sm" aria-label={`Remove rule ${n}`} onClick={() => onChange(value.filter((_, j) => j !== i))}>
                <X size={16} aria-hidden />
              </Button>
            </div>
          </div>
        )
      })}
      <div>
        <Button size="sm" onClick={add} disabled={keys.length === 0}>
          <Plus size={16} aria-hidden /> Add rule
        </Button>
      </div>
    </div>
  )
}
