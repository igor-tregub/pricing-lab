"""Behaviour engine: one model generates the 12-month history and simulates every experiment.

Model, per customer i and day d (Δ = relative change in the customer's total price, s = sensitivity):

    Δ'_i      = Δ_i                    if Δ_i > 0
              = loss_aversion × Δ_i    otherwise           (cuts move people less than rises)
    rate_i    = history_weight × base_daily_rate_i + (1 − history_weight) × corridor_rate_i
    u_i       ~ LogNormal(0, noise_sd), one draw per customer per run
    p_send    = min(1, rate_i × u_i × seasonality(d) × exp(−price_weight × s_i × Δ'_i))
    h_i       = baseline_churn_daily × exp(churn_weight × s_i × Δ'_i)
    amount    ~ LogNormal(amount_mu_i, amount_sigma_i), rounded to cents, clipped to [10, 10 000]

    seasonality(d) = weekday factor × payday_factor (day ≥ 25 or day 1) × december_factor (December)

Each day, an active customer first draws churn (absorbing: no sends on or after the churn day), then at
most one send. Nobody acts before `active_from`; a customer who starts churned never acts.

Common random numbers: every random draw is taken from `rng` in a fixed order that does not depend on
`rel_change`. The same seed with a different price therefore replays the same luck, so a difference
between two runs is the price effect alone (Task 15's counterfactual relies on this).
"""

from dataclasses import dataclass
from datetime import date

import numpy as np
import pandas as pd

from app.market.params import MarketParams

AMOUNT_MIN = 10.0
AMOUNT_MAX = 10_000.0


@dataclass
class Population:
    """Aligned arrays, one row per customer."""

    customer_id: np.ndarray  # int
    base_daily_rate: np.ndarray  # float, the customer's own historic send rate
    corridor_rate: np.ndarray  # float, mean daily rate of the customer's corridor
    amount_mu: np.ndarray  # float, log-normal location of the amount
    amount_sigma: np.ndarray  # float, log-normal scale of the amount
    sensitivity: np.ndarray  # float, latent price sensitivity s_i (never exposed by the API)
    active_from: np.ndarray  # datetime64[D], signup date
    churned: np.ndarray  # bool, already churned at the start


@dataclass
class SimResult:
    transfers: pd.DataFrame  # columns customer_id, date, amount; ordered by date then customer
    churn_date: np.ndarray  # datetime64[D] per customer; NaT unless the customer churned during this run


@dataclass
class TotalsResult:
    """Per-customer totals of a run, aligned with the population (decision 26): memory O(customers)."""

    transfers: np.ndarray  # int, transfers per customer
    amount: np.ndarray  # float, total amount sent per customer
    churn_date: np.ndarray  # datetime64[D] per customer; NaT unless the customer churned during this run


def seasonality(dates: np.ndarray, p: MarketParams) -> np.ndarray:
    """Send-rate multiplier for each date: weekday × payday × December."""
    d = np.asarray(dates, dtype="datetime64[D]")
    weekday = (d.astype(np.int64) + 3) % 7  # 1970-01-01 was a Thursday; Monday = 0
    month_start = d.astype("datetime64[M]")
    day_of_month = (d - month_start.astype("datetime64[D]")).astype(np.int64) + 1
    is_december = month_start.astype(np.int64) % 12 == 11

    factor = np.asarray(p.weekday_factors, dtype=float)[weekday]
    factor = factor * np.where((day_of_month >= 25) | (day_of_month == 1), p.payday_factor, 1.0)
    return factor * np.where(is_december, p.december_factor, 1.0)


def effective_change(rel_change: np.ndarray, p: MarketParams) -> np.ndarray:
    """Δ' : price rises count fully, cuts count at `loss_aversion`."""
    rel = np.asarray(rel_change, dtype=float)
    return np.where(rel > 0, rel, p.loss_aversion * rel)


def simulate_days(
    pop: Population,
    start: date,
    days: int,
    rel_change: np.ndarray,
    p: MarketParams,
    rng: np.random.Generator,
) -> SimResult:
    """Simulate `days` days from `start` for every customer, under a per-customer relative price change."""
    return _simulate(pop, start, days, rel_change, p, rng, keep_transfers=True)


def simulate_totals(
    pop: Population,
    start: date,
    days: int,
    rel_change: np.ndarray,
    p: MarketParams,
    rng: np.random.Generator,
) -> TotalsResult:
    """`simulate_days` without keeping each transfer: per-customer transfers, amount and churn date.

    The random draws are the same, in the same order, so the totals equal `simulate_days` summed per customer.
    """
    return _simulate(pop, start, days, rel_change, p, rng, keep_transfers=False)


def _simulate(
    pop: Population,
    start: date,
    days: int,
    rel_change: np.ndarray,
    p: MarketParams,
    rng: np.random.Generator,
    keep_transfers: bool,
) -> SimResult | TotalsResult:
    n = len(pop.customer_id)
    start_d = np.datetime64(start, "D")
    dates = start_d + np.arange(days).astype("timedelta64[D]")
    season = seasonality(dates, p)

    # --- Random draws: fixed order and shape, independent of rel_change (common random numbers). ---
    u = np.exp(p.noise_sd * rng.standard_normal(n))

    # --- Price response. ---
    shift = np.asarray(pop.sensitivity, dtype=float) * effective_change(rel_change, p)
    rate = p.history_weight * pop.base_daily_rate + (1 - p.history_weight) * pop.corridor_rate
    send_base = rate * u * np.exp(-p.price_weight * shift)
    hazard = p.baseline_churn_daily * np.exp(p.churn_weight * shift)

    alive = ~np.asarray(pop.churned, dtype=bool)
    churn_date = np.full(n, np.datetime64("NaT", "D"))
    active_from = np.asarray(pop.active_from, dtype="datetime64[D]")

    total_n = np.zeros(n, dtype=np.int64)
    total_amount = np.zeros(n)
    out_ids: list[np.ndarray] = []
    out_days: list[np.ndarray] = []
    out_amounts: list[np.ndarray] = []

    for k in range(days):
        # Draw this day's numbers for everyone, in a fixed order, before deciding anything.
        churn_u = rng.random(n)
        send_u = rng.random(n)
        amount_z = rng.standard_normal(n)

        active = alive & (active_from <= dates[k])

        churns = active & (churn_u < hazard)  # churn first: no send on the churn day
        churn_date[churns] = dates[k]
        alive &= ~churns
        active &= ~churns

        sends = active & (send_u < np.minimum(1.0, send_base * season[k]))
        idx = np.flatnonzero(sends)
        if idx.size:
            amount = np.exp(pop.amount_mu[idx] + pop.amount_sigma[idx] * amount_z[idx])
            amount = np.clip(np.round(amount, 2), AMOUNT_MIN, AMOUNT_MAX)
            if keep_transfers:
                out_ids.append(pop.customer_id[idx])
                out_days.append(np.full(idx.size, dates[k]))
                out_amounts.append(amount)
            else:
                total_n[idx] += 1  # idx has each customer at most once a day
                total_amount[idx] += amount

    if not keep_transfers:
        return TotalsResult(transfers=total_n, amount=total_amount, churn_date=churn_date)

    transfers = pd.DataFrame(
        {
            "customer_id": np.concatenate(out_ids) if out_ids else np.array([], dtype=np.int64),
            "date": np.concatenate(out_days) if out_days else np.array([], dtype="datetime64[D]"),
            "amount": np.concatenate(out_amounts) if out_amounts else np.array([], dtype=float),
        }
    )
    return SimResult(transfers=transfers, churn_date=churn_date)
