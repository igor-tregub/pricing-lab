"""The one-page readout of a run (decision 16), stored as JSON and never recomputed.

Each variant is compared with control on the customers of those two arms:
- GP per customer (primary): CUPED with the pre-period GP as covariate, then bootstrap. Not winsorised:
  a price change moves GP most on the largest transfers, so clipping them biased the estimate toward zero
  (about 20% on +15 bps in the Task 16b validation; build decision D69).
- Send rate, volume and revenue per customer: winsorised, then bootstrap.
- Churn rate: a 0/1 per customer, so not winsorised (clipping could erase rare churn); bootstrap only.
Each variant's intervals are at 1 − 0.05/k for k variants (Bonferroni), so the chance that any variant gets
a false verdict stays at 5%. The exploratory corridor and segment breakdowns stay at 95%.
Winsorising thresholds are taken over the two arms pooled, so both arms are clipped at the same value.
"""

from datetime import date

import numpy as np
import pandas as pd
from pydantic import BaseModel

from app.experiments.analysis import (
    GUARDRAILS,
    Estimate,
    Verdict,
    VerdictReason,
    bootstrap_diff,
    cuped,
    per_customer_metrics,
    verdict,
    verdict_reasons,
    winsorize,
)
from app.experiments.models import CONTROL, ExperimentSpec
from app.experiments.power import PowerSuggestion
from app.experiments.elasticity import PriceResponse, elasticity, gp_curve
from app.experiments.projection import ASSUMPTIONS, project_annual
from app.experiments.runner import RunData
from app.experiments.trust import TrustChecks, balance_check, srm_check

ALPHA = 0.05
METRICS = ("gp_per_customer", "send_rate", "churn_rate", "volume_per_customer", "revenue_per_customer")


class AnnualImpact(BaseModel):
    """Projected 12-month GP impact if rolled out to every customer in the segments at launch (decision 25)."""

    per_customer: Estimate  # the test's churn rates last all year
    total_eur: float
    total_ci_low: float
    total_ci_high: float
    population: int
    assumptions: list[str]
    # Decision 31: the variant's churn difference fades over 3 months after the test. None before it.
    per_customer_fading: Estimate | None = None
    total_eur_fading: float | None = None
    total_fading_ci_low: float | None = None
    total_fading_ci_high: float | None = None
    season_factor: float = 1.0


class VariantResult(BaseModel):
    arm: str
    metrics: dict[str, Estimate]
    verdict: Verdict
    reasons: list[VerdictReason] = []  # decision 35; empty in readouts stored before Task 30
    annualised_gp_impact_eur: float  # the straight-line figure from before Task 25, kept for stored readouts
    annual_impact: AnnualImpact | None = None


class DailyPoint(BaseModel):
    date: date
    arm: str
    transfers: int
    volume: float
    gp: float


class CorridorResult(BaseModel):
    corridor_id: str
    arm: str
    n_treatment: int
    n_control: int
    gp_per_customer: Estimate
    exploratory: bool = True


class SegmentResult(BaseModel):
    segment_id: int
    segment_name: str
    arm: str
    n_treatment: int
    n_control: int
    gp_per_customer: Estimate
    exploratory: bool = True


class PeriodMeans(BaseModel):
    gp_per_customer: float
    send_rate: float


class BeforeAfter(BaseModel):
    arm: str
    pre: PeriodMeans
    post: PeriodMeans


class TruthCheck(BaseModel):
    estimate: float
    truth: float
    ci_low: float
    ci_high: float
    covered: bool


class TruePoint(BaseModel):
    x: float
    gp_rel: float


class GroundTruth(BaseModel):
    mean_sensitivity_by_arm: dict[str, float]
    true_gp_effect_per_customer: dict[str, float]  # variant sim − counterfactual, same customers, per customer
    estimate_vs_truth: dict[str, TruthCheck]
    true_annual_effect_per_customer: dict[str, float] = {}  # decision 26; empty in readouts before Task 25
    true_curve: list[TruePoint] = []  # decision 28; empty in readouts before Task 26
    true_best_x: float | None = None
    true_curve_annual: list[TruePoint] = []  # decision 33; empty in readouts before Task 28
    true_best_x_annual: float | None = None


class Readout(BaseModel):
    duration_days: int
    segment_member_total: int
    eligible_share: float
    n_by_arm: dict[str, int]
    baseline_gp_per_customer: float  # control mean, before CUPED and winsorising
    variants: list[VariantResult]
    daily: list[DailyPoint]
    by_corridor: list[CorridorResult]
    by_segment: list[SegmentResult]
    before_after: list[BeforeAfter]
    ground_truth: GroundTruth
    params_version: int
    power: PowerSuggestion | None
    trust: TrustChecks | None = None  # absent in readouts stored before Task 23
    price_response: PriceResponse | None = None  # absent in readouts stored before Task 26


def _gp_estimate(pair: pd.DataFrame, arm: str, seed: int, level: float = 1 - ALPHA) -> Estimate:
    y = cuped(pair["gp"].to_numpy(dtype=float), pair["gp_pre"].to_numpy(dtype=float))
    t = (pair["arm"] == arm).to_numpy()
    return bootstrap_diff(y[t], y[~t], seed=seed, level=level)


def _plain_estimate(pair: pd.DataFrame, col: str, arm: str, seed: int, level: float, clip: bool = True) -> Estimate:
    y = pair[col].to_numpy(dtype=float)
    y = winsorize(y) if clip else y
    t = (pair["arm"] == arm).to_numpy()
    return bootstrap_diff(y[t], y[~t], seed=seed, level=level)


def _subgroups(m: pd.DataFrame, arm: str, groups: dict, seed: int) -> list[tuple]:
    """(key, n_t, n_c, Estimate) for each group with customers in both arms."""
    out = []
    for i, (key, mask) in enumerate(groups.items()):
        pair = m[mask & m["arm"].isin([CONTROL, arm])]
        n_t = int((pair["arm"] == arm).sum())
        n_c = len(pair) - n_t
        if n_t and n_c:
            out.append((key, n_t, n_c, _gp_estimate(pair, arm, seed + i)))
    return out


def build_readout(run: RunData, spec: ExperimentSpec) -> Readout:
    d = spec.duration_days
    m = per_customer_metrics(run.assignment, run.sim, run.churn, run.pre, d)
    m = m.merge(run.assignment[["customer_id", "corridor_id"]], on="customer_id")
    m = m.merge(run.active_days.rename_axis("customer_id").reset_index(), on="customer_id", how="left")
    m["active_days"] = m["active_days"].fillna(0).astype(int)
    rule = spec.prereg.decision_rule
    guardrails = spec.prereg.guardrails or GUARDRAILS
    control = m[m["arm"] == CONTROL]
    baseline_gp = float(control["gp"].mean()) if len(control) else 0.0

    variants: list[VariantResult] = []
    by_corridor: list[CorridorResult] = []
    by_segment: list[SegmentResult] = []
    truth: dict[str, float] = {}
    checks: dict[str, TruthCheck] = {}

    level = 1 - ALPHA / len(spec.variants)  # Bonferroni across variants
    for vi, v in enumerate(spec.variants):
        seed = spec.seed * 10_000 + vi * 1_000
        pair = m[m["arm"].isin([CONTROL, v.name])]
        metrics = {
            "gp_per_customer": _gp_estimate(pair, v.name, seed, level),
            "send_rate": _plain_estimate(pair, "send_rate", v.name, seed + 1, level),
            "churn_rate": _plain_estimate(pair, "churned", v.name, seed + 2, level, clip=False),
            "volume_per_customer": _plain_estimate(pair, "volume", v.name, seed + 3, level),
            "revenue_per_customer": _plain_estimate(pair, "revenue", v.name, seed + 4, level),
        }
        gp = metrics["gp_per_customer"]
        projection = project_annual(pair, v.name, d, seed=seed + 5, level=level, season=run.season_factor)
        proj, fade = projection.per_customer, projection.per_customer_fading
        population = run.segment_member_total
        annual = AnnualImpact(
            per_customer=proj,
            total_eur=proj.diff * population,
            total_ci_low=proj.ci_low * population,
            total_ci_high=proj.ci_high * population,
            population=population,
            assumptions=ASSUMPTIONS,
            per_customer_fading=fade,
            total_eur_fading=fade.diff * population,
            total_fading_ci_low=fade.ci_low * population,
            total_fading_ci_high=fade.ci_high * population,
            season_factor=run.season_factor,
        )
        variants.append(
            VariantResult(
                arm=v.name,
                metrics=metrics,
                verdict=verdict(gp, metrics["churn_rate"], metrics["send_rate"], rule, baseline_gp, guardrails),
                reasons=verdict_reasons(gp, metrics["churn_rate"], metrics["send_rate"], rule, baseline_gp, guardrails),
                annualised_gp_impact_eur=gp.diff / d * 365 * run.segment_member_total * spec.eligible_share,
                annual_impact=annual,
            )
        )

        corridors = {c: m["corridor_id"] == c for c in sorted(m["corridor_id"].unique())}
        for c, n_t, n_c, e in _subgroups(m, v.name, corridors, seed + 100):
            by_corridor.append(CorridorResult(corridor_id=c, arm=v.name, n_treatment=n_t, n_control=n_c, gp_per_customer=e))

        if len(spec.segment_ids) > 1:
            segs = {sid: m["customer_id"].isin(ids) for sid, (_, ids) in run.segments.items()}
            for sid, n_t, n_c, e in _subgroups(m, v.name, segs, seed + 500):
                by_segment.append(
                    SegmentResult(
                        segment_id=sid, segment_name=run.segments[sid][0], arm=v.name, n_treatment=n_t, n_control=n_c, gp_per_customer=e
                    )
                )

        ids = m.loc[m["arm"] == v.name, "customer_id"]
        effect = run.sim.loc[run.sim["customer_id"].isin(ids), "gp_eur"].sum()
        effect -= run.counterfactual.loc[run.counterfactual["customer_id"].isin(ids), "gp_eur"].sum()
        truth[v.name] = float(effect / len(ids)) if len(ids) else 0.0
        checks[v.name] = TruthCheck(
            estimate=gp.diff, truth=truth[v.name], ci_low=gp.ci_low, ci_high=gp.ci_high, covered=gp.ci_low <= truth[v.name] <= gp.ci_high
        )

    daily = (
        run.sim.assign(date=pd.to_datetime(run.sim["date"]).dt.date)
        .groupby(["date", "arm"])
        .agg(transfers=("gp_eur", "size"), volume=("amount", "sum"), gp=("gp_eur", "sum"))
        .reset_index()
    )
    arms = [CONTROL, *(v.name for v in spec.variants)]
    n_by_arm = {a: int((m["arm"] == a).sum()) for a in arms}
    rel = run.rel_change.rename_axis("customer_id").reset_index()
    x_by_arm = rel.merge(run.assignment[["customer_id", "arm"]], on="customer_id").groupby("arm")["rel_change"].mean()
    x_by_arm = {a: (0.0 if a == CONTROL else float(x_by_arm.get(a, 0.0))) for a in arms}
    price_response = PriceResponse(
        x_by_arm=x_by_arm,
        elasticity_by_arm={v.arm: elasticity(v.metrics["send_rate"], x_by_arm[v.arm]) for v in variants},
        curve=gp_curve(m, x_by_arm, seed=spec.seed * 10_000 + 800),
    )
    true_curve = [TruePoint(x=x, gp_rel=y) for x, y in run.true_curve]
    true_curve_annual = [TruePoint(x=x, gp_rel=y) for x, y in run.true_curve_annual]
    trust = TrustChecks(srm=srm_check(n_by_arm, spec.arm_shares()), balance=balance_check(m, arms, spec.seed * 10_000 + 900))
    by_arm = m.groupby("arm")
    sens = pd.Series(run.sensitivity).rename_axis("customer_id").rename("s").reset_index()
    sens = sens.merge(run.assignment[["customer_id", "arm"]], on="customer_id").groupby("arm")["s"].mean()

    return Readout(
        duration_days=d,
        segment_member_total=run.segment_member_total,
        eligible_share=spec.eligible_share,
        n_by_arm=n_by_arm,
        baseline_gp_per_customer=baseline_gp,
        variants=variants,
        daily=[DailyPoint(**r) for r in daily.to_dict("records")],
        by_corridor=by_corridor,
        by_segment=by_segment,
        before_after=[
            BeforeAfter(
                arm=a,
                pre=PeriodMeans(gp_per_customer=float(g["gp_pre"].mean()), send_rate=float(g["send_rate_pre"].mean())),
                post=PeriodMeans(gp_per_customer=float(g["gp"].mean()), send_rate=float(g["send_rate"].mean())),
            )
            for a, g in ((a, by_arm.get_group(a)) for a in arms if a in by_arm.groups)
        ],
        ground_truth=GroundTruth(
            mean_sensitivity_by_arm={a: float(sens[a]) for a in arms if a in sens.index},
            true_gp_effect_per_customer=truth,
            estimate_vs_truth=checks,
            true_annual_effect_per_customer=run.annual_truth,
            true_curve=true_curve,
            true_best_x=_peak(true_curve),
            true_curve_annual=true_curve_annual,
            true_best_x_annual=_peak(true_curve_annual),
        ),
        params_version=run.params_version,
        power=run.power,
        trust=trust,
        price_response=price_response,
    )


def _peak(curve: list[TruePoint]) -> float | None:
    """The price change where a true curve is highest (decisions 28 and 33)."""
    return max(curve, key=lambda p: p.gp_rel).x if curve else None
