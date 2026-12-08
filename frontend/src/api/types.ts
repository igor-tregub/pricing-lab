/** Response shapes of the backend, field names as in the API (snake_case). */

import type { Verdict } from '../lib/tokens'

export type { Verdict }

export interface Page<T> {
  items: T[]
  total: number
}

export interface CustomerRow {
  customer_id: number
  full_name: string
  email: string
  gender: 'M' | 'F' | 'X'
  age: number
  nationality: string
  monthly_income_eur: number
  send_country: string
  corridor_id: string
  tenure_days: number
  transfers_12m: number
  avg_amount_eur: number
  freq_per_month: number
  days_since_last: number // 9999 = never sent
  gp_90d_eur: number
  is_new: boolean
  is_active: boolean
}

export interface CustomerDetail {
  customer: CustomerRow & { address: string; signup_date: string; churned_on: string | null }
  transfers: TransferRow[]
}

export interface TransferRow {
  transfer_id: number
  customer_id: number
  corridor_id: string
  date: string
  amount_eur: number
  recipient_address: string
  fee_eur: number
  fx_margin_bps: number
  revenue_eur: number
  cost_eur: number
  gp_eur: number
}

export interface PriceCell {
  corridor_id: string
  fee_eur: number
  fx_margin_bps: number
}

export interface PriceRow extends PriceCell {
  cost_fixed_eur: number
  cost_bps: number
  gp_at_reference: Record<'50' | '200' | '1000' | '5000', number>
}

export interface ValidationIssue {
  corridor_id: string // "" when not about one corridor
  field: string
  message: string
  severity?: 'error' | 'warning'
}

export interface CorridorSummary {
  corridor_id: string
  customers: number
  volume_12m_eur: number
  gp_12m_eur: number
}

export interface Summary {
  customers: number
  active_customers: number
  transfers_12m: number
  volume_12m_eur: number
  gp_12m_eur: number
  by_corridor: CorridorSummary[]
}

export const CORRIDOR_IDS = [
  'UK-PL', 'UK-RO', 'UK-UA', 'UK-IN', 'UK-NG', 'UK-TR', 'DE-PL', 'DE-RO', 'DE-TR', 'DE-UA', 'PL-UA', 'PL-TR',
] as const

export const REFERENCE_AMOUNTS = [50, 200, 1000, 5000] as const

export type RuleOp = 'eq' | 'ne' | 'lt' | 'lte' | 'gt' | 'gte' | 'between' | 'in'
export type RuleValue = boolean | number | string | (number | string)[]

export interface Rule {
  attribute: string
  op: RuleOp
  value: RuleValue
}

export interface AttrSpec {
  type: 'number' | 'category' | 'boolean'
  label: string
  options: string[] | null
}

export type Attributes = Record<string, AttrSpec>

export interface Segment {
  segment_id: number
  name: string
  rules: Rule[]
  source: 'rules' | 'cluster'
  source_meta: Record<string, unknown> | null
  member_count: number
  created_at: string
  updated_at: string
}

export interface Overlap {
  sets: { segment_id: number; name: string; size: number }[]
  intersections: { segment_ids: number[]; size: number }[]
  customers: number
}

// --- Experiments (Tasks 12–17) ---

export type Guardrail = 'send_rate' | 'churn'

export interface PriceOverride {
  corridor_id: string | null // null = every targeted corridor (bulk)
  fee_eur?: number | null
  fx_margin_bps?: number | null
  fee_delta_eur?: number | null
  fx_delta_bps?: number | null
  /** Percentage changes in percent units (3 = +3%); fee rounds half up to the cent, FX to a whole bps. */
  fee_delta_pct?: number | null
  fx_delta_pct?: number | null
}

export interface Variant {
  name: string
  share: number
  overrides: PriceOverride[]
}

export type VerdictReasonCode = 'gp_down' | 'churn_breach' | 'send_breach' | 'gp_up_by_mde' | 'guardrail_unproven' | 'within_mde' | 'inconclusive'

export interface VerdictReason {
  code: VerdictReasonCode
  metric: 'gp_per_customer' | 'churn_rate' | 'send_rate'
}

export interface DecisionRule {
  mde_rel: number | null
  max_churn_increase_pp: number
  max_send_rate_drop_rel: number
}

export interface PreRegistration {
  hypothesis: string
  primary_metric: 'gp_per_customer'
  guardrails: Guardrail[]
  decision_rule: DecisionRule
}

export interface ExperimentSpec {
  name: string
  segment_ids: number[]
  eligible_share: number
  control_share: number
  variants: Variant[]
  duration_days: number
  seed: number
  prereg: PreRegistration
}

export interface Experiment {
  experiment_id: number
  name: string
  status: 'draft' | 'completed'
  spec: ExperimentSpec
  market_params_version: number | null
  readout: Readout | null
  created_at: string
  run_at: string | null
}

export interface ExperimentSummary {
  experiment_id: number
  name: string
  status: 'draft' | 'completed'
  segment_names: string[]
  variants: string[]
  duration_days: number
  verdicts: Record<string, Verdict> | null
  created_at: string
  run_at: string | null
}

export interface PowerSuggestion {
  duration_days: number | null // null: no duration up to 84 days is enough
  required_per_arm: number
  available_per_arm: number
  baseline_gp_per_customer: number
  sd: number
  underpowered: boolean
  /** Task 24 (decision 24); absent in readouts stored before it. */
  rho?: number
  variance_reduction?: number
  sd_cuped?: number | null
  duration_days_plain?: number | null
  required_per_arm_plain?: number | null
}

export interface Estimate {
  diff: number
  rel: number
  ci_low: number
  ci_high: number
  rel_ci_low: number
  rel_ci_high: number
  /** Confidence level of the intervals; absent in readouts stored before the variant correction (95%). */
  level?: number
}

export type MetricKey = 'gp_per_customer' | 'send_rate' | 'churn_rate' | 'volume_per_customer' | 'revenue_per_customer'

export interface Readout {
  duration_days: number
  segment_member_total: number
  eligible_share: number
  n_by_arm: Record<string, number>
  baseline_gp_per_customer: number
  variants: {
    arm: string
    metrics: Record<MetricKey, Estimate>
    verdict: Verdict
    /** Decision 35: which test of the rule decided the verdict; absent in readouts stored before Task 30. */
    reasons?: VerdictReason[]
    /** The straight-line figure from before Task 25. */
    annualised_gp_impact_eur: number
    /** Task 25 (decision 25); absent in readouts stored before it. */
    annual_impact?: AnnualImpact
  }[]
  daily: { date: string; arm: string; transfers: number; volume: number; gp: number }[]
  by_corridor: { corridor_id: string; arm: string; n_treatment: number; n_control: number; gp_per_customer: Estimate; exploratory: boolean }[]
  by_segment: { segment_id: number; segment_name: string; arm: string; n_treatment: number; n_control: number; gp_per_customer: Estimate; exploratory: boolean }[]
  before_after: { arm: string; pre: { gp_per_customer: number; send_rate: number }; post: { gp_per_customer: number; send_rate: number } }[]
  ground_truth: {
    mean_sensitivity_by_arm: Record<string, number>
    true_gp_effect_per_customer: Record<string, number>
    estimate_vs_truth: Record<string, { estimate: number; truth: number; ci_low: number; ci_high: number; covered: boolean }>
    /** Task 25 (decision 26); absent or empty in readouts stored before it. */
    true_annual_effect_per_customer?: Record<string, number>
    /** Task 26 (decision 28); absent or empty in readouts stored before it. */
    true_curve?: { x: number; gp_rel: number }[]
    true_best_x?: number | null
    /** Task 28 (decision 33); absent or empty in readouts stored before it. */
    true_curve_annual?: { x: number; gp_rel: number }[]
    true_best_x_annual?: number | null
  }
  params_version: number
  power: PowerSuggestion | null
  /** Absent in readouts stored before Task 23. */
  trust?: TrustChecks
  /** Absent in readouts stored before Task 26. */
  price_response?: PriceResponse | null
}

export interface GpCurve {
  points: { arm: string; x: number; y: number }[]
  b: number
  c: number
  best_x: number | null
  best_ci: [number, number] | null
  in_range: boolean
}

export interface PriceResponse {
  x_by_arm: Record<string, number>
  elasticity_by_arm: Record<string, Estimate | null>
  curve: GpCurve | null
}

export interface AnnualImpact {
  per_customer: Estimate
  total_eur: number
  total_ci_low: number
  total_ci_high: number
  population: number
  assumptions: string[]
  /** Decision 31: the variant's churn difference fades over 3 months after the test. */
  per_customer_fading?: Estimate | null
  total_eur_fading?: number | null
  total_fading_ci_low?: number | null
  total_fading_ci_high?: number | null
  season_factor?: number
}

export interface TrustChecks {
  srm: { expected_by_arm: Record<string, number>; chi2: number; p_value: number; ok: boolean }
  balance: { arm: string; metric: 'gp_per_customer' | 'send_rate'; diff: number; rel: number; ci_low: number; ci_high: number }[]
}

// --- Clustering (Tasks 19–20) ---

export interface ElbowPoint {
  k: number
  cost: number
}

export interface ClusterProfile {
  cluster: number
  size: number
  share: number
  avg_amount_eur: number
  freq_per_month: number
  days_since_last: number // median
  gp_90d_eur: number
  top_corridors: [string, number][]
  top_nationality: string
  gender_mix: Record<string, number>
}

export interface ProposedRules {
  cluster: number
  rules: Rule[]
  precision: number
  recall: number
  member_count: number
}

export type ClusterAlgorithm = 'k-means' | 'k-modes' | 'k-prototypes'

export interface ClusterAttribute {
  name: string
  group: 'behaviour' | 'demographics'
  kind: 'number' | 'category'
}

export interface ClusterRun {
  run_id: string
  k: number
  seed: number
  attributes: string[]
  algorithm: ClusterAlgorithm
  profiles: ClusterProfile[]
  projection: { x: number; y: number; cluster: number }[]
  proposed: ProposedRules[]
}

// --- Market model (Task 21) ---

export interface MarketParams {
  history_weight: number
  price_weight: number
  churn_weight: number
  baseline_churn_daily: number
  loss_aversion: number
  noise_sd: number
  weekday_factors: [number, number, number, number, number, number, number]
  payday_factor: number
  december_factor: number
}

export interface MarketState {
  version: number
  params: MarketParams
  defaults: MarketParams
  history: { version: number; created_at: string }[]
}

export interface SeedStats {
  customers: number
  transfers: number
  seconds: number
}
