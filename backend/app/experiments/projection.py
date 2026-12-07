"""12-month GP impact projected from the test data only (decisions 25 and 31), as a real team would.

Per arm, from the test: g = GP per active customer-day, h = churn events per active customer-day, and s0 =
the share of the arm's customers still active when the test started. GP per day is divided by the season
factor, so a test run in a busy month (December, paydays) isn't carried over the whole year.

The expected GP per customer over H days is s0 × g × Σ_{t<H} survival(t), with survival(t) = Π_{u<t} (1 − h(u)).
Two scenarios for the variant's churn, shown as a range (decision 31):

- **lasting:** each arm keeps the churn rate seen in the test all year;
- **fading:** the variant's difference from control's churn rate holds during the test, then fades linearly to
  nothing over the next FADE_DAYS days (the customers who were going to leave have left).

A 28-day test can't tell these apart: price-sensitive customers leave first, so the survivors churn less than
the test's average (Task 25 finding, D98). The effect is variant minus control per customer, each scenario with
a percentile bootstrap CI that resamples customers within each arm. The frame needs columns arm, gp,
active_days and churned (0/1, churned during the test).

With a gp_pre column (each customer's GP over the same number of days before the test), each customer's test GP is
first adjusted with CUPED, θ pooled over both arms and computed once, as for the main GP result (decision 34): a
chance head start in one arm is then not multiplied over the year. Churn is not adjusted.
"""

from datetime import date, timedelta

import duckdb
import numpy as np
import pandas as pd
from pydantic import BaseModel

from app.experiments.analysis import Estimate, _rel, cuped
from app.experiments.models import CONTROL

HORIZON = 365
FADE_DAYS = 90
BOOT_CHUNK = 100
ASSUMPTIONS = [
    "Two scenarios for churn: the test's churn rates last all year, or the variant's difference from control fades "
    "to nothing over the 3 months after the test.",
    "Customers who churn don't come back, and no new customers join.",
    "GP per active customer-day stays at the test's average, adjusted for each customer's GP before the test (CUPED), "
    "with the season removed using last year's history.",
    "The range is between the two scenarios; the truth can lie outside it.",
]


class Projection(BaseModel):
    per_customer: Estimate  # lasting scenario
    per_customer_fading: Estimate
    assumptions: list[str]


def _arrays(f: pd.DataFrame) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    gp = f["gp"].to_numpy(dtype=float)
    active = f["active_days"].to_numpy(dtype=float)
    churned = f["churned"].to_numpy(dtype=float)
    alive = ((active > 0) | (churned > 0)).astype(float)
    return gp, active, churned, alive


def _rates(gp, active, churned, alive, n: int) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """(s0, g, h) from per-arm sums; each argument may be an array of bootstrap sums."""
    gp, active, churned, alive = (np.asarray(x, dtype=float) for x in (gp, active, churned, alive))
    safe = np.where(active > 0, active, 1.0)
    g = np.where(active > 0, gp / safe, 0.0)
    h = np.clip(np.where(active > 0, churned / safe, 0.0), 0.0, 1.0)
    return alive / n, g, h


def _survival_constant(h: np.ndarray, horizon: int) -> np.ndarray:
    """Σ_{t<H} (1 − h)^t."""
    h = np.asarray(h, dtype=float)
    return np.where(h > 0, (1 - (1 - h) ** horizon) / np.where(h > 0, h, 1.0), float(horizon))


def _fade_weights(days: int, horizon: int, fade_days: int = FADE_DAYS) -> np.ndarray:
    """1 during the test, then linearly down to 0 over `fade_days` days."""
    t = np.arange(horizon)
    return np.clip(1 - (t - days) / fade_days, 0.0, 1.0)


def _survival_path(h_variant: np.ndarray, h_control: np.ndarray, days: int, horizon: int) -> np.ndarray:
    """Σ_{t<H} Π_{u<t} (1 − h(u)), with h(u) = h_c + (h_v − h_c) × fade(u)."""
    hv, hc = np.atleast_1d(np.asarray(h_variant, dtype=float)), np.atleast_1d(np.asarray(h_control, dtype=float))
    path = np.clip(hc[:, None] + (hv - hc)[:, None] * _fade_weights(days, horizon)[None, :], 0.0, 1.0)
    alive = np.cumprod(1 - path, axis=1)
    return 1 + alive[:, :-1].sum(axis=1)


def _scenarios(t_sums, c_sums, nt: int, nc: int, days: int, horizon: int, season: float) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Per-customer projections: (control, variant lasting, variant fading)."""
    s_c, g_c, h_c = _rates(*c_sums, nc)
    s_t, g_t, h_t = _rates(*t_sums, nt)
    control = s_c * g_c / season * _survival_constant(h_c, horizon)
    lasting = s_t * g_t / season * _survival_constant(h_t, horizon)
    fading = s_t * g_t / season * _survival_path(h_t, h_c, days, horizon)
    return control, lasting, fading


def project_arm(gp, active_days, churned, horizon: int = HORIZON, season: float = 1.0) -> float:
    """Projected GP per customer over `horizon` days for one arm, its churn rate lasting."""
    f = pd.DataFrame({"gp": gp, "active_days": active_days, "churned": churned})
    if not len(f):
        return 0.0
    s0, g, h = _rates(*(c.sum() for c in _arrays(f)), len(f))
    return float(s0 * g / season * _survival_constant(h, horizon))


def _estimate(point: float, base: float, boot: np.ndarray, boot_base: np.ndarray, level: float) -> Estimate:
    rel = float(_rel(point, base))
    if boot.size == 0:
        return Estimate(diff=point, rel=rel, ci_low=point, ci_high=point, rel_ci_low=rel, rel_ci_high=rel, level=level)
    tail = (1 - level) / 2
    lo, hi = np.quantile(boot, [tail, 1 - tail])
    rlo, rhi = np.quantile(_rel(boot, boot_base), [tail, 1 - tail])
    return Estimate(diff=point, rel=rel, ci_low=float(lo), ci_high=float(hi), rel_ci_low=float(rlo), rel_ci_high=float(rhi), level=level)


def project_annual(
    m: pd.DataFrame,
    arm: str,
    days: int,
    horizon: int = HORIZON,
    n_boot: int = 2000,
    seed: int = 0,
    level: float = 0.95,
    season: float = 1.0,
) -> Projection:
    """Variant `arm` minus control: projected GP per customer over `horizon` days, both scenarios, with CIs."""
    m = m[m["arm"].isin([arm, CONTROL])]
    if "gp_pre" in m.columns:
        m = m.assign(gp=cuped(m["gp"].to_numpy(dtype=float), m["gp_pre"].to_numpy(dtype=float)))
    t, c = m[m["arm"] == arm], m[m["arm"] == CONTROL]
    ct, cc = _arrays(t), _arrays(c)
    nt, nc = len(t), len(c)
    if nt == 0 or nc == 0:
        zero = Estimate(diff=0.0, rel=0.0, ci_low=0.0, ci_high=0.0, rel_ci_low=0.0, rel_ci_high=0.0, level=level)
        return Projection(per_customer=zero, per_customer_fading=zero, assumptions=ASSUMPTIONS)
    control, lasting, fading = (float(np.atleast_1d(x)[0]) for x in _scenarios([x.sum() for x in ct], [x.sum() for x in cc], nt, nc, days, horizon, season))

    boot_c, boot_l, boot_f = np.empty(0), np.empty(0), np.empty(0)
    if nt >= 2 and nc >= 2:
        rng = np.random.default_rng(seed)
        parts = []
        for start in range(0, n_boot, BOOT_CHUNK):
            k = min(BOOT_CHUNK, n_boot - start)
            it, ic = rng.integers(0, nt, size=(k, nt)), rng.integers(0, nc, size=(k, nc))
            parts.append(_scenarios([x[it].sum(axis=1) for x in ct], [x[ic].sum(axis=1) for x in cc], nt, nc, days, horizon, season))
        boot_c, boot_l, boot_f = (np.concatenate([p[i] for p in parts]) for i in range(3))
    return Projection(
        per_customer=_estimate(lasting - control, control, boot_l - boot_c, boot_c, level),
        per_customer_fading=_estimate(fading - control, control, boot_f - boot_c, boot_c, level),
        assumptions=ASSUMPTIONS,
    )


def season_factor(conn: duckdb.DuckDBPyConnection, customer_ids: np.ndarray, start: date, days: int) -> float:
    """GP per active customer-day in the test's dates one year earlier, relative to the whole year of history.

    Observable from history only, as a real team would estimate it. Active means signed up and not yet churned.
    1.0 when the history can't say.
    """
    today: date = conn.execute("select today from meta").fetchone()[0]
    year_start = today - timedelta(days=364)
    window_start = start - timedelta(days=365)
    window_end = window_start + timedelta(days=days - 1)
    ids = np.asarray(customer_ids, dtype=np.int64).tolist()
    cust = conn.execute(
        "select signup_date, churned_on from customers where customer_id in (select unnest($ids))", {"ids": ids}
    ).df()
    if cust.empty or window_start < year_start:
        return 1.0

    def active_days(lo: date, hi: date) -> float:
        first = pd.to_datetime(cust["signup_date"]).clip(lower=pd.Timestamp(lo))
        last = (pd.to_datetime(cust["churned_on"]) - pd.Timedelta(days=1)).fillna(pd.Timestamp(hi)).clip(upper=pd.Timestamp(hi))
        return float(((last - first).dt.days + 1).clip(lower=0).sum())

    def gp(lo: date, hi: date) -> float:
        return conn.execute(
            "select coalesce(sum(gp_eur), 0) from transfers where customer_id in (select unnest($ids)) and date between $lo and $hi",
            {"ids": ids, "lo": lo, "hi": hi},
        ).fetchone()[0]

    a_w, a_y = active_days(window_start, window_end), active_days(year_start, today)
    g_w, g_y = gp(window_start, window_end), gp(year_start, today)
    if a_w <= 0 or a_y <= 0 or g_y <= 0:
        return 1.0
    return float((g_w / a_w) / (g_y / a_y))
