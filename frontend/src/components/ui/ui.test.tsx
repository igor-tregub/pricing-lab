import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import { Alert, Button, CheckboxGroup, Field, Tabs } from './index'

describe('ui components', () => {
  it('Field is found by its label', () => {
    render(<Field label="FX margin" suffix="bps" defaultValue="60" />)
    expect(screen.getByLabelText('FX margin')).toHaveValue('60')
  })

  it('Field with an error is marked invalid and shows the message', () => {
    render(<Field label="Fixed fee" error="Fee can't be negative." />)
    const input = screen.getByLabelText('Fixed fee')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription("Fee can't be negative.")
  })

  it('a disabled Button cannot be clicked', async () => {
    const onClick = vi.fn()
    render(
      <Button disabled onClick={onClick}>
        Launch
      </Button>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Launch' }))
    expect(onClick).not.toHaveBeenCalled()
  })

  it('Tabs marks only the active tab as selected', () => {
    render(
      <Tabs
        tabs={[
          { value: 'readout', label: 'Readout' },
          { value: 'design', label: 'Design' },
          { value: 'truth', label: 'Ground truth' },
        ]}
        value="design"
        onChange={() => {}}
      />,
    )
    const selected = screen.getAllByRole('tab').filter((t) => t.getAttribute('aria-selected') === 'true')
    expect(selected.map((t) => t.textContent)).toEqual(['Design'])
  })

  it('arrow keys move between tabs', async () => {
    const onChange = vi.fn()
    render(
      <Tabs
        tabs={[
          { value: 'readout', label: 'Readout' },
          { value: 'design', label: 'Design' },
        ]}
        value="readout"
        onChange={onChange}
      />,
    )
    await userEvent.tab()
    expect(screen.getByRole('tab', { name: 'Readout' })).toHaveFocus()
    await userEvent.keyboard('{ArrowRight}')
    expect(onChange).toHaveBeenCalledWith('design')
    expect(screen.getByRole('tab', { name: 'Design' })).toHaveFocus()
  })

  it('a danger Alert has role="alert"', () => {
    render(
      <Alert tone="danger" title="Can't launch.">
        2 cells have negative margin.
      </Alert>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent("Can't launch.")
  })

  it('CheckboxGroup toggles options and applies presets', async () => {
    function Demo() {
      const [value, setValue] = useState(['a', 'b', 'c'])
      return (
        <CheckboxGroup
          label="Attributes"
          groups={[
            { title: 'Behaviour', options: [{ value: 'a', label: 'Amount' }, { value: 'b', label: 'Frequency' }] },
            { title: 'Demographics', options: [{ value: 'c', label: 'Age' }] },
          ]}
          presets={[{ label: 'Behaviour only', values: ['a', 'b'] }]}
          value={value}
          onChange={setValue}
        />
      )
    }
    render(<Demo />)
    const user = userEvent.setup()
    expect(screen.getByRole('group', { name: 'Attributes' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Demographics' })).toBeInTheDocument()
    await user.click(screen.getByLabelText('Amount'))
    expect(screen.getByLabelText('Amount')).not.toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Behaviour only' }))
    expect(screen.getByLabelText('Amount')).toBeChecked()
    expect(screen.getByLabelText('Age')).not.toBeChecked()
    await user.click(screen.getByRole('button', { name: 'All' }))
    expect(screen.getByLabelText('Age')).toBeChecked()
  })
})
