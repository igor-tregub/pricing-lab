import { expect, it } from 'vitest'
import { grossProfit } from './economics'

it('matches the backend GP formula', () => {
  expect(grossProfit(1000, 0.99, 45, 0.25, 15)).toBeCloseTo(0.99 + 4.5 - 0.25 - 1.5)
})
