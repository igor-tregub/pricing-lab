from datetime import date

import numpy as np
import pytest

from app.market.engine import Population, effective_change, seasonality, simulate_days, simulate_totals
from app.market.params import MarketParams

N = 20_000
START = date(2026, 12, 1)
DAYS = 28
DATES = np.datetime64(START, "D") + np.arange(DAYS).astype("timedelta64[D]")


def make_pop(n: int = N, active_from=None, churned=None) -> Population:
    return Population(
        customer_id=np.arange(n),
        base_daily_rate=np.full(n, 0.05),
        corridor_rate=np.full(n, 0.05),
        amount_mu=np.full(n, np.log(300.0)),
        amount_sigma=np.full(n, 0.6),
        sensitivity=np.ones(n),
        active_from=np.full(n, np.datetime64("2025-01-01"), dtype="datetime64[D]") if active_from is None else active_from,
        churned=np.zeros(n, dtype=bool) if churned is None else churned,
    )


POP = make_pop()


def run(rel: float = 0.0, seed: int = 1, p: MarketParams | None = None):
    return simulate_days(POP, START, DAYS, np.full(N, rel), p or MarketParams(), np.random.default_rng(seed))


def n_churned(result) -> int:
    return int((~np.isnat(result.churn_date)).sum())


def test_seasonality_factors():
    p = MarketParams()
    d = np.array(["2026-12-07", "2026-11-13", "2026-11-25", "2026-11-01", "2026-11-15"], dtype="datetime64[D]")
    # Mon in December; Fri; Wed payday (25th); Sun 1st (payday); Sun 15th
    expected = [1.0 * 1.25, 1.25, 1.0 * 1.3, 0.7 * 1.3, 0.7]
    assert seasonality(d, p) == pytest.approx(expected)


def test_effective_change_is_loss_averse():
    p = MarketParams()
    assert effective_change(np.array([0.2, -0.2, 0.0]), p) == pytest.approx([0.2, -0.1, 0.0])


def test_no_change_matches_expected_rate():
    p = MarketParams(noise_sd=0)
    r = simulate_days(POP, START, DAYS, np.zeros(N), p, np.random.default_rng(1))
    survival = (1 - p.baseline_churn_daily) ** np.arange(1, DAYS + 1)  # churn is checked before sending
    expected = N * 0.05 * (seasonality(DATES, p) * survival).sum()
    assert len(r.transfers) == pytest.approx(expected, rel=0.02)


def test_increase_reduces_sends_and_raises_churn():
    base, up = run(rel=0.0), run(rel=0.2)
    assert len(up.transfers) < len(base.transfers)
    assert n_churned(up) > n_churned(base)


def test_cut_response_smaller_than_increase():  # loss aversion
    gain = len(run(rel=-0.2).transfers) - len(run(rel=0).transfers)
    loss = len(run(rel=0).transfers) - len(run(rel=0.2).transfers)
    assert 0 < gain < loss


def test_no_sends_after_churn_or_before_signup():
    n = 2_000
    rng = np.random.default_rng(3)
    active_from = np.datetime64(START, "D") + rng.integers(-10, DAYS, n).astype("timedelta64[D]")
    churned = rng.random(n) < 0.1
    pop = make_pop(n, active_from=active_from.astype("datetime64[D]"), churned=churned)
    p = MarketParams(baseline_churn_daily=0.02)  # plenty of churn inside the window
    r = simulate_days(pop, START, DAYS, np.full(n, 0.3), p, np.random.default_rng(4))

    t = r.transfers
    ids = t["customer_id"].to_numpy()
    days = t["date"].to_numpy().astype("datetime64[D]")
    assert (days >= pop.active_from[ids]).all()
    churn = r.churn_date[ids]
    assert (np.isnat(churn) | (days < churn)).all()
    assert not np.isin(pop.customer_id[churned], ids).any()  # already churned: never sends
    assert np.isnat(r.churn_date[churned]).all()
    new_churn = r.churn_date[~np.isnat(r.churn_date)]
    assert len(new_churn) > 0 and (new_churn >= np.datetime64(START)).all()


def test_amounts_rounded_and_clipped():
    pop = make_pop(5_000)
    pop.amount_sigma[:] = 3.0  # very wide, so both clips are hit
    r = simulate_days(pop, START, DAYS, np.zeros(5_000), MarketParams(), np.random.default_rng(5))
    a = r.transfers["amount"].to_numpy()
    assert a.min() == 10 and a.max() == 10_000
    assert np.allclose(a, np.round(a, 2))


def test_deterministic():
    assert run(seed=7).transfers.equals(run(seed=7).transfers)


def test_common_random_numbers():
    # Same seed, different price: a customer who sends under the higher price also sends at the same
    # moment with the same amount under the lower one (send probability only falls as price rises).
    base, up = run(rel=0.0, seed=9), run(rel=0.2, seed=9)
    key = ["customer_id", "date", "amount"]
    merged = up.transfers[key].merge(base.transfers[key], how="left", indicator=True)
    assert (merged["_merge"] == "both").all()


def test_totals_match_the_full_simulation():
    """Decision 26: same seed, same draws, so the totals equal the full run summed per customer."""
    rng = np.random.default_rng(5)
    pop = make_pop(400, active_from=np.where(rng.random(400) < 0.1, np.datetime64("2026-12-10", "D"), np.datetime64("2025-01-01", "D")),
                   churned=rng.random(400) < 0.05)
    rel = rng.normal(0.1, 0.1, 400)
    full = simulate_days(pop, START, DAYS, rel, MarketParams(), np.random.default_rng(9))
    tot = simulate_totals(pop, START, DAYS, rel, MarketParams(), np.random.default_rng(9))
    by = full.transfers.groupby("customer_id").agg(n=("amount", "size"), amount=("amount", "sum"))
    n = np.zeros(400, dtype=int)
    amt = np.zeros(400)
    n[by.index.to_numpy()] = by["n"].to_numpy()
    amt[by.index.to_numpy()] = by["amount"].to_numpy()
    np.testing.assert_array_equal(tot.transfers, n)
    np.testing.assert_allclose(tot.amount, amt, rtol=0, atol=1e-6)
    np.testing.assert_array_equal(tot.churn_date, full.churn_date)
    assert n.sum() > 0 and (~np.isnat(tot.churn_date)).any()
