import { useState } from 'react'
import type { PriceCell, PriceOverride } from '../api/types'
import { bulkOf, resolvePrice, setBulk, setCorridor } from '../lib/experiments'
import { bps, corridor, money, signedBps, signedMoney } from '../lib/format'
import { NumberCell, Table, TableHead, Td, Th, Tr, UnitToggle } from './ui'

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
  suffix,
  integer = false,
  onCommit,
}: {
  label: string
  value: number | null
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


/**
 * Default vs variant price per corridor, with the new price and its change. Cells stay empty until typed (a grey
 * number in them read as a value already entered); the New columns show what each corridor will charge. The first row changes every corridor
 * at once (a bulk change, per field an amount or a %); a value typed in a corridor's own row replaces the bulk result
 * for that corridor.
 */
export function PriceOverrideTable({ base, targetedCorridors, value, onChange, name }: PriceOverrideTableProps) {
  const bulk = bulkOf(value)
  // The unit picked for an empty field; a saved value decides it (so a loaded % change opens on %).
  const [feePick, setFeePick] = useState<'eur' | 'pct'>('eur')
  const [fxPick, setFxPick] = useState<'bps' | 'pct'>('bps')
  const feeUnit = bulk?.fee_delta_pct != null ? 'pct' : bulk?.fee_delta_eur != null ? 'eur' : feePick
  const fxUnit = bulk?.fx_delta_pct != null ? 'pct' : bulk?.fx_delta_bps != null ? 'bps' : fxPick
  const rows = base.filter((c) => targetedCorridors.includes(c.corridor_id))

  return (
    <Table>
        <TableHead>
            <Th>Corridor</Th>
            <Th numeric>Default fee</Th>
            <Th numeric>Default FX</Th>
            <Th>{name} fee</Th>
            <Th>{name} FX margin</Th>
            <Th numeric>New fee</Th>
            <Th numeric>New FX</Th>
          </TableHead>
        <tbody>
          <Tr className="bg-primary-tint/40">
            <Td dense strong colSpan={3}>
              All corridors (bulk change)
            </Td>
            <Td dense>
              <div className="flex items-center gap-2">
                <UnitToggle
                  label={`${name} bulk fee unit`}
                  options={[{ value: 'eur', label: '€' }, { value: 'pct', label: '%' }]}
                  value={feeUnit}
                  onChange={(u) => {
                    setFeePick(u as 'eur' | 'pct')
                    onChange(setBulk(value, { fee_delta_eur: null, fee_delta_pct: null })) // switching clears the value
                  }}
                />
                <DraftCell
                  key={feeUnit}
                  label={`${name} bulk fee change`}
                  suffix={feeUnit === 'pct' ? '± %' : '± €'}
                  value={(feeUnit === 'pct' ? bulk?.fee_delta_pct : bulk?.fee_delta_eur) ?? null}
                  onCommit={(v) => onChange(setBulk(value, feeUnit === 'pct' ? { fee_delta_pct: v } : { fee_delta_eur: v }))}
                />
              </div>
            </Td>
            <Td dense>
              <div className="flex items-center gap-2">
                <UnitToggle
                  label={`${name} bulk FX unit`}
                  options={[{ value: 'bps', label: 'bps' }, { value: 'pct', label: '%' }]}
                  value={fxUnit}
                  onChange={(u) => {
                    setFxPick(u as 'bps' | 'pct')
                    onChange(setBulk(value, { fx_delta_bps: null, fx_delta_pct: null })) // switching clears the value
                  }}
                />
                <DraftCell
                  key={fxUnit}
                  label={`${name} bulk FX change`}
                  suffix={fxUnit === 'pct' ? '± %' : '± bps'}
                  integer={fxUnit === 'bps'}
                  value={(fxUnit === 'pct' ? bulk?.fx_delta_pct : bulk?.fx_delta_bps) ?? null}
                  onCommit={(v) => onChange(setBulk(value, fxUnit === 'pct' ? { fx_delta_pct: v } : { fx_delta_bps: v }))}
                />
              </div>
            </Td>
            <Td dense colSpan={2} />
          </Tr>
          {rows.map((c) => {
            const own = value.find((o) => o.corridor_id === c.corridor_id)
            const p = resolvePrice(c, value)
            const dFee = p.fee_eur - c.fee_eur
            const dFx = p.fx_margin_bps - c.fx_margin_bps
            const label = corridor(c.corridor_id)
            return (
              <Tr key={c.corridor_id} >
                <Td dense head>{label}</Td>
                <Td dense numeric>{money(c.fee_eur)}</Td>
                <Td dense numeric>{bps(c.fx_margin_bps)}</Td>
                <Td dense>
                  <DraftCell
                    label={`${name} ${label} fee`}
                    suffix="€"
                    value={own?.fee_eur ?? null}
                    onCommit={(v) => onChange(setCorridor(value, c.corridor_id, 'fee_eur', v))}
                  />
                </Td>
                <Td dense>
                  <DraftCell
                    label={`${name} ${label} FX margin`}
                    suffix="bps"
                    integer
                    value={own?.fx_margin_bps ?? null}
                    onCommit={(v) => onChange(setCorridor(value, c.corridor_id, 'fx_margin_bps', v))}
                  />
                </Td>
                <Td dense numeric className={dFee ? 'font-semibold text-ink' : 'text-ink-subtle'}>
                  {dFee ? (
                    <>
                      {money(p.fee_eur)} <span className="font-normal text-ink-muted">({signedMoney(dFee)})</span>
                    </>
                  ) : (
                    '–'
                  )}
                </Td>
                <Td dense numeric className={dFx ? 'font-semibold text-ink' : 'text-ink-subtle'}>
                  {dFx ? (
                    <>
                      {bps(p.fx_margin_bps)} <span className="font-normal text-ink-muted">({signedBps(dFx)})</span>
                    </>
                  ) : (
                    '–'
                  )}
                </Td>
              </Tr>
            )
          })}
        </tbody>
      </Table>
  )
}
