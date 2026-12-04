import { render, screen } from '@testing-library/react'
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
  it('draws a Venn for 3 sets with every region, empty ones as 0', () => {
    render(<VennOrUpset overlap={THREE} />)
    expect(screen.getByText(/not to scale/i)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /customers/ })).toHaveLength(7)
    expect(screen.getByRole('button', { name: /In High value and Lapsing only: 0 customers/ })).toBeInTheDocument()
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
    expect(screen.queryByText(/not to scale/i)).not.toBeInTheDocument()
    expect(screen.getByText(/6 of 15 combinations/)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /customers in exactly/ })).toHaveLength(6)
  })
})
