import numpy as np
import pandas as pd
import pytest

from app.experiments.analysis import Estimate, bootstrap_diff, cuped, per_customer_metrics, verdict, verdict_reasons, winsorize
from app.experiments.models import DecisionRule


def test_cuped_cuts_variance_and_keeps_the_mean():
    rng = np.random.default_rng(0)
    x = rng.standard_normal(20_000)
    y = 0.7 * x + np.sqrt(1 - 0.7**2) * rng.standard_normal(20_000)
    adj = cuped(y, x)
    assert adj.var() <= 0.6 * y.var()
    assert abs(adj.mean() - y.mean()) < 1e-9


def test_cuped_keeps_the_arm_difference_unbiased():
    rng = np.random.default_rng(1)
    x = rng.standard_normal(10_000)
    arm = np.arange(10_000) % 2 == 0
    y = x + rng.standard_normal(10_000) + np.where(arm, 1.0, 0.0)
    adj = cuped(y, x)
    assert adj[arm].mean() - adj[~arm].mean() == pytest.approx(1.0, abs=0.05)


def test_cuped_with_constant_x_returns_y():  # Review Focus 2
    y = np.array([1.0, 2.0, 5.0])
    np.testing.assert_array_equal(cuped(y, np.zeros(3)), y)


def test_winsorize_clips_the_top():
    x = np.arange(1000, dtype=float)
    w = winsorize(x, upper_q=0.99)
    assert w.max() == pytest.approx(np.quantile(x, 0.99)) and w.min() == 0


def test_bootstrap_finds_a_known_shift():
    rng = np.random.default_rng(2)
    c = rng.standard_normal(5000) + 10
    t = rng.standard_normal(5000) + 11
    e = bootstrap_diff(t, c, n_boot=2000, seed=0)
    assert e.ci_low < 1.0 < e.ci_high and e.ci_low > 0
    assert e.diff == pytest.approx(t.mean() - c.mean())
    assert e.rel == pytest.approx(e.diff / c.mean())
    assert e.rel_ci_low < e.rel < e.rel_ci_high


def test_bootstrap_constant_inputs_give_zero_width():  # Review Focus 2
    e = bootstrap_diff(np.zeros(300), np.zeros(300), seed=0)
    assert e.diff == e.ci_low == e.ci_high == 0
    assert e.rel == e.rel_ci_low == e.rel_ci_high == 0


def test_bootstrap_is_seeded():
    rng = np.random.default_rng(3)
    t, c = rng.standard_normal(500), rng.standard_normal(500)
    assert bootstrap_diff(t, c, seed=4) == bootstrap_diff(t, c, seed=4)


def est(diff, lo, hi, rel=None, base=10.0):
    rel = diff / base if rel is None else rel
    return Estimate(diff=diff, rel=rel, ci_low=lo, ci_high=hi, rel_ci_low=lo / base, rel_ci_high=hi / base)


QUIET = est(0.0, -0.001, 0.001)  # guardrail with no movement
RULE = DecisionRule(mde_rel=0.03, max_churn_increase_pp=0.5, max_send_rate_drop_rel=0.05)


@pytest.mark.parametrize(
    ("gp", "churn", "send", "expected"),
    [
        (est(-0.5, -0.8, -0.2), QUIET, QUIET, "stop"),  # GP CI wholly below 0
        (est(0.8, 0.5, 1.1), est(0.01, 0.006, 0.014, base=0.05), QUIET, "stop"),  # churn +1 pp, CI excludes 0
        (est(0.8, 0.5, 1.1), QUIET, QUIET, "scale"),  # CI above 0, +8% ≥ 3% MDE
        (est(0.05, -0.2, 0.25), QUIET, QUIET, "hold"),  # CI within ±0.3 (3% of €10)
        (est(0.3, -1.0, 1.6), QUIET, QUIET, "unclear"),  # wide CI
        (est(0.2, 0.05, 0.6), QUIET, QUIET, "unclear"),  # above 0, but +2% < MDE and CI reaches past it
    ],
)
def test_verdict_table(gp, churn, send, expected):
    assert verdict(gp, churn, send, RULE, baseline_gp=10.0) == expected


def test_send_rate_breach_stops():
    send = est(-0.8, -1.0, -0.6, base=10.0)  # −8% transfers, CI below 0
    assert verdict(est(0.8, 0.5, 1.1), QUIET, send, RULE, baseline_gp=10.0) == "stop"


def test_unselected_guardrail_is_ignored():
    churn = est(0.01, 0.006, 0.014, base=0.05)
    assert verdict(est(0.8, 0.5, 1.1), churn, QUIET, RULE, baseline_gp=10.0, guardrails=["send_rate"]) == "scale"


def test_scale_needs_churn_shown_within_its_limit():
    churn = est(0.001, -0.003, 0.008, base=0.05)  # +0.1 pp, but the CI reaches +0.8 pp, past the 0.5 pp limit
    assert verdict(est(0.8, 0.5, 1.1), churn, QUIET, RULE, baseline_gp=10.0) == "unclear"


def test_scale_needs_send_rate_shown_within_its_limit():
    send = est(-0.1, -0.8, 0.6, base=10.0)  # −1%, but the CI reaches −8%, past the 5% limit
    assert verdict(est(0.8, 0.5, 1.1), QUIET, send, RULE, baseline_gp=10.0) == "unclear"


def test_guardrail_inside_its_limit_allows_scale():
    churn = est(0.001, -0.002, 0.004, base=0.05)  # CI tops out at +0.4 pp, inside 0.5 pp
    send = est(-0.1, -0.4, 0.2, base=10.0)  # CI bottoms out at −4%, inside 5%
    assert verdict(est(0.8, 0.5, 1.1), churn, send, RULE, baseline_gp=10.0) == "scale"


def test_unselected_inconclusive_guardrail_is_ignored():
    churn = est(0.001, -0.003, 0.008, base=0.05)
    assert verdict(est(0.8, 0.5, 1.1), churn, QUIET, RULE, baseline_gp=10.0, guardrails=["send_rate"]) == "scale"


def codes(gp, churn, send, guardrails=("send_rate", "churn")):
    return [(r.code, r.metric) for r in verdict_reasons(gp, churn, send, RULE, baseline_gp=10.0, guardrails=guardrails)]


def test_reason_gp_down():
    assert codes(est(-0.5, -0.8, -0.2), QUIET, QUIET) == [("gp_down", "gp_per_customer")]


def test_reason_churn_breach_with_gp_flat():
    churn = est(0.01, 0.006, 0.014, base=0.05)
    assert codes(est(0.05, -0.2, 0.25), churn, QUIET) == [("churn_breach", "churn_rate")]


def test_reason_lists_every_cause_of_a_stop():
    churn = est(0.01, 0.006, 0.014, base=0.05)
    send = est(-0.8, -1.0, -0.6, base=10.0)
    assert codes(est(-0.5, -0.8, -0.2), churn, send) == [
        ("gp_down", "gp_per_customer"),
        ("churn_breach", "churn_rate"),
        ("send_breach", "send_rate"),
    ]


def test_reason_scale():
    assert codes(est(0.8, 0.5, 1.1), QUIET, QUIET) == [("gp_up_by_mde", "gp_per_customer")]


def test_reason_guardrail_unproven():
    churn = est(0.001, -0.003, 0.008, base=0.05)  # CI reaches past the 0.5 pp limit
    assert codes(est(0.8, 0.5, 1.1), churn, QUIET) == [("guardrail_unproven", "churn_rate")]


def test_reason_hold_and_inconclusive():
    assert codes(est(0.05, -0.2, 0.25), QUIET, QUIET) == [("within_mde", "gp_per_customer")]
    assert codes(est(0.3, -1.0, 1.6), QUIET, QUIET) == [("inconclusive", "gp_per_customer")]


def test_unselected_guardrail_gives_no_reason():
    churn = est(0.01, 0.006, 0.014, base=0.05)
    assert codes(est(0.8, 0.5, 1.1), churn, QUIET, guardrails=["send_rate"]) == [("gp_up_by_mde", "gp_per_customer")]


VERDICT_OF = {"gp_down": "stop", "churn_breach": "stop", "send_breach": "stop", "gp_up_by_mde": "scale",
              "guardrail_unproven": "unclear", "within_mde": "hold", "inconclusive": "unclear"}


def test_reasons_always_agree_with_the_verdict():
    rng = np.random.default_rng(11)
    for _ in range(2000):
        def rand(scale, base):
            mid = rng.normal(0, scale)
            half = abs(rng.normal(0, scale))
            return est(mid, mid - half, mid + half, base=base)
        gp, churn, send = rand(0.6, 10.0), rand(0.008, 0.05), rand(0.6, 10.0)
        guardrails = [g for g in ("send_rate", "churn") if rng.random() < 0.7]
        v = verdict(gp, churn, send, RULE, baseline_gp=10.0, guardrails=guardrails)
        reasons = verdict_reasons(gp, churn, send, RULE, baseline_gp=10.0, guardrails=guardrails)
        assert reasons and {VERDICT_OF[r.code] for r in reasons} == {v}


def test_bootstrap_level_widens_the_interval():
    rng = np.random.default_rng(5)
    t, c = rng.standard_normal(2000) + 0.1, rng.standard_normal(2000)
    e95 = bootstrap_diff(t, c, seed=1)
    e99 = bootstrap_diff(t, c, seed=1, level=0.99)
    assert e95.level == 0.95 and e99.level == 0.99
    assert e99.ci_low < e95.ci_low and e99.ci_high > e95.ci_high


def test_constant_metrics_get_a_verdict():  # Review Focus 2
    zero = bootstrap_diff(np.zeros(200), np.zeros(200), seed=0)
    assert verdict(zero, zero, zero, RULE, baseline_gp=10.0) == "hold"


def test_per_customer_metrics_fill_missing_activity_with_zero():  # Review Focus 3
    assignment = pd.DataFrame(
        {"customer_id": [1, 2, 3], "arm": ["control", "A", "A"], "corridor_id": ["UK-PL"] * 3, "is_new": [False, True, False]}
    )
    d = pd.Timestamp("2026-12-01")
    sim = pd.DataFrame(
        {
            "customer_id": [1, 1, 3],
            "arm": ["control", "control", "A"],
            "date": [d, d, d],
            "amount": [100.0, 200.0, 50.0],
            "fee_eur": [0.99, 0.99, 0.99],
            "fx_margin_bps": [45, 45, 75],
            "gp_eur": [1.0, 2.0, 0.5],
        }
    )
    churn = pd.DataFrame({"customer_id": [2], "churn_date": [d]})
    pre = pd.DataFrame({"customer_id": [1], "date": [pd.Timestamp("2026-11-20")], "amount": [80.0], "revenue": [1.35], "gp_eur": [0.8]})
    m = per_customer_metrics(assignment, sim, churn, pre, days=30).set_index("customer_id")

    assert list(m.index) == [1, 2, 3]
    assert m.loc[1, ["gp", "transfers", "volume", "sent_any", "churned"]].tolist() == [3.0, 2, 300.0, 1, 0]
    assert m.loc[1, "revenue"] == pytest.approx(2 * 0.99 + 300 * 45 / 1e4)
    assert m.loc[2, ["gp", "transfers", "volume", "revenue", "sent_any", "churned"]].tolist() == [0, 0, 0, 0, 0, 1]
    assert m.loc[2, ["gp_pre", "transfers_pre", "volume_pre", "revenue_pre", "sent_any_pre"]].tolist() == [0, 0, 0, 0, 0]
    assert m.loc[1, ["gp_pre", "transfers_pre", "volume_pre", "revenue_pre", "sent_any_pre"]].tolist() == [0.8, 1, 80.0, 1.35, 1]
    assert m.loc[1, "send_rate"] == pytest.approx(2.0)  # 2 transfers in 30 days = 2 per 30 days
    assert not m.isna().any().any()
