"""Pre-launch checks of an experiment spec. Errors block launch; warnings are shown but don't."""

import math

import duckdb
import numpy as np

from app.experiments.models import ExperimentSpec, PriceChange, Variant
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


def covers(change: PriceChange, corridor_id: str) -> bool:
    return not change.corridor_ids or corridor_id in change.corridor_ids


def apply_change(fee: float, fx: int, change: PriceChange) -> tuple[float, int]:
    """One rule applied to one corridor's price. The UI preview (lib/experiments.ts) mirrors this exactly."""
    v = change.value
    if change.field == "fee":
        if change.method == "set":
            return v, fx
        if change.method == "add":
            return round(fee + v, 2), fx
        return apply_pct_fee(fee, v), fx
    if change.method == "set":
        return fee, int(v)
    if change.method == "add":
        return fee, fx + int(v)
    return fee, apply_pct_fx(fx, v)


def resolve_prices(variant: Variant, base: list[PriceCell], corridors: set[str]) -> list[PriceCell]:
    """The full price table a variant charges: base prices with its changes applied, in list order, to the
    targeted corridors each change covers."""
    out: list[PriceCell] = []
    for cell in base:
        fee, fx = cell.fee_eur, cell.fx_margin_bps
        if cell.corridor_id in corridors:
            for change in variant.changes:
                if covers(change, cell.corridor_id):
                    fee, fx = apply_change(fee, fx, change)
        out.append(PriceCell(corridor_id=cell.corridor_id, fee_eur=fee, fx_margin_bps=fx))
    return out


def corridor_label(corridor_id: str) -> str:
    return corridor_id.replace("-", "→")


def dead_change_issues(variant: Variant, corridors: set[str]) -> list[ValidationIssue]:
    """Warnings for rules that change nothing: none of their corridors is targeted, their change is 0, or a later
    new price on the same field covers every targeted corridor they do."""
    issues = []
    for j, change in enumerate(variant.changes):
        field = f"variants.{variant.name}.changes.{j}"
        prefix = f"{variant.name}: rule {j + 1} changes nothing"
        covered = [c for c in sorted(corridors) if covers(change, c)]
        if not covered:
            issues.append(_issue(field, f"{prefix}: no eligible customers send on its corridors.", severity="warning"))
            continue
        if change.method != "set" and change.value == 0:
            issues.append(_issue(field, f"{prefix}.", severity="warning"))
            continue
        replacing = {}
        for c in covered:
            k = next(
                (k for k, later in enumerate(variant.changes[j + 1 :], start=j + 1)
                 if later.field == change.field and later.method == "set" and covers(later, c)),
                None,
            )
            if k is None:
                break
            replacing[c] = k
        else:
            ks = sorted(set(replacing.values()))
            who = f"rule {ks[0] + 1} replaces" if len(ks) == 1 else f"rules {', '.join(str(k + 1) for k in ks)} replace"
            where = ", ".join(corridor_label(c) for c in covered)
            issues.append(_issue(field, f"{prefix}: {who} it on {where}.", severity="warning"))
    return issues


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
        if corridors:
            issues.extend(dead_change_issues(v, corridors))
        resolved = [c for c in resolve_prices(v, base, corridors) if c.corridor_id in corridors]
        for i in validate_prices(resolved):
            issues.append(i.model_copy(update={"message": f"{v.name}: {i.message}"}))
        if corridors and all(c == base_by_id[c.corridor_id] for c in resolved):
            issues.append(
                _issue(f"variants.{v.name}", f"{v.name} charges the same as control on every targeted corridor.", severity="warning")
            )

    return issues
