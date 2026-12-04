import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { Attributes, Rule } from '../api/types'
import { RuleEditor } from './RuleEditor'

const ATTRS: Attributes = {
  gender: { type: 'category', label: 'Gender', options: ['F', 'M', 'X'] },
  age: { type: 'number', label: 'Age', options: null },
  corridor_id: { type: 'category', label: 'Corridor', options: ['UK-PL', 'DE-TR'] },
}

function Harness({ onChange, initial }: { onChange: (r: Rule[]) => void; initial: Rule[] }) {
  const [rules, setRules] = useState<Rule[]>(initial)
  return (
    <RuleEditor
      value={rules}
      attributes={ATTRS}
      onChange={(r) => {
        setRules(r)
        onChange(r)
      }}
    />
  )
}

function opValues(select: HTMLElement): string[] {
  return Array.from((select as HTMLSelectElement).options).map((o) => o.value)
}

describe('RuleEditor', () => {
  it('a category attribute hides ordering and between operators', async () => {
    const user = userEvent.setup()
    render(<Harness initial={[{ attribute: 'age', op: 'gt', value: 30 }]} onChange={() => {}} />)
    expect(opValues(screen.getByLabelText('Rule 1 operator'))).toContain('between')
    await user.selectOptions(screen.getByLabelText('Rule 1 attribute'), 'gender')
    const ops = opValues(screen.getByLabelText('Rule 1 operator'))
    expect(ops).toEqual(['eq', 'ne', 'in'])
  })

  it('between renders two inputs and emits [min, max]', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness initial={[{ attribute: 'age', op: 'gt', value: 30 }]} onChange={onChange} />)
    await user.selectOptions(screen.getByLabelText('Rule 1 operator'), 'between')
    const min = screen.getByLabelText('Rule 1 minimum')
    const max = screen.getByLabelText('Rule 1 maximum')
    await user.clear(min)
    await user.type(min, '25')
    await user.clear(max)
    await user.type(max, '40')
    expect(onChange).toHaveBeenLastCalledWith([{ attribute: 'age', op: 'between', value: [25, 40] }])
  })

  it('in on a category is a multi-select of its options', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness initial={[{ attribute: 'corridor_id', op: 'eq', value: 'UK-PL' }]} onChange={onChange} />)
    await user.selectOptions(screen.getByLabelText('Rule 1 operator'), 'in')
    await user.click(screen.getByRole('checkbox', { name: 'DE→TR' }))
    expect(onChange).toHaveBeenLastCalledWith([{ attribute: 'corridor_id', op: 'in', value: ['UK-PL', 'DE-TR'] }])
  })

  it('adds and removes rules', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness initial={[]} onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: 'Add rule' }))
    expect(onChange).toHaveBeenLastCalledWith([{ attribute: 'gender', op: 'eq', value: 'F' }])
    await user.click(screen.getByRole('button', { name: 'Remove rule 1' }))
    expect(onChange).toHaveBeenLastCalledWith([])
  })
})
