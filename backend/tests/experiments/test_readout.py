import json

import pytest

from app.db import connect
from app.experiments.models import DecisionRule, ExperimentSpec, PreRegistration, PriceChange, Variant
from app.experiments.readout import Readout, build_readout
from app.experiments.runner import run_experiment
from app.segments.rules import Rule
from app.segments.store import create_segment
from app.seed.pipeline import seed_database

DAYS = 28


@pytest.fixture(scope="module")
def conn(tmp_path_factory):
    c = connect(str(tmp_path_factory.mktemp("ro") / "ro.duckdb"))
    seed_database(c, n_customers=3000, seed=7)
    create_segment(c, "UK", [Rule(attribute="send_country", op="eq", value="UK")])  # id 1
    create_segment(c, "Young", [Rule(attribute="age", op="lt", value=35)])  # id 2, overlaps UK
    yield c
    c.close()


def spec(**kw) -> ExperimentSpec:
    base = dict(
        name="FX +30",
        segment_ids=[1, 2],
        control_share=0.5,
        variants=[Variant(name="A", share=0.5, changes=[PriceChange(field="fx", method="add", value=30)])],
        duration_days=DAYS,
        seed=3,
        prereg=PreRegistration(
            hypothesis="Thirty more bps lifts GP per customer.",
            guardrails=["send_rate", "churn"],
            decision_rule=DecisionRule(mde_rel=0.05),
        ),
    )
    return ExperimentSpec(**{**base, **kw})


@pytest.fixture(scope="module")
def readout(conn):
    s = spec()
    return build_readout(run_experiment(conn, s), s), run_experiment(conn, s)


def test_n_by_arm_sums_to_assignment(readout):
    r, run = readout
    assert sum(r.n_by_arm.values()) == len(run.assignment)
    assert set(r.n_by_arm) == {"control", "A"}


def test_breakdowns_are_exploratory(readout):
    r, run = readout
    assert r.by_corridor and all(i.exploratory for i in r.by_corridor)
    assert {i.corridor_id for i in r.by_corridor} == set(run.assignment.corridor_id)
    assert {i.segment_id for i in r.by_segment} == {1, 2} and all(i.exploratory for i in r.by_segment)


def test_variant_block(readout):
    r, _ = readout
    (v,) = r.variants
    assert v.arm == "A"
    assert set(v.metrics) == {"gp_per_customer", "send_rate", "churn_rate", "volume_per_customer", "revenue_per_customer"}
    assert v.verdict in {"scale", "hold", "stop", "unclear"}
    gp = v.metrics["gp_per_customer"]
    assert gp.ci_low <= gp.diff <= gp.ci_high
    assert v.metrics["send_rate"].diff < 0  # +30 bps makes customers send less
    expected = gp.diff / DAYS * 365 * r.segment_member_total * 1.0
    assert v.annualised_gp_impact_eur == pytest.approx(expected)


def test_daily_before_after_ground_truth(readout):
    r, run = readout
    assert sum(d.transfers for d in r.daily) == len(run.sim)
    assert {b.arm for b in r.before_after} == {"control", "A"}
    gt = r.ground_truth
    assert set(gt.mean_sensitivity_by_arm) == {"control", "A"}
    ids = run.assignment.loc[run.assignment.arm == "A", "customer_id"]
    truth = (run.sim[run.sim.customer_id.isin(ids)].gp_eur.sum() - run.counterfactual[run.counterfactual.customer_id.isin(ids)].gp_eur.sum()) / len(ids)
    assert gt.true_gp_effect_per_customer["A"] == pytest.approx(truth)
    assert gt.estimate_vs_truth["A"].truth == pytest.approx(truth)


def test_power_and_params_recorded(readout):
    r, _ = readout
    assert r.params_version == 1
    assert r.power is not None and r.power.available_per_arm > 0


def test_readout_round_trips_as_json(readout):
    r, _ = readout
    assert Readout.model_validate_json(r.model_dump_json()) == r
    json.loads(r.model_dump_json())


def test_variant_reasons_match_its_verdict(readout):
    r, _ = readout
    (v,) = r.variants
    assert v.reasons
    assert v.reasons[0].code in {"gp_down", "churn_breach", "send_breach", "gp_up_by_mde", "guardrail_unproven", "within_mde", "inconclusive"}


def test_stored_readout_without_reasons_still_loads(readout):
    r, _ = readout
    data = json.loads(r.model_dump_json())
    for v in data["variants"]:
        del v["reasons"]
    assert Readout.model_validate(data).variants[0].reasons == []


def test_identical_variant_still_reads_out(conn):  # Review Focus 2
    s = spec(variants=[Variant(name="Same", share=0.5, changes=[])], duration_days=7, segment_ids=[1])
    r = build_readout(run_experiment(conn, s), s)
    assert r.variants[0].verdict in {"hold", "unclear"}
    assert r.by_segment == []  # one segment: no per-segment breakdown
    assert r.ground_truth.true_gp_effect_per_customer["Same"] == 0


def test_gp_is_cuped_on_raw_gp_without_winsorising(readout):  # D69: winsorising biased GP toward zero
    from app.experiments.analysis import cuped, per_customer_metrics

    r, run = readout
    m = per_customer_metrics(run.assignment, run.sim, run.churn, run.pre, DAYS)
    y = cuped(m["gp"].to_numpy(), m["gp_pre"].to_numpy())
    t = (m["arm"] == "A").to_numpy()
    assert r.variants[0].metrics["gp_per_customer"].diff == pytest.approx(y[t].mean() - y[~t].mean(), abs=1e-12)


def test_variant_intervals_are_corrected_for_the_number_of_variants(conn):
    """Bonferroni across variants: with k variants each variant's intervals are at 1 − 0.05/k. Breakdowns stay 95%."""
    two = [
        Variant(name="A", share=0.25, changes=[PriceChange(field="fx", method="add", value=30)]),
        Variant(name="B", share=0.25, changes=[PriceChange(field="fx", method="add", value=-15)]),
    ]
    s = spec(control_share=0.5, variants=two)
    r = build_readout(run_experiment(conn, s), s)
    for v in r.variants:
        assert all(e.level == pytest.approx(0.975) for e in v.metrics.values())
    assert all(c.gp_per_customer.level == 0.95 for c in r.by_corridor)


def test_one_variant_keeps_95_percent(readout):
    r, _ = readout
    assert {e.level for e in r.variants[0].metrics.values()} == {0.95}


def test_trust_checks_pass_for_a_real_run(readout):
    r, _ = readout
    assert r.trust is not None and r.trust.srm.ok
    assert sum(r.trust.srm.expected_by_arm.values()) == pytest.approx(sum(r.n_by_arm.values()))
    assert {(b.arm, b.metric) for b in r.trust.balance} == {("A", "gp_per_customer"), ("A", "send_rate")}
    assert Readout.model_validate_json(r.model_dump_json()).trust == r.trust


def test_annual_impact_is_scaled_to_the_whole_segment(readout):
    r, _ = readout
    (v,) = r.variants
    a = v.annual_impact
    assert a is not None and a.population == r.segment_member_total
    assert a.per_customer.ci_low <= a.per_customer.diff <= a.per_customer.ci_high
    assert a.total_eur == pytest.approx(a.per_customer.diff * a.population)
    assert a.total_ci_low <= a.total_eur <= a.total_ci_high
    assert a.per_customer_fading is not None
    assert a.total_eur_fading == pytest.approx(a.per_customer_fading.diff * a.population)
    assert 1.05 < a.season_factor < 1.5  # the test runs in December, above the year's average
    assert len(a.assumptions) == 4


def test_annual_impact_says_gp_is_adjusted_for_history(readout):
    r, _ = readout
    assert any("CUPED" in line for line in r.variants[0].annual_impact.assumptions)


def test_true_annual_effect_per_variant(readout):
    r, run = readout
    assert set(r.ground_truth.true_annual_effect_per_customer) == {"A"}
    assert set(run.active_days.index) == set(run.assignment.customer_id)
    assert run.active_days.between(0, DAYS).all()


def test_active_days_count_days_before_churn(readout):
    _, run = readout
    churned = run.churn.set_index("customer_id")["churn_date"]
    start = run.sim["date"].min()
    days_to_churn = ((churned - start).dt.days).astype(int)
    assert (run.active_days.loc[churned.index] == days_to_churn).all()


@pytest.fixture(scope="module")
def three(conn):
    variants = [
        Variant(name="A", share=0.2, changes=[PriceChange(field="fx", method="add", value=-15)]),
        Variant(name="B", share=0.2, changes=[PriceChange(field="fx", method="add", value=15)]),
        Variant(name="C", share=0.2, changes=[PriceChange(field="fx", method="add", value=30)]),
    ]
    s = spec(control_share=0.4, variants=variants)
    return build_readout(run_experiment(conn, s), s)


def test_price_response_with_three_variants(three):
    pr = three.price_response
    assert pr is not None and pr.x_by_arm["control"] == 0
    assert pr.x_by_arm["A"] < 0 < pr.x_by_arm["B"] < pr.x_by_arm["C"]
    assert set(pr.elasticity_by_arm) == {"A", "B", "C"}
    assert pr.curve is not None and len(pr.curve.points) == 4


def test_true_curve(three):
    gt = three.ground_truth
    assert [p.x for p in gt.true_curve] == pytest.approx([x / 100 for x in range(-30, 31, 5)])
    assert next(p.gp_rel for p in gt.true_curve if p.x == 0) == 0
    assert gt.true_best_x in {p.x for p in gt.true_curve}
    assert Readout.model_validate_json(three.model_dump_json()).ground_truth.true_curve == gt.true_curve


def test_true_curve_annual(three):
    gt = three.ground_truth
    assert [p.x for p in gt.true_curve_annual] == pytest.approx([x / 100 for x in range(-30, 31, 5)])
    assert next(p.gp_rel for p in gt.true_curve_annual if p.x == 0) == 0
    assert gt.true_best_x_annual == max(gt.true_curve_annual, key=lambda p: p.gp_rel).x
    assert Readout.model_validate_json(three.model_dump_json()).ground_truth.true_curve_annual == gt.true_curve_annual


def test_a_readout_stored_before_the_annual_curve_still_loads(three):
    data = json.loads(three.model_dump_json())
    del data["ground_truth"]["true_curve_annual"], data["ground_truth"]["true_best_x_annual"]
    gt = Readout.model_validate(data).ground_truth
    assert gt.true_curve_annual == [] and gt.true_best_x_annual is None


def test_one_variant_has_elasticity_but_no_curve(readout):
    r, _ = readout
    assert r.price_response is not None and r.price_response.curve is None
    assert set(r.price_response.elasticity_by_arm) == {"A"}
