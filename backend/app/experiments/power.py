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
    duration_days: int | None  # None: no duration up to 84 days is enough
    required_per_arm: int
    available_per_arm: int
    baseline_gp_per_customer: float  # mean GP per customer over the duration, from history
    sd: float
    underpowered: bool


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
    the variants (0.05/k), as in the readout's intervals.
    """
    ids = np.asarray(customer_ids, dtype=np.int64)
    n = len(ids)
    variant_share = (1 - control_share) / max(1, arms - 1)
    available = math.floor(n * min(control_share, variant_share))

    idx, ago, gp = _gp_by_days_ago(conn, ids, max(durations))
    last: PowerSuggestion | None = None
    for d in durations:
        per_customer = np.bincount(idx[ago < d], weights=gp[ago < d], minlength=n)
        mean = float(per_customer.mean()) if n else 0.0
        sd = float(per_customer.std(ddof=1)) if n > 1 else 0.0
        mde_abs = mde_rel * mean
        required = n_per_arm(sd, mde_abs, alpha=0.05 / max(1, arms - 1)) if mde_abs > 0 and sd > 0 else 10**9
        last = PowerSuggestion(
            duration_days=d,
            required_per_arm=required,
            available_per_arm=available,
            baseline_gp_per_customer=mean,
            sd=sd,
            underpowered=available < required,
        )
        if not last.underpowered:
            return last
    assert last is not None
    return last.model_copy(update={"duration_days": None, "underpowered": True})


def power_at(n_per_arm: int, sd: float, effect_abs: float, alpha: float = 0.05) -> float:
    """Analytic two-sided power of a difference in means with `n_per_arm` per arm: the inverse of `n_per_arm`."""
    if sd <= 0 or n_per_arm <= 0:
        return 1.0 if effect_abs != 0 else alpha
    z = norm.ppf(1 - alpha / 2)
    shift = abs(effect_abs) / (sd * math.sqrt(2 / n_per_arm))
    return float(norm.cdf(shift - z) + norm.cdf(-shift - z))
