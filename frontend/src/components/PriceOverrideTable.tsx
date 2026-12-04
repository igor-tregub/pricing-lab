import { useState } from 'react'
import type { PriceCell, PriceOverride } from '../api/types'
import { bulkOf, resolvePrice, setBulk, setCorridor } from '../lib/experiments'
import { bps, corridor, decimal, money, signedBps, signedMoney } from '../lib/format'
import { NumberCell } from './ui'

export interface PriceOverrideTableProps {
  /** Default prices, one per corridor. */
  base: PriceCell[]
  /** Corridors the experiment's customers send on; only these are shown. */
  targetedCorridors: string[]
  value: PriceOverride[]
  onChange: (overrides: PriceOverride[]) => void
  /** Prefix for accessible names, e.g. the variant name. */
  name: string
}

function parse(text: string): number | null | undefined {
  const t = text.trim().replace(',', '.').replace('−', '-')
  if (t === '') return null
  const n = Number(t)
  return Number.isFinite(n) ? n : undefined // undefined: not a number yet
}

/** A table cell that keeps what the person typed and reports a number (or null when cleared). */
function DraftCell({
  label,
  value,
  placeholder,
  suffix,
  integer = false,
  onCommit,
}: {
  label: string
  value: number | null
  placeholder?: string
  suffix: string
  integer?: boolean
  onCommit: (v: number | null) => void
}) {
  const [text, setText] = useState(value == null ? '' : String(value))
  // Re-sync when the value changes from outside (e.g. a bulk change), keeping what was typed otherwise.
  const [seen, setSeen] = useState(value)
  if (value !== seen) {
    setSeen(value)
    if (parse(text) !== value) setText(value == null ? '' : String(value))
  }
  const parsed = parse(text)
  const invalid = parsed === undefined || (integer && parsed != null && !Number.isInteger(parsed))
  return (
    <NumberCell
      label={label}
      suffix={suffix}
      value={text}
      placeholder={placeholder}
      invalid={invalid}
      changed={value != null}
      onChange={(e) => {
        setText(e.target.value)
        const n = parse(e.target.value)
        if (n !== undefined && !(integer && n != null && !Number.isInteger(n))) onCommit(n)
      }}
    />
  )
}

const TH = 'label px-3 py-2 text-left'
const TD = 'px-3 py-1.5'

/**
 * Default vs variant price per corridor, with the change in € and bps. The first row changes every corridor
 * at once (a bulk delta); a value typed in a corridor's own row replaces the bulk result for that corridor.
 */
export function PriceOverrideTable({ base, targetedCorridors, value, onChange, name }: PriceOverrideTableProps) {
  const bulk = bulkOf(value)
  const rows = base.filter((c) => targetedCorridors.includes(c.corridor_id))

  return (
    <div className="overflow-x-auto rounded-control border border-line">
      <table className="w-full text-body">
        <thead className="bg-canvas">
          <tr>
            <th className={TH}>Corridor</th>
            <th className={`${TH} text-right`}>Default fee</th>
            <th className={`${TH} text-right`}>Default FX</th>
            <th className={TH}>{name} fee</th>
            <th className={TH}>{name} FX margin</th>
            <th className={`${TH} text-right`}>Δ fee</th>
            <th className={`${TH} text-right`}>Δ FX</th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-t border-line bg-primary-tint/40">
            <td className={`${TD} font-semibold`} colSpan={3}>
              All corridors (bulk change)
            </td>
            <td className={TD}>
              <DraftCell
                label={`${name} bulk fee change`}
                suffix="± €"
                value={bulk?.fee_delta_eur ?? null}
                placeholder="0"
                onCommit={(v) => onChange(setBulk(value, v, bulk?.fx_delta_bps ?? null))}
              />
            </td>
            <td className={TD}>
              <DraftCell
                label={`${name} bulk FX change`}
                suffix="± bps"
                integer
                value={bulk?.fx_delta_bps ?? null}
                placeholder="0"
                onCommit={(v) => onChange(setBulk(value, bulk?.fee_delta_eur ?? null, v))}
              />
            </td>
            <td className={TD} colSpan={2} />
          </tr>
          {rows.map((c) => {
            const own = value.find((o) => o.corridor_id === c.corridor_id)
            const p = resolvePrice(c, value)
            const dFee = p.fee_eur - c.fee_eur
            const dFx = p.fx_margin_bps - c.fx_margin_bps
            const label = corridor(c.corridor_id)
            return (
              <tr key={c.corridor_id} className="border-t border-line">
                <td className={`${TD} font-medium`}>{label}</td>
                <td className={`${TD} text-right`}>{money(c.fee_eur)}</td>
                <td className={`${TD} text-right`}>{bps(c.fx_margin_bps)}</td>
                <td className={TD}>
                  <DraftCell
                    label={`${name} ${label} fee`}
                    suffix="€"
                    value={own?.fee_eur ?? null}
                    placeholder={decimal(p.fee_eur)}
                    onCommit={(v) => onChange(setCorridor(value, c.corridor_id, 'fee_eur', v))}
                  />
                </td>
                <td className={TD}>
                  <DraftCell
                    label={`${name} ${label} FX margin`}
                    suffix="bps"
                    integer
                    value={own?.fx_margin_bps ?? null}
                    placeholder={String(p.fx_margin_bps)}
                    onCommit={(v) => onChange(setCorridor(value, c.corridor_id, 'fx_margin_bps', v))}
                  />
                </td>
                <td className={`${TD} text-right ${dFee ? 'font-semibold text-ink' : 'text-ink-subtle'}`}>
                  {dFee ? signedMoney(dFee) : '–'}
                </td>
                <td className={`${TD} text-right ${dFx ? 'font-semibold text-ink' : 'text-ink-subtle'}`}>
                  {dFx ? signedBps(dFx) : '–'}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
