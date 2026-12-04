"""Sample size and duration suggestion for the primary metric (GP per eligible customer)."""

import math
from collections.abc import Sequence
from datetime import date

import duckdb
import numpy as np
from pydantic import BaseModel
from scipy.stats import norm

DURATIONS = tuple(range(7, 85, 7))


class PowerSuggestion(BaseModel):
    """The plan with CUPED (decision 24), and the plain plan for comparison.

    Fields added in Task 24 have defaults so stored readouts from before it still load.
    """

    duration_days: int | None  # None: no duration up to 84 days is enough
    required_per_arm: int
    available_per_arm: int
    baseline_gp_per_customer: float  # mean GP per customer over the duration, from history
    sd: float  # plain sd of GP per customer over the duration
    underpowered: bool
    rho: float = 0.0  # correlation of GP per customer between two back-to-back windows of history
    variance_reduction: float = 0.0  # ρ²: the share of variance CUPED removes
    sd_cuped: float | None = None  # sd × √(1 − ρ²): what the sample size is planned with
    duration_days_plain: int | None = None  # the shortest duration without CUPED
    required_per_arm_plain: int | None = None  # customers per arm without CUPED, at duration_days


def n_per_arm(sd: float, mde_abs: float, alpha: float = 0.05, power: float = 0.8) -> int:
    """Customers needed per arm to detect `mde_abs` in a two-sided test: ceil(2(z₁₋α/₂ + z_power)² sd² / mde²)."""
    z = norm.ppf(1 - alpha / 2) + norm.ppf(power)
    return max(1, math.ceil(2 * z**2 * sd**2 / mde_abs**2))


def _gp_by_days_ago(conn: duckdb.DuckDBPyConnection, customer_ids: np.ndarray, max_days: int) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Per transfer in the last `max_days` days: row index of its customer, days ago (0 = today), GP."""
    today: date = conn.execute("select today from meta").fetchone()[0]
    rows = conn.execute(
        """select customer_id, date_diff('day', date, $today) as ago, gp_eur
           from transfers
           where customer_id in (select unnest($ids)) and date > $today - $days::integer and date <= $today""",
        {"ids": customer_ids.tolist(), "today": today, "days": max_days},
    ).fetchnumpy()
    position = {int(c): i for i, c in enumerate(customer_ids)}
    idx = np.array([position[int(c)] for c in rows["customer_id"]], dtype=np.int64)
    return idx, np.asarray(rows["ago"], dtype=np.int64), np.asarray(rows["gp_eur"], dtype=float)


def _rho(idx: np.ndarray, ago: np.ndarray, gp: np.ndarray, n: int, days: int) -> float:
    """Correlation of per-customer GP between (today − 2D, today − D] and (today − D, today]."""
    if n < 2:
        return 0.0
    first = np.bincount(idx[(ago >= days) & (ago < 2 * days)], weights=gp[(ago >= days) & (ago < 2 * days)], minlength=n)
    second = np.bincount(idx[ago < days], weights=gp[ago < days], minlength=n)
    if first.std() == 0 or second.std() == 0:
        return 0.0
    return float(np.corrcoef(first, second)[0, 1])


def cuped_rho(conn: duckdb.DuckDBPyConnection, customer_ids: np.ndarray, days: int) -> float:
    """How well a D-day window of history predicts the next D days, per customer: the CUPED correlation.

    CUPED removes a share ρ² of the variance, so a test needs (1 − ρ²) times the customers (decision 24).
    0 when either window has no variance.
    """
    ids = np.asarray(customer_ids, dtype=np.int64)
    idx, ago, gp = _gp_by_days_ago(conn, ids, 2 * days)
    return _rho(idx, ago, gp, len(ids), days)


def suggest_duration(
    conn: duckdb.DuckDBPyConnection,
    customer_ids: np.ndarray,
    arms: int,
    mde_rel: float,
    control_share: float,
    durations: Sequence[int] = DURATIONS,
) -> PowerSuggestion:
    """The shortest duration whose history-based sample size fits the smallest arm.

    For each D: per-customer GP over the last D days of history (0 for customers who didn't send) gives
    the mean and sd; mde_abs = mde_rel × mean. Variants split the non-control share equally. α is split across
    the variants (0.05/k), as in the readout's intervals. The sample size is planned with the CUPED sd,
    sd × √(1 − ρ²), with ρ from `cuped_rho` for that D; the plain plan is kept for comparison.
    """
    ids = np.asarray(customer_ids, dtype=np.int64)
    n = len(ids)
    variant_share = (1 - control_share) / max(1, arms - 1)
    available = math.floor(n * min(control_share, variant_share))

    alpha = 0.05 / max(1, arms - 1)
    idx, ago, gp = _gp_by_days_ago(conn, ids, 2 * max(durations))

    def required(sd: float, mde_abs: float) -> int:
        return n_per_arm(sd, mde_abs, alpha=alpha) if mde_abs > 0 and sd > 0 else 10**9

    chosen: PowerSuggestion | None = None
    last: PowerSuggestion | None = None
    for d in durations:
        per_customer = np.bincount(idx[ago < d], weights=gp[ago < d], minlength=n)
        mean = float(per_customer.mean()) if n else 0.0
        sd = float(per_customer.std(ddof=1)) if n > 1 else 0.0
        rho = _rho(idx, ago, gp, n, d)
        sd_cuped = sd * float(np.sqrt(max(0.0, 1 - rho**2)))
        mde_abs = mde_rel * mean
        need, need_plain = required(sd_cuped, mde_abs), required(sd, mde_abs)
        if chosen is None:
            last = PowerSuggestion(
                duration_days=d,
                required_per_arm=need,
                available_per_arm=available,
                baseline_gp_per_customer=mean,
                sd=sd,
                underpowered=available < need,
                rho=rho,
                variance_reduction=rho**2,
                sd_cuped=sd_cuped,
                required_per_arm_plain=need_plain,
            )
            if not last.underpowered:
                chosen = last
        if chosen is not None and available >= need_plain:
            return chosen.model_copy(update={"duration_days_plain": d})
    if chosen is not None:
        return chosen  # enough with CUPED, never enough without it within 84 days
    assert last is not None
    return last.model_copy(update={"duration_days": None, "underpowered": True})


def power_at(n_per_arm: int, sd: float, effect_abs: float, alpha: float = 0.05) -> float:
    """Analytic two-sided power of a difference in means with `n_per_arm` per arm: the inverse of `n_per_arm`."""
    if sd <= 0 or n_per_arm <= 0:
        return 1.0 if effect_abs != 0 else alpha
    z = norm.ppf(1 - alpha / 2)
    shift = abs(effect_abs) / (sd * math.sqrt(2 / n_per_arm))
    return float(norm.cdf(shift - z) + norm.cdf(-shift - z))
