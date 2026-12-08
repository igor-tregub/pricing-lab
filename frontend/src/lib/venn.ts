/**
 * Area-proportional Venn layout for 2–3 segments (build decision D139).
 *
 * Circle areas are in proportion to segment sizes. Two circles are placed so their overlap area matches the
 * customers in both, which is exact. With three, each pair is placed the same way and the third circle is found by
 * triangulation; three circles can't match all seven regions in general, so that layout is marked approximate.
 */

export interface Circle {
  cx: number
  cy: number
  r: number
}

export interface VennLayout {
  width: number
  height: number
  circles: Circle[]
  /** Where to put each region's count: the point deepest inside it. Regions with no room, or no customers, are absent. */
  labels: Map<number, { x: number; y: number }>
  /** True when every region's area is to scale (two segments); false for three, where only circles and pairs are. */
  exact: boolean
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

/**
 * Lay out 2–3 circles for segment `sizes` and exclusive `regions` (mask → customers), fitted to `box` in px.
 * `labelRoom` is how far (px) a label point must be from every circle edge for the count to fit inside its region.
 */
export function layoutVenn(
  sizes: number[],
  regions: Map<number, number>,
  box: { width: number; height: number } = { width: 480, height: 360 },
  labelRoom = 16,
): VennLayout {
  const max = Math.max(1, ...sizes)
  const r = sizes.map((s) => Math.max(MIN_R, Math.sqrt(s / max)))
  // In layout units the largest circle has radius 1, so area π stands for `max` customers.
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

  // Fit to the box.
  const pad = 8
  const minX = Math.min(...pts.map((p, i) => p.x - r[i]))
  const maxX = Math.max(...pts.map((p, i) => p.x + r[i]))
  const minY = Math.min(...pts.map((p, i) => p.y - r[i]))
  const maxY = Math.max(...pts.map((p, i) => p.y + r[i]))
  const scale = Math.min((box.width - 2 * pad) / (maxX - minX), (box.height - 2 * pad) / (maxY - minY))
  const circles = pts.map((p, i) => ({ cx: pad + (p.x - minX) * scale, cy: pad + (p.y - minY) * scale, r: r[i] * scale }))
  const width = Math.ceil((maxX - minX) * scale + 2 * pad)
  const height = Math.ceil((maxY - minY) * scale + 2 * pad)

  // Label points: on a grid, the point of each region farthest from every circle edge.
  const best = new Map<number, { x: number; y: number; room: number }>()
  const step = 3
  for (let x = step / 2; x < width; x += step) {
    for (let y = step / 2; y < height; y += step) {
      const mask = maskAt(circles, x, y)
      if (mask === 0) continue
      const room = Math.min(...circles.map((c) => Math.abs(Math.hypot(x - c.cx, y - c.cy) - c.r)))
      if (room > (best.get(mask)?.room ?? -1)) best.set(mask, { x, y, room })
    }
  }
  const labels = new Map<number, { x: number; y: number }>()
  for (const [mask, p] of best) if (p.room >= labelRoom && (regions.get(mask) ?? 0) > 0) labels.set(mask, { x: p.x, y: p.y })

  return { width, height, circles, labels, exact: sizes.length === 2 }
}
