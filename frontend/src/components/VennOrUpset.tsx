import { useState } from 'react'
import type { Overlap } from '../api/types'
import { count, pct } from '../lib/format'
import { COLORS, SEGMENT_COLORS, SEGMENT_FILL_OPACITY } from '../lib/tokens'

/**
 * Overlap of 2–8 segments, drawn as canvas boards 5–6: an equal-circle Venn for 2–3 segments
 * ("not to scale": the counts are the data), an UpSet chart of exact combinations for 4–8.
 * Each customer is in exactly one region/column, so regions add up to "in any segment".
 */
export interface VennOrUpsetProps {
  overlap: Overlap
}

interface Region {
  mask: number // bit i set = in sets[i]
  size: number
}

function regions(o: Overlap): Region[] {
  const index = new Map(o.sets.map((s, i) => [s.segment_id, i]))
  return o.intersections.map((x) => ({
    mask: x.segment_ids.reduce((m, id) => m | (1 << (index.get(id) ?? 0)), 0),
    size: x.size,
  }))
}

function membersOf(mask: number, names: string[]): string[] {
  return names.filter((_, i) => mask & (1 << i))
}

function regionTitle(mask: number, names: string[]): string {
  const ins = membersOf(mask, names)
  if (ins.length === names.length && names.length > 2) return 'In all segments'
  if (ins.length === names.length) return `In ${ins.join(' and ')}`
  return `In ${ins.join(' and ')} only`
}

function plainRule(mask: number, names: string[]): string {
  return names.map((n, i) => (mask & (1 << i) ? n : `NOT ${n}`)).sort((a, b) => Number(a.startsWith('NOT ')) - Number(b.startsWith('NOT '))).join(' AND ')
}

function fill(color: string): string {
  const n = Number.parseInt(color.slice(1), 16)
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${SEGMENT_FILL_OPACITY})`
}

// Fixed geometry from the canvas, in px.
const VENN = {
  2: {
    w: 320,
    h: 200,
    circles: [
      { cx: 120, cy: 100, r: 90 },
      { cx: 200, cy: 100, r: 90 },
    ],
    labels: { 1: [78, 100], 3: [160, 100], 2: [242, 100] } as Record<number, [number, number]>,
  },
  3: {
    w: 480,
    h: 420,
    circles: [
      { cx: 180, cy: 160, r: 130 },
      { cx: 300, cy: 160, r: 130 },
      { cx: 240, cy: 264, r: 130 },
    ],
    labels: { 1: [120, 128], 2: [360, 128], 4: [240, 340], 3: [240, 104], 5: [172, 238], 6: [308, 238], 7: [240, 186] } as Record<
      number,
      [number, number]
    >,
  },
}

function Venn({ o, picked, pick }: { o: Overlap; picked: number | null; pick: (m: number) => void }) {
  const names = o.sets.map((s) => s.name)
  const g = VENN[o.sets.length as 2 | 3]
  const sizes = new Map(regions(o).map((r) => [r.mask, r.size]))
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="flex flex-wrap justify-center gap-4">
        {o.sets.map((s, i) => (
          <span key={s.segment_id} className="inline-flex items-center gap-1.5 text-control font-medium">
            <span className="h-3 w-3 rounded-sm" style={{ background: SEGMENT_COLORS[i] }} />
            {s.name} <span className="text-ink-muted">{count(s.size)}</span>
          </span>
        ))}
      </div>
      <div className="relative" style={{ width: g.w, height: g.h }}>
        <svg width={g.w} height={g.h} viewBox={`0 0 ${g.w} ${g.h}`} aria-hidden className="absolute inset-0">
          {g.circles.map((c, i) => (
            <circle key={i} {...c} fill={fill(SEGMENT_COLORS[i])} stroke={SEGMENT_COLORS[i]} strokeWidth={2} />
          ))}
        </svg>
        {Object.entries(g.labels).map(([m, [x, y]]) => {
          const mask = Number(m)
          const n = sizes.get(mask) ?? 0
          const selected = picked === mask
          return (
            <button
              key={m}
              type="button"
              aria-pressed={selected}
              aria-label={`${regionTitle(mask, names)}: ${count(n)} customers`}
              onClick={() => pick(mask)}
              className={`absolute flex h-11 min-w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 px-2.5 text-[15px] ${
                selected ? 'border-ink bg-surface font-bold shadow-sm' : 'border-transparent font-semibold hover:border-line-strong'
              } ${n === 0 ? 'text-ink-subtle' : 'text-ink'}`}
              style={{ left: x, top: y }}
            >
              {count(n)}
            </button>
          )
        })}
      </div>
      <span className="text-control text-ink-muted">Not to scale: the counts carry the size.</span>
    </div>
  )
}

const MAX_COLUMNS = 20
const BAR_H = 200
const ROW_H = 40

function UpSet({ o, picked, pick }: { o: Overlap; picked: number | null; pick: (m: number) => void }) {
  const [byDegree, setByDegree] = useState(false)
  const names = o.sets.map((s) => s.name)
  const degree = (m: number) => membersOf(m, names).length
  const all = regions(o).filter((r) => r.size > 0)
  const sorted = [...all].sort((a, b) => (byDegree ? degree(a.mask) - degree(b.mask) : 0) || b.size - a.size || a.mask - b.mask)
  const cols = sorted.slice(0, MAX_COLUMNS)
  const maxCol = Math.max(1, ...cols.map((c) => c.size))
  const maxSet = Math.max(1, ...o.sets.map((s) => s.size))
  const possible = 2 ** o.sets.length - 1

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-control text-ink-muted">
          {all.length} of {possible} combinations have customers{sorted.length > MAX_COLUMNS ? `; the ${MAX_COLUMNS} largest are shown` : ''}.
        </span>
        <div className="inline-flex overflow-hidden rounded-control border border-line-strong" role="group" aria-label="Sort columns">
          {[
            { label: 'By size', on: !byDegree, set: false },
            { label: 'By number of segments', on: byDegree, set: true },
          ].map((b, i) => (
            <button
              key={b.label}
              type="button"
              aria-pressed={b.on}
              onClick={() => setByDegree(b.set)}
              className={`h-8 px-3 text-control font-semibold ${i ? 'border-l border-line-strong' : ''} ${b.on ? 'bg-primary-tint text-primary-hover' : 'bg-surface text-ink-muted'}`}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex items-start overflow-x-auto pb-2">
        <div className="flex w-60 shrink-0 flex-col">
          <div className="label flex items-end justify-end pr-4 pb-2" style={{ height: BAR_H + 24 }}>
            Customers in exactly this combination →
          </div>
          {o.sets.map((s, i) => (
            <div key={s.segment_id} className="flex items-center gap-2" style={{ height: ROW_H }}>
              <div className="flex w-32 items-center justify-end gap-2">
                <span className="text-small text-ink-muted">{count(s.size)}</span>
                <div className="h-3.5 rounded-l-sm" style={{ width: Math.max(2, (s.size / maxSet) * 72), background: SEGMENT_COLORS[i] }} />
              </div>
              <span className="truncate text-body font-semibold">{s.name}</span>
            </div>
          ))}
          <div className="pt-1 pl-2 text-small text-ink-muted">← segment totals</div>
        </div>
        <div className="flex gap-1">
          {cols.map((c) => {
            const selected = picked === c.mask
            const members = o.sets.map((_, i) => Boolean(c.mask & (1 << i)))
            const first = members.indexOf(true)
            const last = members.lastIndexOf(true)
            return (
              <button
                key={c.mask}
                type="button"
                aria-pressed={selected}
                aria-label={`${count(c.size)} customers in exactly ${membersOf(c.mask, names).join(' and ')}`}
                onClick={() => pick(c.mask)}
                className={`flex w-12 flex-col rounded-control border-2 ${selected ? 'border-primary bg-primary-tint' : 'border-transparent hover:border-line'}`}
              >
                <div className="flex flex-col items-center justify-end gap-1 pb-1.5" style={{ height: BAR_H + 24 }}>
                  <span className="text-[11px] font-semibold">{c.size >= 10_000 ? `${(c.size / 1000).toFixed(1)}k` : count(c.size)}</span>
                  <div
                    className="w-7 rounded-t-sm"
                    style={{ height: Math.max(2, (c.size / maxCol) * BAR_H), background: selected ? COLORS.primary : COLORS.ink }}
                  />
                </div>
                <div className="relative w-full" style={{ height: o.sets.length * ROW_H }}>
                  {first !== last && (
                    <div
                      className="absolute left-1/2 w-0.5 -translate-x-1/2 bg-ink"
                      style={{ top: first * ROW_H + ROW_H / 2, height: (last - first) * ROW_H }}
                    />
                  )}
                  {members.map((m, i) => (
                    <div
                      key={i}
                      className={`absolute left-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${m ? 'bg-ink' : 'bg-line'}`}
                      style={{ top: i * ROW_H + ROW_H / 2 }}
                    />
                  ))}
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export function VennOrUpset({ overlap }: VennOrUpsetProps) {
  const [picked, setPicked] = useState<number | null>(null)
  const names = overlap.sets.map((s) => s.name)
  const inAny = overlap.intersections.reduce((sum, x) => sum + x.size, 0)
  const pickedSize = picked === null ? 0 : (regions(overlap).find((r) => r.mask === picked)?.size ?? 0)
  const useVenn = overlap.sets.length <= 3

  return (
    <div className="flex flex-col gap-4">
      {useVenn ? <Venn o={overlap} picked={picked} pick={setPicked} /> : <UpSet o={overlap} picked={picked} pick={setPicked} />}
      <div className="flex flex-wrap justify-between gap-2 border-t border-line pt-3 text-control text-ink-muted">
        <span>
          In any segment: <strong className="font-semibold text-ink">{count(inAny)}</strong> ({pct(inAny / Math.max(1, overlap.customers))})
        </span>
        <span>
          In none: {count(overlap.customers - inAny)} of {count(overlap.customers)}
        </span>
      </div>
      <div className="flex flex-col gap-1 rounded-control bg-canvas p-4" aria-live="polite">
        <span className="label">Selected {useVenn ? 'region' : 'combination'}</span>
        {picked === null ? (
          <span className="text-body text-ink-muted">Click a {useVenn ? 'region' : 'column'} to see who is in it.</span>
        ) : (
          <>
            <span className="text-h2 font-semibold">
              {regionTitle(picked, names)}: {count(pickedSize)} customers
            </span>
            <span className="text-body text-ink-muted">{pct(pickedSize / Math.max(1, overlap.customers))} of all customers</span>
            <span className="font-mono text-control break-words">{plainRule(picked, names)}</span>
          </>
        )}
      </div>
    </div>
  )
}
