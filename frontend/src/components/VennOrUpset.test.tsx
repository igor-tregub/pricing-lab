import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { Overlap } from '../api/types'
import { VennOrUpset } from './VennOrUpset'

const THREE: Overlap = {
  customers: 1000,
  sets: [
    { segment_id: 1, name: 'High value', size: 300 },
    { segment_id: 2, name: 'UK', size: 500 },
    { segment_id: 3, name: 'Lapsing', size: 100 },
  ],
  intersections: [
    { segment_ids: [2], size: 300 },
    { segment_ids: [1, 2], size: 150 },
    { segment_ids: [1], size: 100 },
    { segment_ids: [3], size: 50 },
    { segment_ids: [1, 2, 3], size: 50 },
  ],
}

describe('VennOrUpset', () => {
  it('draws a Venn for 3 sets with every region reachable, empty ones as 0', () => {
    render(<VennOrUpset overlap={THREE} />)
    expect(screen.getByText(/Circle areas to scale; with three segments the overlaps are approximate/)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /customers/ })).toHaveLength(7)
    const empty = screen.getByRole('group', { name: 'Regions with no customers' })
    expect(within(empty).getByRole('button', { name: /In High value and Lapsing only: 0 customers/ })).toBeInTheDocument()
  })

  it('sizes each circle by its segment: area in proportion to customers', () => {
    const { container } = render(<VennOrUpset overlap={THREE} />)
    const r = [...container.querySelectorAll('circle')].map((c) => Number(c.getAttribute('r')))
    expect((r[1] / r[0]) ** 2).toBeCloseTo(500 / 300, 2)
    expect((r[2] / r[0]) ** 2).toBeCloseTo(100 / 300, 2)
  })

  it('says two segments are fully to scale', () => {
    const two: Overlap = {
      customers: 1000,
      sets: THREE.sets.slice(0, 2),
      intersections: [{ segment_ids: [2], size: 350 }, { segment_ids: [1, 2], size: 150 }, { segment_ids: [1], size: 150 }],
    }
    render(<VennOrUpset overlap={two} />)
    expect(screen.getByText(/To scale: circle and overlap areas match the counts/)).toBeInTheDocument()
  })

  it('shows counts that do not fit outside the circles, with a leader line, still clickable', async () => {
    const user = userEvent.setup()
    const tiny: Overlap = {
      customers: 30000,
      sets: [{ segment_id: 1, name: 'Big', size: 28000 }, { segment_id: 2, name: 'Small', size: 60 }],
      intersections: [{ segment_ids: [1], size: 27960 }, { segment_ids: [1, 2], size: 40 }, { segment_ids: [2], size: 20 }],
    }
    const { container } = render(<VennOrUpset overlap={tiny} />)
    expect(screen.queryByRole('group', { name: /too small/i })).not.toBeInTheDocument()
    expect(container.querySelectorAll('line')).toHaveLength(2)
    await user.click(screen.getByRole('button', { name: /In Big and Small: 40 customers/ }))
    expect(screen.getByText('Big AND Small')).toBeInTheDocument()
  })

  it('shows in-any and in-none against the base', () => {
    render(<VennOrUpset overlap={THREE} />)
    expect(screen.getByText('650')).toBeInTheDocument() // in any = 300+150+100+50+50
    expect(screen.getByText(/In none: 350 of 1,000/)).toBeInTheDocument()
  })

  it('explains a picked region in plain language', async () => {
    const user = userEvent.setup()
    render(<VennOrUpset overlap={THREE} />)
    await user.click(screen.getByRole('button', { name: /In High value and UK only/ }))
    expect(screen.getByText('High value AND UK AND NOT Lapsing')).toBeInTheDocument()
    expect(screen.getByText(/15\.0% of all customers/)).toBeInTheDocument()
  })

  it('uses an UpSet chart for 4+ sets and counts non-empty combinations', () => {
    const four: Overlap = {
      ...THREE,
      sets: [...THREE.sets, { segment_id: 4, name: 'New', size: 40 }],
      intersections: [...THREE.intersections, { segment_ids: [4], size: 40 }],
    }
    render(<VennOrUpset overlap={four} />)
    expect(screen.queryByText(/to scale/i)).not.toBeInTheDocument()
    expect(screen.getByText(/6 of 15 combinations/)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /customers in exactly/ })).toHaveLength(6)
  })
})
