import json
import math

import numpy as np

import pytest

from app.db import connect
from app.experiments.calibration import (
    SCENARIOS,
    Scenario,
    band_failures,
    unexplained_failures,
    calibration_db,
    run_scenario,
    write_report,
)
from app.experiments.models import PriceChange, Variant
from app.experiments.power import n_per_arm, power_at

AA = Scenario(name="A/A", variant=Variant(name="B", share=0.5), duration_days=14, mde_rel=0.03)
UP = Scenario(name="Increase", variant=Variant(name="B", share=0.5, changes=[PriceChange(field="fx", method="add", value=15)]), duration_days=14, mde_rel=0.03)


def test_power_at_inverts_n_per_arm():
    assert power_at(1570, 1.0, 0.1) == pytest.approx(0.80, abs=0.005)
    assert power_at(n_per_arm(2.0, 0.15), 2.0, 0.15) >= 0.80
    assert power_at(100, 1.0, 0.0) == pytest.approx(0.05, abs=1e-9)


@pytest.fixture(scope="module")
def conn(tmp_path_factory):
    c = connect(str(tmp_path_factory.mktemp("cal") / "cal.duckdb"))
    calibration_db(c, n_customers=1500, seed=42)
    yield c
    c.close()


@pytest.fixture(scope="module")
def up(conn):
    return run_scenario(conn, UP, runs=5, n_boot=200)


def test_run_scenario_rows(up):
    assert len(up.rows) == 5
    for r in up.rows:
        for v in r.model_dump().values():
            assert v is None or isinstance(v, str) or math.isfinite(v)
    assert len({r.estimate for r in up.rows}) == 5
    assert [r.seed for r in up.rows] == [1000, 1001, 1002, 1003, 1004]


def test_same_first_seed_same_result(conn, up):
    assert run_scenario(conn, UP, runs=5, n_boot=200) == up


def test_aa_true_effect_is_zero(conn):
    aa = run_scenario(conn, AA, runs=3, n_boot=200)
    assert all(r.true_effect == 0 and r.true_transfer_effect == 0 for r in aa.rows)
    assert aa.summary.false_positive_rate is not None and aa.summary.detection_rate is None


def test_summary_fields(up):
    s = up.summary
    assert 0 <= s.coverage <= 1 and 0 <= s.detection_rate <= 1 and 0 <= s.predicted_power <= 1
    assert s.false_positive_rate is None
    assert sum(s.verdict_mix.values()) == 5
    assert up.n_customers == 1500 and up.params_version == 1


def test_write_report(tmp_path, conn, up):
    aa = run_scenario(conn, AA, runs=2, n_boot=100)
    md, js = tmp_path / "r.md", tmp_path / "r.json"
    write_report([aa, up], md, js)
    text = md.read_text()
    assert "| A/A |" in text and "| Increase |" in text and "Known deviations" in text
    data = json.loads(js.read_text())
    assert [s["scenario"]["name"] for s in data["scenarios"]] == ["A/A", "Increase"]
    assert data["git_sha"] and data["n_customers"] == 1500


def test_bands_are_defined_for_every_scenario():
    assert [s.name for s in SCENARIOS] == ["A/A", "Increase", "Cut"]


@pytest.mark.slow
def test_full_validation_within_bands(tmp_path):
    c = connect(str(tmp_path / "full.duckdb"))
    calibration_db(c)
    results = [run_scenario(c, s, runs=s.runs) for s in SCENARIOS]
    c.close()
    assert unexplained_failures(band_failures(results)) == []


def test_unexplained_failures_skips_known_deviations(monkeypatch):
    from app.experiments import calibration

    monkeypatch.setattr(calibration, "KNOWN_DEVIATIONS", {"Increase: bias": "explained"})
    failures = ["Increase: bias -5.8 SE, band |bias| < 3 SE", "A/A: false positives 12.0%, band 2–9%"]
    assert unexplained_failures(failures) == ["A/A: false positives 12.0%, band 2–9%"]


def test_no_known_deviations_left():
    from app.experiments.calibration import KNOWN_DEVIATIONS

    assert KNOWN_DEVIATIONS == {}


def test_rows_carry_the_winsorised_comparison(up):
    assert all(math.isfinite(r.estimate_winsorised) for r in up.rows)
    assert math.isfinite(up.summary.bias_winsorised_in_se)


def test_predicted_power_uses_cuped(up):
    """Decision 24/29: the prediction plans with sd × √(1 − ρ²), so it is at least the plain prediction."""
    s = up.summary
    assert 0 < s.rho < 1
    assert s.predicted_power_plain is not None and s.predicted_power >= s.predicted_power_plain
    n = int(np.mean([r.n_per_arm for r in up.rows]))
    sd = float(np.mean([r.sd_control for r in up.rows]))
    assert s.predicted_power == pytest.approx(power_at(n, sd * np.sqrt(1 - s.rho**2), s.mean_true_effect))


def test_annual_projection_is_scored(conn, up):
    """Decision 29: each run's 12-month CI is checked against the true 12-month effect."""
    for r in up.rows:
        assert r.annual_ci_low <= r.annual_estimate <= r.annual_ci_high
    assert 0 <= up.summary.annual_coverage <= up.summary.annual_range_coverage <= 1
    for r in up.rows:
        assert r.annual_fading_ci_low <= r.annual_fading_estimate <= r.annual_fading_ci_high
    aa = run_scenario(conn, AA, runs=2, n_boot=200)
    assert all(r.annual_truth == 0 for r in aa.rows)
