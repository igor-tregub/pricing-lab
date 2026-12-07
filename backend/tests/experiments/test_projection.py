import numpy as np
import pandas as pd
import pytest

from app.experiments.projection import ASSUMPTIONS, project_annual, project_arm


def arm_frame(arm: str, n: int, gp: float, active: int, churned: int = 0, gone_before: int = 0) -> pd.DataFrame:
    """n customers alive at the start (the first `churned` of them churn), plus `gone_before` already churned."""
    return pd.DataFrame(
        {
            "arm": [arm] * (n + gone_before),
            "gp": [gp] * n + [0.0] * gone_before,
            "active_days": [active] * n + [0] * gone_before,
            "churned": [1] * churned + [0] * (n - churned) + [0] * gone_before,
        }
    )


def test_no_churn_is_a_straight_line():
    f = arm_frame("control", 100, gp=2.8, active=28)  # €0.10 per active day
    assert project_arm(f["gp"], f["active_days"], f["churned"], 365) == pytest.approx(36.5)


def test_customers_gone_before_the_test_count_as_zero():
    f = arm_frame("control", 100, gp=2.8, active=28, gone_before=10)
    assert project_arm(f["gp"], f["active_days"], f["churned"], 365) == pytest.approx(36.5 * 100 / 110)


def test_churn_compounds_over_the_horizon():
    f = arm_frame("control", 100, gp=2.8, active=28, churned=28)  # 28 churns over 2,800 active days: h = 1%
    expected = 0.1 * (1 - 0.99**365) / 0.01
    assert project_arm(f["gp"], f["active_days"], f["churned"], 365) == pytest.approx(expected)


def test_identical_arms_project_no_effect():
    m = pd.concat([arm_frame("control", 300, 2.8, 28, churned=3), arm_frame("A", 300, 2.8, 28, churned=3)])
    m["gp"] = m["gp"] + np.tile(np.linspace(-1, 1, 300), 2)  # some spread for the bootstrap
    p = project_annual(m, "A", days=28, n_boot=500, seed=0)
    assert p.per_customer.diff == pytest.approx(0, abs=1e-9)
    assert p.per_customer.ci_low < 0 < p.per_customer.ci_high
    assert p.per_customer.level == 0.95
    assert p.assumptions == ASSUMPTIONS


def test_more_churn_in_the_variant_lowers_the_projection():
    m = pd.concat([arm_frame("control", 300, 3.0, 28, churned=3), arm_frame("A", 300, 3.0, 28, churned=30)])
    m["gp"] = m["gp"] + np.tile(np.linspace(-1, 1, 300), 2)
    p = project_annual(m, "A", days=28, n_boot=500, seed=1, level=0.975)
    assert p.per_customer.diff < 0 and p.per_customer.ci_high < 0 and p.per_customer.level == 0.975
    assert p.per_customer.ci_low <= p.per_customer.diff <= p.per_customer.ci_high


def two_arms(churn_c: int, churn_v: int) -> pd.DataFrame:
    m = pd.concat([arm_frame("control", 300, 3.0, 28, churned=churn_c), arm_frame("A", 300, 3.0, 28, churned=churn_v)])
    m["gp"] = m["gp"] + np.tile(np.linspace(-1, 1, 300), 2)
    return m


def test_season_factor_scales_both_scenarios():
    m = two_arms(3, 30)
    plain = project_annual(m, "A", days=28, n_boot=200, seed=2)
    halved = project_annual(m, "A", days=28, n_boot=200, seed=2, season=2.0)
    assert halved.per_customer.diff == pytest.approx(plain.per_customer.diff / 2)
    assert halved.per_customer_fading.diff == pytest.approx(plain.per_customer_fading.diff / 2)


def test_fading_extra_churn_loses_less():
    p = project_annual(two_arms(3, 30), "A", days=28, n_boot=200, seed=3)
    assert p.per_customer.diff < p.per_customer_fading.diff < 0


def test_fading_extra_retention_gains_less():
    p = project_annual(two_arms(30, 3), "A", days=28, n_boot=200, seed=4)
    assert p.per_customer.diff > p.per_customer_fading.diff > 0


def test_equal_churn_gives_equal_scenarios():
    p = project_annual(two_arms(10, 10), "A", days=28, n_boot=200, seed=5)
    assert p.per_customer_fading.diff == pytest.approx(p.per_customer.diff)


def head_start_arms(head: float) -> pd.DataFrame:
    """Same behaviour in both arms, except that A's customers each earn `head` more GP, before and during the test."""
    base = np.linspace(1, 9, 300)
    c = pd.DataFrame({"arm": "control", "gp": base, "gp_pre": base, "active_days": 28, "churned": 0})
    a = pd.DataFrame({"arm": "A", "gp": base + head, "gp_pre": base + head, "active_days": 28, "churned": 0})
    return pd.concat([c, a], ignore_index=True)


def test_cuped_removes_a_head_start_from_before_the_test():
    m = head_start_arms(head=0.5)
    raw = project_annual(m.drop(columns="gp_pre"), "A", days=28, n_boot=200, seed=0)
    adjusted = project_annual(m, "A", days=28, n_boot=200, seed=0)
    assert raw.per_customer.diff == pytest.approx(0.5 / 28 * 365)
    assert adjusted.per_customer.diff == pytest.approx(0, abs=1e-9)
    assert adjusted.per_customer_fading.diff == pytest.approx(0, abs=1e-9)


def test_no_pre_test_gp_leaves_the_projection_unchanged():
    m = two_arms(churn_c=3, churn_v=12)
    with_zeros = project_annual(m.assign(gp_pre=0.0), "A", days=28, n_boot=300, seed=2)
    without = project_annual(m, "A", days=28, n_boot=300, seed=2)
    assert with_zeros == without


def test_cuped_narrows_the_projection_when_history_predicts_the_test():
    rng = np.random.default_rng(3)
    pre = rng.gamma(2.0, 2.0, 1200)
    m = pd.DataFrame(
        {
            "arm": ["control", "A"] * 600,
            "gp_pre": pre,
            "gp": pre + rng.normal(0, 1.0, 1200),
            "active_days": 28,
            "churned": 0,
        }
    )
    raw = project_annual(m.drop(columns="gp_pre"), "A", days=28, n_boot=400, seed=4)
    adjusted = project_annual(m, "A", days=28, n_boot=400, seed=4)
    width = lambda e: e.ci_high - e.ci_low  # noqa: E731
    assert width(adjusted.per_customer) < 0.6 * width(raw.per_customer)
    assert width(adjusted.per_customer_fading) < 0.6 * width(raw.per_customer_fading)


def test_assumptions_name_the_adjustment():
    assert any("CUPED" in a for a in ASSUMPTIONS)
