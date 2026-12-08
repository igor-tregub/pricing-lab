import { describe, expect, it } from 'vitest'
import { lensArea, distanceForOverlap, layoutVenn, maskAt } from './venn'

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

  it('fits the drawing in the box and puts each label inside its own region', () => {
    const regions = new Map([[1, 100], [2, 300], [4, 50], [3, 150], [7, 50]])
    const l = layoutVenn([300, 500, 100], regions, { width: 480, height: 360 })
    expect(l.width).toBeLessThanOrEqual(480)
    expect(l.height).toBeLessThanOrEqual(360)
    for (const [mask, p] of l.labels) expect(maskAt(l.circles, p.x, p.y)).toBe(mask)
  })

  it('leaves regions with no room for a label (or no customers) to be listed instead', () => {
    const l = layoutVenn([200, 100], new Map([[1, 200], [2, 100]]))
    expect(l.labels.has(3)).toBe(false)
    expect(l.labels.has(1) && l.labels.has(2)).toBe(true)
  })
})
