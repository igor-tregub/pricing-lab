from datetime import date, timedelta

import duckdb
import numpy as np
import pytest

from app.db import connect
from app.experiments.power import cuped_rho, n_per_arm, suggest_duration
from app.seed.pipeline import seed_database


@pytest.fixture(scope="module")
def conn(tmp_path_factory):
    c = connect(str(tmp_path_factory.mktemp("pw") / "pw.duckdb"))
    seed_database(c, n_customers=2000, seed=11)
    yield c
    c.close()


def ids(conn, n=None):
    all_ids = np.array([r[0] for r in conn.execute("select customer_id from customers order by 1").fetchall()])
    return all_ids if n is None else all_ids[:n]


def test_n_per_arm_known_values():
    assert n_per_arm(1.0, 0.1) == 1570
    assert n_per_arm(2.0, 0.1) == 6280


def test_n_per_arm_more_power_needs_more():
    assert n_per_arm(1.0, 0.1, power=0.9) > n_per_arm(1.0, 0.1)


def test_suggests_a_whole_number_of_weeks(conn):
    s = suggest_duration(conn, ids(conn), arms=2, mde_rel=0.2, control_share=0.5)
    assert s.duration_days is not None and s.duration_days % 7 == 0 and 7 <= s.duration_days <= 84
    assert not s.underpowered
    assert s.available_per_arm == 1000 and s.available_per_arm >= s.required_per_arm
    assert s.baseline_gp_per_customer > 0 and s.sd > 0


def test_picks_the_first_duration_that_is_enough(conn):
    s = suggest_duration(conn, ids(conn), arms=2, mde_rel=0.2, control_share=0.5)
    if s.duration_days > 7:
        shorter = suggest_duration(conn, ids(conn), arms=2, mde_rel=0.2, control_share=0.5, durations=[s.duration_days - 7])
        assert shorter.underpowered


def test_uneven_split_uses_the_smallest_arm(conn):
    s = suggest_duration(conn, ids(conn), arms=3, mde_rel=0.2, control_share=0.5)
    assert s.available_per_arm == 500  # 2000 × 0.25


def test_too_few_customers_is_underpowered_with_84_day_numbers(conn):
    s = suggest_duration(conn, ids(conn, 50), arms=2, mde_rel=0.03, control_share=0.5)
    assert s.duration_days is None and s.underpowered
    assert s.available_per_arm == 25 and s.required_per_arm > 25
    full = suggest_duration(conn, ids(conn, 50), arms=2, mde_rel=0.03, control_share=0.5, durations=[84])
    assert (s.baseline_gp_per_customer, s.sd) == (full.baseline_gp_per_customer, full.sd)


def test_more_variants_need_more_per_arm(conn):
    """The readout corrects for the number of variants (α/k), so the sample size must too."""
    one = suggest_duration(conn, ids(conn), arms=2, mde_rel=0.2, control_share=0.5, durations=[28])
    three = suggest_duration(conn, ids(conn), arms=4, mde_rel=0.2, control_share=0.25, durations=[28])
    assert three.required_per_arm_plain == n_per_arm(one.sd, 0.2 * one.baseline_gp_per_customer, alpha=0.05 / 3)
    assert three.required_per_arm == n_per_arm(three.sd_cuped, 0.2 * three.baseline_gp_per_customer, alpha=0.05 / 3)
    assert three.required_per_arm > one.required_per_arm


TODAY = date(2026, 11, 30)


def tiny_db(gp_first: list[float], gp_second: list[float], days: int) -> duckdb.DuckDBPyConnection:
    """One transfer per customer in each of two back-to-back windows: (today − 2D, today − D] and (today − D, today]."""
    c = duckdb.connect()
    c.execute("create table meta (today date)")
    c.execute("insert into meta values (?)", [TODAY])
    c.execute("create table transfers (customer_id bigint, date date, gp_eur double)")
    for i, (a, b) in enumerate(zip(gp_first, gp_second)):
        c.execute("insert into transfers values (?, ?, ?)", [i, TODAY - timedelta(days=days + 1), a])
        c.execute("insert into transfers values (?, ?, ?)", [i, TODAY - timedelta(days=1), b])
    return c


def test_cuped_rho_is_one_when_both_windows_match():
    gp = list(np.linspace(1, 20, 50))
    assert cuped_rho(tiny_db(gp, gp, 28), np.arange(50), 28) == pytest.approx(1.0)


def test_cuped_rho_is_near_zero_without_shared_signal():
    rng = np.random.default_rng(0)
    c = tiny_db(list(rng.gamma(2, 5, 2000)), list(rng.gamma(2, 5, 2000)), 28)
    assert abs(cuped_rho(c, np.arange(2000), 28)) < 0.06


def test_cuped_rho_is_zero_when_a_window_is_constant():
    assert cuped_rho(tiny_db([5.0] * 20, list(np.linspace(1, 9, 20)), 14), np.arange(20), 14) == 0.0


def test_cuped_shortens_the_plan(conn):
    s = suggest_duration(conn, ids(conn), arms=2, mde_rel=0.2, control_share=0.5)
    assert 0 < s.rho < 1 and s.variance_reduction == pytest.approx(s.rho**2)
    assert s.sd_cuped == pytest.approx(s.sd * np.sqrt(1 - s.rho**2))
    assert s.required_per_arm == n_per_arm(s.sd_cuped, 0.2 * s.baseline_gp_per_customer)
    assert s.required_per_arm <= s.required_per_arm_plain
    assert s.duration_days_plain is None or s.duration_days <= s.duration_days_plain
