import numpy as np
import pytest

from app.db import connect
from app.experiments.power import n_per_arm, suggest_duration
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
    assert three.required_per_arm == n_per_arm(one.sd, 0.2 * one.baseline_gp_per_customer, alpha=0.05 / 3)
    assert three.required_per_arm > one.required_per_arm
