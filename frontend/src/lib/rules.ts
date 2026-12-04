/** Segment-rule helpers shared by the rule editor, segment list and overlap chart. */
import type { AttrSpec, Attributes, Rule, RuleOp, RuleValue } from '../api/types'
import { corridor } from './format'

const OPS_BY_TYPE: Record<AttrSpec['type'], RuleOp[]> = {
  number: ['eq', 'ne', 'lt', 'lte', 'gt', 'gte', 'between', 'in'],
  category: ['eq', 'ne', 'in'],
  boolean: ['eq', 'ne'],
}

export const OP_LABEL: Record<RuleOp, string> = {
  eq: '=',
  ne: '≠',
  lt: '<',
  lte: '≤',
  gt: '>',
  gte: '≥',
  between: 'between',
  in: 'in',
}

export function opsFor(type: AttrSpec['type']): RuleOp[] {
  return OPS_BY_TYPE[type]
}

/** How a category value is shown: corridors as "UK→PL", the rest as is. */
export function optionLabel(attribute: string, value: string): string {
  return attribute === 'corridor_id' ? corridor(value) : value
}

function show(attribute: string, v: RuleValue | number | string): string {
  if (typeof v === 'boolean') return v ? 'yes' : 'no'
  if (typeof v === 'string') return optionLabel(attribute, v)
  return String(v)
}

export function describeRule(rule: Rule, attrs: Attributes): string {
  const label = attrs[rule.attribute]?.label ?? rule.attribute
  const v = rule.value
  if (rule.op === 'between' && Array.isArray(v)) return `${label} between ${show(rule.attribute, v[0])} and ${show(rule.attribute, v[1])}`
  if (rule.op === 'in' && Array.isArray(v)) return `${label} in ${v.map((x) => show(rule.attribute, x)).join(', ')}`
  return `${label} ${OP_LABEL[rule.op]} ${Array.isArray(v) ? v.join(', ') : show(rule.attribute, v)}`
}

export function describeRules(rules: Rule[], attrs: Attributes): string {
  return rules.length === 0 ? 'All customers' : rules.map((r) => describeRule(r, attrs)).join(' AND ')
}
