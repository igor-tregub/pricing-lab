import numpy as np
import pandas as pd
import pytest

from app.experiments.trust import balance_check, srm_check


def test_srm_exact_split_passes():
    c = srm_check({"control": 5000, "A": 5000}, {"control": 0.5, "A": 0.5})
    assert c.p_value == pytest.approx(1.0) and c.ok
    assert c.expected_by_arm == {"control": 5000, "A": 5000}


def test_srm_skewed_split_fails():
    c = srm_check({"control": 5200, "A": 4800}, {"control": 0.5, "A": 0.5})
    assert c.chi2 == pytest.approx(16.0)
    assert c.p_value == pytest.approx(6.33e-5, rel=0.01)
    assert not c.ok


def test_srm_uneven_plan_matched_within_rounding_passes():
    c = srm_check({"control": 2501, "A": 2500, "B": 4999}, {"control": 0.25, "A": 0.25, "B": 0.5})
    assert c.ok


def frame(gp_pre_a, gp_pre_c, send_a, send_c):
    n = len(gp_pre_a)
    return pd.DataFrame(
        {
            "arm": ["A"] * n + ["control"] * len(gp_pre_c),
            "gp_pre": np.concatenate([gp_pre_a, gp_pre_c]),
            "send_rate_pre": np.concatenate([send_a, send_c]),
        }
    )


def test_balance_identical_arms_show_no_difference():
    x = np.linspace(0, 10, 200)
    rows = balance_check(frame(x, x, x / 10, x / 10), ["control", "A"], seed=0)
    assert [(r.arm, r.metric) for r in rows] == [("A", "gp_per_customer"), ("A", "send_rate")]
    assert all(r.diff == 0 for r in rows)
    assert all(r.ci_low <= 0 <= r.ci_high for r in rows)


def test_balance_one_row_per_variant_and_metric():
    rng = np.random.default_rng(0)
    m = pd.DataFrame(
        {
            "arm": ["control"] * 300 + ["A"] * 300 + ["B"] * 300,
            "gp_pre": rng.gamma(2, 5, 900),
            "send_rate_pre": rng.poisson(2, 900).astype(float),
        }
    )
    rows = balance_check(m, ["control", "A", "B"], seed=1)
    assert len(rows) == 4 and {r.arm for r in rows} == {"A", "B"}
