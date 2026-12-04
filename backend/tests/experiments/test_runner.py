from datetime import timedelta

import numpy as np
import pandas as pd
import pytest

from app.db import connect
from app.experiments.models import ExperimentSpec, PriceOverride, Variant
from app.experiments.runner import run_experiment
from app.pricing.corridors import CORRIDORS_BY_ID
from app.segments.rules import Rule
from app.segments.store import create_segment
from app.seed.pipeline import seed_database

DAYS = 28


@pytest.fixture(scope="module")
def conn(tmp_path_factory):
    c = connect(str(tmp_path_factory.mktemp("run") / "run.duckdb"))
    seed_database(c, n_customers=3000, seed=7)
    create_segment(c, "UK", [Rule(attribute="send_country", op="eq", value="UK")])  # id 1
    create_segment(c, "DE", [Rule(attribute="send_country", op="eq", value="DE")])  # id 2
    yield c
    c.close()


def spec(**kw) -> ExperimentSpec:
    base = dict(
        name="FX +30",
        segment_ids=[1, 2],
        control_share=0.5,
        variants=[Variant(name="A", share=0.5, overrides=[PriceOverride(fx_delta_bps=30)])],
        duration_days=DAYS,
        seed=3,
    )
    return ExperimentSpec(**{**base, **kw})


@pytest.fixture(scope="module")
def run(conn):
    return run_experiment(conn, spec())


def today(conn):
    return conn.execute("select today from meta").fetchone()[0]


def by_customer(df: pd.DataFrame) -> pd.DataFrame:
    return df.sort_values(["customer_id", "date"]).reset_index(drop=True)


def test_control_sim_equals_counterfactual(run):
    sim = by_customer(run.sim[run.sim.arm == "control"])
    cf = by_customer(run.counterfactual[run.counterfactual.arm == "control"])
    assert len(sim) > 0
    pd.testing.assert_frame_equal(sim, cf)


def test_variant_sends_less_than_its_counterfactual(run):
    ids = run.assignment.loc[run.assignment.arm == "A", "customer_id"]
    sim = run.sim[run.sim.customer_id.isin(ids)]
    cf = run.counterfactual[run.counterfactual.customer_id.isin(ids)]
    assert len(sim) / len(ids) < len(cf) / len(ids)


def test_same_spec_same_sim(conn, run):
    again = run_experiment(conn, spec())
    pd.testing.assert_frame_equal(run.sim, again.sim)
    pd.testing.assert_frame_equal(run.assignment, again.assignment)


def test_dates_are_inside_the_run(conn, run):
    t = today(conn)
    dates = pd.to_datetime(run.sim["date"]).dt.date
    assert dates.min() > t and dates.max() <= t + timedelta(days=DAYS)


def test_fees_are_the_arms_resolved_price(conn, run):
    corridor = run.assignment.set_index("customer_id")["corridor_id"]
    s = run.sim.assign(corridor_id=run.sim.customer_id.map(corridor))
    for _, r in s.drop_duplicates(["arm", "corridor_id"]).iterrows():
        c = CORRIDORS_BY_ID[r.corridor_id]
        bump = 30 if r.arm == "A" else 0
        assert (r.fee_eur, r.fx_margin_bps) == (c.fee_eur, c.fx_margin_bps + bump)
    gp = s.fee_eur + s.amount * s.fx_margin_bps / 1e4 - s.corridor_id.map(
        lambda cid: CORRIDORS_BY_ID[cid].cost_fixed_eur
    ) - s.amount * s.corridor_id.map(lambda cid: CORRIDORS_BY_ID[cid].cost_bps) / 1e4
    np.testing.assert_allclose(s.gp_eur, gp)


def test_snapshot_and_bookkeeping(conn, run):
    n_union = conn.execute("select count(*) from customers where send_country in ('UK', 'DE')").fetchone()[0]
    assert run.segment_member_total == n_union
    assert len(run.assignment) == n_union and set(run.assignment.arm) == {"control", "A"}
    assert list(run.assignment.columns) == ["customer_id", "arm", "corridor_id", "is_new"]
    assert run.churn.customer_id.isin(run.assignment.customer_id).all()
    assert set(run.sensitivity.index) == set(run.assignment.customer_id)
    assert run.params_version == 1


def test_pre_period_is_the_d_days_before_today(conn, run):
    t = today(conn)
    dates = pd.to_datetime(run.pre["date"]).dt.date
    assert dates.min() > t - timedelta(days=DAYS) and dates.max() <= t
    assert run.pre.customer_id.isin(run.assignment.customer_id).all()
    assert list(run.pre.columns) == ["customer_id", "date", "amount", "revenue", "gp_eur"]


def test_segment_snapshot_and_power(conn, run):
    assert set(run.segments) == {1, 2}
    name, ids = run.segments[1]
    assert name == "UK" and set(ids) <= set(run.assignment.customer_id)
    assert run.power is None  # no MDE in the spec, so no suggestion
