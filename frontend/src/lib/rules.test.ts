import { describe, expect, it } from 'vitest'
import type { Attributes } from '../api/types'
import { describeRule, describeRules, opsFor } from './rules'

const ATTRS: Attributes = {
  send_country: { type: 'category', label: 'Send country', options: ['DE', 'PL', 'UK'] },
  corridor_id: { type: 'category', label: 'Corridor', options: ['UK-PL', 'DE-TR'] },
  avg_amount_eur: { type: 'number', label: 'Average amount (€)', options: null },
  is_active: { type: 'boolean', label: 'Active (60 days)', options: null },
}

describe('rules helpers', () => {
  it('limits operators by attribute type', () => {
    expect(opsFor('category')).toEqual(['eq', 'ne', 'in'])
    expect(opsFor('boolean')).toEqual(['eq', 'ne'])
    expect(opsFor('number')).toContain('between')
  })

  it('describes rules in plain language', () => {
    expect(describeRule({ attribute: 'send_country', op: 'eq', value: 'UK' }, ATTRS)).toBe('Send country = UK')
    expect(describeRule({ attribute: 'avg_amount_eur', op: 'between', value: [200, 500] }, ATTRS)).toBe(
      'Average amount (€) between 200 and 500',
    )
    expect(describeRule({ attribute: 'corridor_id', op: 'in', value: ['UK-PL', 'DE-TR'] }, ATTRS)).toBe(
      'Corridor in UK→PL, DE→TR',
    )
    expect(describeRule({ attribute: 'is_active', op: 'eq', value: true }, ATTRS)).toBe('Active (60 days) = yes')
    expect(describeRules([], ATTRS)).toBe('All customers')
    expect(
      describeRules(
        [
          { attribute: 'send_country', op: 'eq', value: 'UK' },
          { attribute: 'avg_amount_eur', op: 'gt', value: 500 },
        ],
        ATTRS,
      ),
    ).toBe('Send country = UK AND Average amount (€) > 500')
  })
})
