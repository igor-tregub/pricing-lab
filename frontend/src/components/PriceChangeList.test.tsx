import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import type { PriceCell } from '../api/types'
import type { DraftChange } from '../lib/experiments'
import { PriceChangeList } from './PriceChangeList'

const BASE: PriceCell[] = [
  { corridor_id: 'UK-PL', fee_eur: 0.99, fx_margin_bps: 45 },
  { corridor_id: 'UK-RO', fee_eur: 0.99, fx_margin_bps: 60 },
]

function Harness({ start = [], warnings = {} }: { start?: DraftChange[]; warnings?: Record<number, string> }) {
  const [value, setValue] = useState<DraftChange[]>(start)
  return <PriceChangeList name="A" base={BASE} targetedCorridors={['UK-PL', 'UK-RO']} value={value} onChange={setValue} warnings={warnings} />
}

const row = (corridor: string) => screen.getByRole('row', { name: new RegExp(`^${corridor}`) })

describe('PriceChangeList', () => {
  it('starts empty and says the variant charges the same as control', () => {
    render(<Harness />)
    expect(screen.getByText('Same as control. Add a change to price this variant.')).toBeInTheDocument()
    expect(within(row('UK→PL')).getAllByText('–')).toHaveLength(2)
  })

  it('adds a rule for chosen corridors and shows the result with the rule behind it', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Add change to A' }))
    expect(screen.getByLabelText('A rule 1 value')).toHaveValue('')
    await user.selectOptions(screen.getByLabelText('A rule 1 scope'), 'some')
    const corridors = screen.getByRole('group', { name: 'A rule 1 corridors' })
    expect(within(corridors).getByLabelText('UK→PL')).not.toBeChecked() // nothing picked for you
    await user.click(within(corridors).getByLabelText('UK→PL'))
    await user.click(within(corridors).getByLabelText('UK→RO'))
    await user.selectOptions(screen.getByLabelText('A rule 1 field'), 'fee')
    await user.selectOptions(screen.getByLabelText('A rule 1 method'), 'set')
    await user.type(screen.getByLabelText('A rule 1 value'), '1.29')
    for (const c of ['UK→PL', 'UK→RO']) {
      expect(within(row(c)).getByText('€0.99 → €1.29 (+€0.30, +30.3%)')).toBeInTheDocument()
      expect(within(row(c)).getByText('rule 1')).toBeInTheDocument()
    }
  })

  it('shows the suffix for the field and method', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Add change to A' }))
    const suffix = () => screen.getByLabelText('A rule 1 value').parentElement!.textContent
    expect(suffix()).toBe('± bps') // a new rule: FX margin, ± amount
    await user.selectOptions(screen.getByLabelText('A rule 1 method'), 'pct')
    expect(suffix()).toBe('± %')
    await user.selectOptions(screen.getByLabelText('A rule 1 field'), 'fee')
    await user.selectOptions(screen.getByLabelText('A rule 1 method'), 'set')
    expect(suffix()).toBe('€')
  })

  it('applies rules in order, and moving one changes the result', async () => {
    const user = userEvent.setup()
    render(
      <Harness
        start={[
          { scope: 'all', corridor_ids: [], field: 'fx', method: 'pct', value: 3 },
          { scope: 'some', corridor_ids: ['UK-PL'], field: 'fx', method: 'add', value: 5 },
        ]}
      />,
    )
    expect(within(row('UK→PL')).getByText('45 bps → 51 bps (+6 bps, +13.3%)')).toBeInTheDocument()
    expect(within(row('UK→PL')).getByText('rules 1, 2')).toBeInTheDocument()
    expect(within(row('UK→RO')).getByText('rule 1')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Move A rule 2 up' }))
    expect(within(row('UK→PL')).getByText('45 bps → 52 bps (+7 bps, +15.6%)')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Move A rule 1 up' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move A rule 2 down' })).toBeDisabled()
  })

  it('removes a rule', async () => {
    const user = userEvent.setup()
    render(<Harness start={[{ scope: 'all', corridor_ids: [], field: 'fee', method: 'add', value: 0.2 }]} />)
    expect(within(row('UK→PL')).getByText('€0.99 → €1.19 (+€0.20, +20.2%)')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Remove A rule 1' }))
    expect(screen.getByText('Same as control. Add a change to price this variant.')).toBeInTheDocument()
  })

  it('clears the value when the method changes, so a number is never re-read in another unit', async () => {
    const user = userEvent.setup()
    render(<Harness start={[{ scope: 'all', corridor_ids: [], field: 'fx', method: 'add', value: 5 }]} />)
    await user.selectOptions(screen.getByLabelText('A rule 1 method'), 'pct')
    expect(screen.getByLabelText('A rule 1 value')).toHaveValue('')
  })

  it('shows a rule\'s warning under it', () => {
    render(
      <Harness
        start={[{ scope: 'all', corridor_ids: [], field: 'fx', method: 'pct', value: 0 }]}
        warnings={{ 0: 'A: rule 1 changes nothing.' }}
      />,
    )
    expect(screen.getByText('A: rule 1 changes nothing.')).toBeInTheDocument()
  })
})
