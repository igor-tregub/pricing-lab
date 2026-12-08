"""Pre-launch checks of an experiment spec. Errors block launch; warnings are shown but don't."""

import math

import duckdb
import numpy as np

from app.experiments.models import ExperimentSpec, Variant
from app.pricing.validation import PriceCell, ValidationIssue, validate_prices
from app.segments import store as segment_store
from app.segments.rules import Rule, member_ids

MIN_PER_ARM = 100  # Review Focus 1
MIN_HYPOTHESIS = 20
DURATIONS = set(range(7, 85, 7))


def apply_pct_fee(fee: float, pct: float) -> float:
    """Fee changed by pct percent, rounded half up to the cent (the UI preview uses the same formula)."""
    return math.floor(fee * (100 + pct) + 0.5) / 100


def apply_pct_fx(fx: int, pct: float) -> int:
    """FX margin changed by pct percent, rounded half up to a whole bps (not round(): banker's rounding)."""
    return math.floor(fx * (100 + pct) / 100 + 0.5)


def resolve_prices(variant: Variant, base: list[PriceCell], corridors: set[str]) -> list[PriceCell]:
    """The full price table a variant charges: base prices with its overrides applied, in order, to the
    targeted corridors only. Bulk overrides (corridor_id=None) hit every targeted corridor."""
    out: list[PriceCell] = []
    for cell in base:
        fee, fx = cell.fee_eur, cell.fx_margin_bps
        if cell.corridor_id in corridors:
            for o in variant.overrides:
                if o.corridor_id not in (None, cell.corridor_id):
                    continue
                if o.fee_eur is not None:
                    fee = o.fee_eur
                if o.fee_delta_eur is not None:
                    fee = round(fee + o.fee_delta_eur, 2)
                if o.fee_delta_pct is not None:
                    fee = apply_pct_fee(fee, o.fee_delta_pct)
                if o.fx_margin_bps is not None:
                    fx = o.fx_margin_bps
                if o.fx_delta_bps is not None:
                    fx = fx + o.fx_delta_bps
                if o.fx_delta_pct is not None:
                    fx = apply_pct_fx(fx, o.fx_delta_pct)
        out.append(PriceCell(corridor_id=cell.corridor_id, fee_eur=fee, fx_margin_bps=fx))
    return out


def base_prices(conn: duckdb.DuckDBPyConnection) -> list[PriceCell]:
    rows = conn.execute("select corridor_id, fee_eur, fx_margin_bps from prices order by corridor_id").fetchall()
    return [PriceCell(corridor_id=r[0], fee_eur=r[1], fx_margin_bps=r[2]) for r in rows]


def eligible_union(conn: duckdb.DuckDBPyConnection, segment_ids: list[int]) -> np.ndarray:
    """Distinct customer ids in any of the segments (decision 12). Raises SegmentNotFound."""
    parts = []
    for sid in segment_ids:
        seg = segment_store.get_segment(conn, sid, with_count=False)
        parts.append(member_ids(conn, [Rule(**r) for r in seg["rules"]]))
    return np.unique(np.concatenate(parts)) if parts else np.array([], dtype=np.int64)


def _issue(field: str, message: str, corridor_id: str = "", severity: str = "error") -> ValidationIssue:
    return ValidationIssue(corridor_id=corridor_id, field=field, message=message, severity=severity)


def validate_experiment(conn: duckdb.DuckDBPyConnection, spec: ExperimentSpec) -> list[ValidationIssue]:
    issues: list[ValidationIssue] = []

    # --- Design ---
    total = spec.control_share + sum(v.share for v in spec.variants)
    if abs(total - 1) > 1e-6:
        issues.append(_issue("control_share", f"Arm shares add up to {total:.0%}; they must add up to 100%."))
    if spec.duration_days not in DURATIONS:
        issues.append(_issue("duration_days", "Duration must be whole weeks, from 7 to 84 days."))

    # --- Pre-registration ---
    p = spec.prereg
    if len(p.hypothesis.strip()) < MIN_HYPOTHESIS:
        issues.append(_issue("prereg.hypothesis", f"Write the hypothesis (at least {MIN_HYPOTHESIS} characters)."))
    if not p.guardrails:
        issues.append(_issue("prereg.guardrails", "Pick at least one guardrail metric (send rate, churn)."))
    if p.decision_rule.mde_rel is None or p.decision_rule.mde_rel <= 0:
        issues.append(_issue("prereg.decision_rule.mde_rel", "Set the minimum detectable effect (MDE) above 0."))

    # --- Who is in it ---
    corridors: set[str] = set()
    try:
        union = eligible_union(conn, spec.segment_ids)
    except segment_store.SegmentNotFound as e:
        issues.append(_issue("segment_ids", f"{e}."))
        union = None
    if union is not None:
        eligible = int(round(len(union) * spec.eligible_share))
        smallest = min(spec.arm_shares().values()) * eligible
        if smallest < MIN_PER_ARM:
            issues.append(
                _issue(
                    "segment_ids",
                    f"Each arm needs at least {MIN_PER_ARM} eligible customers; the smallest would have "
                    f"{int(smallest)} ({eligible} eligible in total). Widen the segments or raise the eligible share.",
                )
            )
        if len(union):
            rows = conn.execute(
                "select distinct corridor_id from customers where customer_id in (select unnest($ids))",
                {"ids": union.tolist()},
            ).fetchall()
            corridors = {r[0] for r in rows}

    # --- Variant prices ---
    base = base_prices(conn)
    base_by_id = {c.corridor_id: c for c in base}
    for v in spec.variants:
        for o in v.overrides:
            if o.corridor_id is not None and o.corridor_id not in corridors:
                issues.append(
                    _issue(
                        f"variants.{v.name}",
                        f"{v.name}: no eligible customers send on {o.corridor_id}, so this override has no effect.",
                        corridor_id=o.corridor_id,
                        severity="warning",
                    )
                )
        resolved = [c for c in resolve_prices(v, base, corridors) if c.corridor_id in corridors]
        for i in validate_prices(resolved):
            issues.append(i.model_copy(update={"message": f"{v.name}: {i.message}"}))
        if corridors and all(c == base_by_id[c.corridor_id] for c in resolved):
            issues.append(
                _issue(f"variants.{v.name}", f"{v.name} charges the same as control on every targeted corridor.", severity="warning")
            )

    return issues
