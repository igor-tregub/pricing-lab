import { count } from './format'

/**
 * Area-proportional Venn layout for 2–3 segments (build decision D139).
 *
 * Circle areas are in proportion to segment sizes. Two circles are placed so their overlap area matches the
 * customers in both, which is exact. With three, each pair is placed the same way and the third circle is found by
 * triangulation; three circles can't match all seven regions in general, so that layout is marked approximate.
 * Counts that don't fit inside their region are shown outside the circles with a leader line.
 */

export interface Circle {
  cx: number
  cy: number
  r: number
}

export interface VennLabel {
  /** Centre of the count. */
  x: number
  y: number
  /** True when the whole count fits inside its region; otherwise it sits outside the circles. */
  inside: boolean
  /** The point deepest inside the region: where an outside count's leader line starts. */
  anchor: { x: number; y: number }
  /** The label's size in px: the text alone when inside, the bordered pill when outside. */
  box: { w: number; h: number }
}

export interface VennLayout {
  width: number
  height: number
  circles: Circle[]
  /** Every region with customers that is drawn; regions with none, or too thin to draw, are absent. */
  labels: Map<number, VennLabel>
  /** True when every region's area is to scale (two segments); false for three, where only circles and pairs are. */
  exact: boolean
}

/** Approximate size of a count at 15 px semibold: inside it is the text alone, outside a pill with padding. */
export function labelBox(text: string, outside = false): { w: number; h: number } {
  const digits = text.replace(/[^0-9]/g, '').length
  const w = digits * 8.8 + (text.length - digits) * 4.5
  return outside ? { w: w + 22, h: 30 } : { w: w + 6, h: 20 }
}

/** Area of the intersection of two circles with radii r1, r2 whose centres are d apart. */
export function lensArea(r1: number, r2: number, d: number): number {
  if (d >= r1 + r2) return 0
  if (d <= Math.abs(r1 - r2)) return Math.PI * Math.min(r1, r2) ** 2
  const a = r1 * r1 * Math.acos((d * d + r1 * r1 - r2 * r2) / (2 * d * r1))
  const b = r2 * r2 * Math.acos((d * d + r2 * r2 - r1 * r1) / (2 * d * r2))
  const c = 0.5 * Math.sqrt((-d + r1 + r2) * (d + r1 - r2) * (d - r1 + r2) * (d + r1 + r2))
  return a + b - c
}

/** The centre distance at which two circles overlap by `area`; disjoint circles get a small gap, a subset sits inside. */
export function distanceForOverlap(r1: number, r2: number, area: number): number {
  const gap = 0.1 * Math.min(r1, r2)
  if (area <= 0) return r1 + r2 + gap
  if (area >= Math.PI * Math.min(r1, r2) ** 2) return Math.max(0, Math.abs(r1 - r2) - gap)
  // The overlap shrinks as the circles move apart: bisect between nested and touching.
  let lo = Math.abs(r1 - r2)
  let hi = r1 + r2
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2
    if (lensArea(r1, r2, mid) > area) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/** The region a point is in: bit i set when it is inside circle i. */
export function maskAt(circles: Circle[], x: number, y: number): number {
  return circles.reduce((m, c, i) => ((x - c.cx) ** 2 + (y - c.cy) ** 2 < c.r * c.r ? m | (1 << i) : m), 0)
}

const MIN_R = 0.03 // so a tiny segment is still a visible dot
const PAD = 8
const CALLOUT_PAD = 60 // room around the circles for counts that sit outside
const GAP = 6 // between an outside count and any circle edge or other count
const LEADER_GAP = 14 // between two leader lines, so none looks crossed

type Box = { x: number; y: number; w: number; h: number }
const SAMPLES = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]

/** Points around the edge of a box (centre x, y), for testing which regions it covers. */
function edgePoints(b: Box, grow = 0): [number, number][] {
  return SAMPLES.map(([dx, dy]) => [b.x + (dx * (b.w + grow)) / 2, b.y + (dy * (b.h + grow)) / 2])
}

function overlaps(a: Box, b: Box, gap: number): boolean {
  return Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gap && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + gap
}

/** Circle centres and radii in layout units: the largest circle has radius 1, so area π stands for `max` customers. */
function placeCircles(sizes: number[], regions: Map<number, number>) {
  const max = Math.max(1, ...sizes)
  const r = sizes.map((s) => Math.max(MIN_R, Math.sqrt(s / max)))
  const pairArea = (i: number, j: number) => {
    let n = 0
    for (const [m, size] of regions) if (m & (1 << i) && m & (1 << j)) n += size
    return (Math.PI * n) / max
  }
  const d01 = distanceForOverlap(r[0], r[1], pairArea(0, 1))
  const pts = [
    { x: 0, y: 0 },
    { x: d01, y: 0 },
  ]
  if (sizes.length === 3) {
    const d02 = distanceForOverlap(r[0], r[2], pairArea(0, 2))
    const d12 = distanceForOverlap(r[1], r[2], pairArea(1, 2))
    // Third centre from its distances to the first two; when they can't form a triangle, the nearest line fit.
    const x = d01 > 1e-9 ? (d02 * d02 - d12 * d12 + d01 * d01) / (2 * d01) : d02
    pts.push({ x, y: Math.sqrt(Math.max(0, d02 * d02 - x * x)) })
  }
  return { pts, r }
}

function fit(pts: { x: number; y: number }[], r: number[], box: { width: number; height: number }, pad: number) {
  const minX = Math.min(...pts.map((p, i) => p.x - r[i]))
  const maxX = Math.max(...pts.map((p, i) => p.x + r[i]))
  const minY = Math.min(...pts.map((p, i) => p.y - r[i]))
  const maxY = Math.max(...pts.map((p, i) => p.y + r[i]))
  const scale = Math.min((box.width - 2 * pad) / (maxX - minX), (box.height - 2 * pad) / (maxY - minY))
  return {
    circles: pts.map((p, i) => ({ cx: pad + (p.x - minX) * scale, cy: pad + (p.y - minY) * scale, r: r[i] * scale })),
    width: Math.ceil((maxX - minX) * scale + 2 * pad),
    height: Math.ceil((maxY - minY) * scale + 2 * pad),
  }
}

/** Per region: the deepest point, and the deepest point where the whole label fits. */
function scan(circles: Circle[], width: number, height: number, regions: Map<number, number>, step: number) {
  const deepest = new Map<number, { x: number; y: number; room: number }>()
  const fitting = new Map<number, { x: number; y: number; room: number }>()
  const boxes = new Map([...regions].map(([m, n]) => [m, labelBox(count(n))]))
  for (let x = step / 2; x < width; x += step) {
    for (let y = step / 2; y < height; y += step) {
      const mask = maskAt(circles, x, y)
      if (mask === 0 || !(regions.get(mask) ?? 0)) continue
      const room = Math.min(...circles.map((c) => Math.abs(Math.hypot(x - c.cx, y - c.cy) - c.r)))
      if (room > (deepest.get(mask)?.room ?? -1)) deepest.set(mask, { x, y, room })
      const b = boxes.get(mask)!
      if (room > (fitting.get(mask)?.room ?? -1) && edgePoints({ x, y, ...b }, 4).every(([px, py]) => maskAt(circles, px, py) === mask))
        fitting.set(mask, { x, y, room })
    }
  }
  return { deepest, fitting, boxes }
}

/**
 * Lay out 2–3 circles for segment `sizes` and exclusive `regions` (mask → customers), fitted to `box` in px.
 * A count sits inside its region when the whole number fits there; otherwise outside the circles, with a leader line
 * from the region's deepest point (D139).
 */
export function layoutVenn(
  sizes: number[],
  regions: Map<number, number>,
  box: { width: number; height: number } = { width: 480, height: 360 },
): VennLayout {
  const { pts, r } = placeCircles(sizes, regions)
  let g = fit(pts, r, box, PAD)
  let found = scan(g.circles, g.width, g.height, regions, 2)
  const withCustomers = [...regions].filter(([, n]) => n > 0).map(([m]) => m)
  if (withCustomers.some((m) => !found.fitting.has(m))) {
    // Some counts go outside: shrink the circles to leave room around them.
    g = fit(pts, r, box, CALLOUT_PAD)
    found = scan(g.circles, g.width, g.height, regions, 2)
  }
  // Regions thinner than the grid: look again, finer.
  if (withCustomers.some((m) => !found.deepest.has(m))) {
    const fine = scan(g.circles, g.width, g.height, regions, 0.5)
    for (const [m, p] of fine.deepest) if (!found.deepest.has(m)) found.deepest.set(m, p)
  }
  const { circles, width, height } = g

  const labels = new Map<number, VennLabel>()
  const taken: Box[] = []
  for (const m of withCustomers) {
    const p = found.fitting.get(m)
    const anchor = found.deepest.get(m)
    if (p && anchor) {
      const b = found.boxes.get(m)!
      labels.set(m, { x: p.x, y: p.y, inside: true, anchor: { x: anchor.x, y: anchor.y }, box: b })
      taken.push({ x: p.x, y: p.y, ...b })
    }
  }
  // Outside counts: for each, try directions all around the region's deepest point and take the shortest leader whose
  // pill clears every circle and count, whose line crosses no count and keeps clear of the other leaders. Ties go to
  // the direction away from the centre. Every placement order is tried (there are only a few), so the result doesn't
  // depend on the order the regions arrive in.
  const cx = (Math.min(...circles.map((c) => c.cx - c.r)) + Math.max(...circles.map((c) => c.cx + c.r))) / 2
  const cy = (Math.min(...circles.map((c) => c.cy - c.r)) + Math.max(...circles.map((c) => c.cy + c.r))) / 2
  type Leg = { x1: number; y1: number; x2: number; y2: number }
  const along = (l: Leg, n = 25) => Array.from({ length: n + 1 }, (_, i) => [l.x1 + ((l.x2 - l.x1) * i) / n, l.y1 + ((l.y2 - l.y1) * i) / n])
  const hitsBox = (l: Leg, boxes: Box[]) =>
    boxes.some((o) => along(l, 50).some(([x, y]) => Math.abs(x - o.x) < o.w / 2 + GAP && Math.abs(y - o.y) < o.h / 2 + GAP))
  const nearLeg = (l: Leg, legs: Leg[]) =>
    legs.some((o) => along(l).some(([x, y]) => along(o).some(([u, v]) => Math.hypot(x - u, y - v) < LEADER_GAP)))

  const place = (order: number[]) => {
    const boxes = [...taken]
    const legs: Leg[] = []
    const out = new Map<number, VennLabel>()
    let total = 0
    for (const m of order) {
      const a = found.deepest.get(m)!
      const b = labelBox(count(regions.get(m) ?? 0), true)
      const away = Math.atan2(a.y - cy, a.x - cx)
      let best: { spot: Box; score: number } | null = null
      for (let k = 0; k < 24; k++) {
        const angle = (k * Math.PI) / 12
        for (let t = 0; t < 2 * (width + height); t += 2) {
          const x = Math.min(width - b.w / 2, Math.max(b.w / 2, a.x + Math.cos(angle) * t))
          const y = Math.min(height - b.h / 2, Math.max(b.h / 2, a.y + Math.sin(angle) * t))
          const spot = { x, y, ...b }
          const clear = edgePoints(spot, 2 * GAP).every(([px, py]) => maskAt(circles, px, py) === 0)
          if (!clear || boxes.some((o) => overlaps(o, spot, GAP))) continue
          const leg = { x1: a.x, y1: a.y, x2: x, y2: y }
          if (!hitsBox(leg, boxes) && !nearLeg(leg, legs)) {
            const turn = Math.abs(Math.atan2(Math.sin(angle - away), Math.cos(angle - away)))
            const score = Math.hypot(x - a.x, y - a.y) + 8 * turn
            if (!best || score < best.score) best = { spot, score }
          }
          break // the nearest clear spot in this direction; going further only lengthens the leader
        }
      }
      // No direction works: put the count at the top edge above its region, and count it as a poor layout.
      const spot = best?.spot ?? { x: Math.min(width - b.w / 2, Math.max(b.w / 2, a.x)), y: b.h / 2, ...b }
      total += best ? best.score : 1e6
      out.set(m, { x: spot.x, y: spot.y, inside: false, anchor: { x: a.x, y: a.y }, box: b })
      boxes.push(spot)
      legs.push({ x1: a.x, y1: a.y, x2: spot.x, y2: spot.y })
    }
    return { out, total }
  }
  const permutations = (xs: number[]): number[][] =>
    xs.length <= 1 ? [xs] : xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]))
  const outside = withCustomers.filter((m) => !labels.has(m) && found.deepest.has(m)).sort((p, q) => p - q)
  const orders = outside.length <= 4 ? permutations(outside) : [outside]
  let chosen = place(orders[0])
  for (const o of orders.slice(1)) {
    const tryIt = place(o)
    if (tryIt.total < chosen.total) chosen = tryIt
  }
  for (const [m, l] of chosen.out) labels.set(m, l)

  return { width, height, circles, labels, exact: sizes.length === 2 }
}
