import { describe, expect, it } from 'vitest'
import { lensArea, distanceForOverlap, labelBox, layoutVenn, maskAt } from './venn'

const area = (r: number) => Math.PI * r * r

describe('lensArea', () => {
  it('is 0 apart, the small circle when inside, and symmetric', () => {
    expect(lensArea(1, 1, 2)).toBe(0)
    expect(lensArea(1, 0.5, 0.2)).toBeCloseTo(area(0.5))
    expect(lensArea(1, 0.6, 1.1)).toBeCloseTo(lensArea(0.6, 1, 1.1))
  })
})

describe('distanceForOverlap', () => {
  it('finds the centre distance that gives the overlap area', () => {
    const d = distanceForOverlap(1, 0.7, 0.5)
    expect(lensArea(1, 0.7, d)).toBeCloseTo(0.5, 4)
  })
  it('separates disjoint circles and nests a subset', () => {
    expect(distanceForOverlap(1, 0.5, 0)).toBeGreaterThan(1.5)
    expect(distanceForOverlap(1, 0.5, area(0.5))).toBeLessThanOrEqual(0.5)
  })
})

/** Overlap areas in px² from a layout, by counting a fine grid: checks the drawing, not the solver. */
function measured(layout: ReturnType<typeof layoutVenn>, mask: number): number {
  let n = 0
  const step = 1
  for (let x = 0; x < layout.width; x += step)
    for (let y = 0; y < layout.height; y += step) if (maskAt(layout.circles, x + 0.5, y + 0.5) === mask) n++
  return n * step * step
}

describe('layoutVenn', () => {
  const two = { sizes: [300, 120], regions: new Map([[1, 220], [2, 40], [3, 80]]) }

  it('draws circle areas in proportion to segment size', () => {
    const { circles } = layoutVenn(two.sizes, two.regions)
    expect(area(circles[1].r) / area(circles[0].r)).toBeCloseTo(120 / 300, 5)
  })

  it('draws two segments exactly to scale, overlap included', () => {
    const l = layoutVenn(two.sizes, two.regions)
    const perCustomer = area(l.circles[0].r) / 300
    expect(measured(l, 3) / perCustomer).toBeGreaterThan(80 * 0.95)
    expect(measured(l, 3) / perCustomer).toBeLessThan(80 * 1.05)
    expect(l.exact).toBe(true)
  })

  it('keeps disjoint segments apart and a subset inside', () => {
    const apart = layoutVenn([200, 100], new Map([[1, 200], [2, 100]]))
    expect(measured(apart, 3)).toBe(0)
    const inside = layoutVenn([200, 100], new Map([[1, 100], [3, 100]]))
    expect(measured(inside, 2)).toBe(0)
  })

  it('matches each pair overlap for three segments and says the triple is approximate', () => {
    // A 300, B 500, C 100: A∩B 200, A∩C 50, B∩C 50, A∩B∩C 50
    const regions = new Map([[1, 100], [2, 300], [4, 50], [3, 150], [7, 50]])
    const l = layoutVenn([300, 500, 100], regions)
    const per = area(l.circles[0].r) / 300
    const pair = (a: number, b: number) =>
      [...Array(8).keys()].filter((m) => m & a && m & b).reduce((s, m) => s + measured(l, m), 0) / per
    expect(pair(1, 2)).toBeGreaterThan(200 * 0.93)
    expect(pair(1, 2)).toBeLessThan(200 * 1.07)
    expect(l.exact).toBe(false)
  })

  it('fits the drawing in the box, callouts included', () => {
    const regions = new Map([[1, 100], [2, 300], [4, 50], [3, 150], [7, 50]])
    const l = layoutVenn([300, 500, 100], regions, { width: 480, height: 360 })
    expect(l.width).toBeLessThanOrEqual(480)
    expect(l.height).toBeLessThanOrEqual(360)
    for (const p of l.labels.values()) {
      const { w, h } = p.box
      expect(p.x - w / 2).toBeGreaterThanOrEqual(0)
      expect(p.y - h / 2).toBeGreaterThanOrEqual(0)
      expect(p.x + w / 2).toBeLessThanOrEqual(l.width)
      expect(p.y + h / 2).toBeLessThanOrEqual(l.height)
    }
  })

  it('puts a count inside only when the whole number fits in its region', () => {
    const regions = new Map([[1, 100], [2, 300], [4, 50], [3, 150], [7, 50]])
    const l = layoutVenn([300, 500, 100], regions)
    for (const [mask, p] of l.labels) {
      if (!p.inside) continue
      const { w, h } = p.box
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]])
        expect(maskAt(l.circles, p.x + (dx * w) / 2, p.y + (dy * h) / 2)).toBe(mask)
    }
  })

  it('shows a count that does not fit outside the circles, with a leader to its region', () => {
    const l = layoutVenn([28000, 60], new Map([[1, 27960], [3, 40], [2, 20]]))
    for (const mask of [2, 3]) {
      const p = l.labels.get(mask)!
      expect(p.inside).toBe(false)
      expect(maskAt(l.circles, p.anchor.x, p.anchor.y)).toBe(mask) // the leader starts in the region
      const { w, h } = p.box
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]])
        expect(maskAt(l.circles, p.x + (dx * w) / 2, p.y + (dy * h) / 2)).toBe(0) // the label is clear of every circle
    }
    const [a, b] = [l.labels.get(2)!, l.labels.get(3)!]
    const apart = Math.abs(a.x - b.x) >= (a.box.w + b.box.w) / 2 || Math.abs(a.y - b.y) >= (a.box.h + b.box.h) / 2
    expect(apart).toBe(true) // callouts don't cover each other
    expect(l.labels.get(1)!.inside).toBe(true)
  })

  it('never runs a leader line through another count', () => {
    // UK 28,379, TOP 6,247, Low Germany 8,080 (UK and Low Germany can't overlap): the case seen in the app
    const l = layoutVenn([28379, 6247, 8080], new Map([[1, 24819], [3, 3560], [2, 305], [6, 2382], [4, 5698]]))
    const outside = [...l.labels].filter(([, p]) => !p.inside)
    expect(outside.length).toBeGreaterThan(0)
    for (const [m, p] of outside) {
      for (const [o, q] of l.labels) {
        if (o === m) continue
        for (let t = 0; t <= 1; t += 0.02) {
          const x = p.anchor.x + (p.x - p.anchor.x) * t
          const y = p.anchor.y + (p.y - p.anchor.y) * t
          const inBox = Math.abs(x - q.x) < q.box.w / 2 + 4 && Math.abs(y - q.y) < q.box.h / 2 + 4 // a little clearance
          expect(inBox, `leader of ${m} crosses ${o}`).toBe(false)
        }
      }
    }
  })

  it.each([
    ['as in the test', [[1, 24819], [3, 3560], [2, 305], [6, 2382], [4, 5698]]],
    ['as the API sends them', [[1, 24819], [4, 5698], [3, 3560], [6, 2382], [2, 305]]],
  ])('keeps leader lines clear of each other, whatever the region order (%s)', (_, order) => {
    const l = layoutVenn([28379, 6247, 8080], new Map(order as [number, number][]))
    const legs = [...l.labels.values()].filter((p) => !p.inside)
    const along = (p: (typeof legs)[number]) =>
      Array.from({ length: 51 }, (_, i) => [p.anchor.x + ((p.x - p.anchor.x) * i) / 50, p.anchor.y + ((p.y - p.anchor.y) * i) / 50])
    for (let i = 0; i < legs.length; i++)
      for (let j = i + 1; j < legs.length; j++) {
        const gap = Math.min(...along(legs[i]).flatMap(([x, y]) => along(legs[j]).map(([u, v]) => Math.hypot(x - u, y - v))))
        expect(gap).toBeGreaterThanOrEqual(12)
      }
  })

  it('leaves out regions with no customers (listed instead)', () => {
    const l = layoutVenn([200, 100], new Map([[1, 200], [2, 100]]))
    expect(l.labels.has(3)).toBe(false)
    expect(l.labels.get(1)?.inside && l.labels.get(2)?.inside).toBe(true)
  })

  it('sizes a label box from its text', () => {
    expect(labelBox('24,819').w).toBeGreaterThan(labelBox('40').w)
  })
})
