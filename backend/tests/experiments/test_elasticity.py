import numpy as np
import pandas as pd
import pytest

from app.experiments.analysis import Estimate
from app.experiments.elasticity import elasticity, gp_curve


def est(rel: float, lo: float, hi: float) -> Estimate:
    return Estimate(diff=rel, rel=rel, ci_low=lo, ci_high=hi, rel_ci_low=lo, rel_ci_high=hi)


def test_elasticity_divides_by_the_price_change():
    e = elasticity(est(-0.10, -0.14, -0.06), 0.20)
    assert e.diff == pytest.approx(-0.5)
    assert (e.ci_low, e.ci_high) == (pytest.approx(-0.7), pytest.approx(-0.3))


def test_elasticity_swaps_the_ends_for_a_price_cut():
    e = elasticity(est(0.04, 0.02, 0.06), -0.10)
    assert e.diff == pytest.approx(-0.4)
    assert (e.ci_low, e.ci_high) == (pytest.approx(-0.6), pytest.approx(-0.2))


def test_elasticity_is_undefined_for_a_tiny_price_change():
    assert elasticity(est(0.01, 0.0, 0.02), 0.001) is None


def arms_on_curve(b: float, c: float, xs: dict[str, float], n: int = 4000, seed: int = 0) -> pd.DataFrame:
    """Customers whose mean GP is 10 × (1 + y(x)), y = b·x + c·x², with noise; gp_pre is unrelated noise."""
    rng = np.random.default_rng(seed)
    parts = []
    for arm, x in {"control": 0.0, **xs}.items():
        mean = 10 * (1 + b * x + c * x * x)
        parts.append(pd.DataFrame({"arm": arm, "gp": mean + rng.normal(0, 1, n), "gp_pre": rng.normal(10, 1, n)}))
    return pd.concat(parts, ignore_index=True)


def test_curve_recovers_a_known_peak():
    xs = {"A": -0.10, "B": 0.10, "C": 0.25}
    curve = gp_curve(arms_on_curve(0.5, -2.0, xs), {"control": 0.0, **xs}, n_boot=300, seed=1)
    assert curve.b == pytest.approx(0.5, abs=0.02) and curve.c == pytest.approx(-2.0, abs=0.1)
    assert curve.in_range and curve.best_x == pytest.approx(0.125, abs=0.01)
    assert curve.best_ci[0] < curve.best_x < curve.best_ci[1]
    assert {p.arm for p in curve.points} == {"control", "A", "B", "C"}


def test_curve_without_a_peak_in_range_reports_none():
    xs = {"A": 0.05, "B": 0.10}
    curve = gp_curve(arms_on_curve(0.5, 0.0, xs), {"control": 0.0, **xs}, n_boot=200, seed=2)
    assert not curve.in_range and curve.best_x is None and curve.best_ci is None


def test_one_variant_has_no_curve():
    xs = {"A": 0.10}
    assert gp_curve(arms_on_curve(0.5, -2.0, xs), {"control": 0.0, **xs}, n_boot=100, seed=3) is None
