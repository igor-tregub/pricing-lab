import shutil

import pytest
from pydantic import ValidationError

from app.db import connect
from app.experiments.models import DecisionRule, ExperimentSpec, PreRegistration, PriceOverride, Variant
from app.experiments.validation import resolve_prices, validate_experiment
from app.pricing.corridors import CORRIDORS
from app.pricing.validation import PriceCell, validate_prices
from app.segments.rules import Rule
from app.segments.store import create_segment
from app.seed.pipeline import seed_database

BASE = [PriceCell(corridor_id=c.id, fee_eur=c.fee_eur, fx_margin_bps=c.fx_margin_bps) for c in CORRIDORS]


@pytest.fixture(scope="module")
def seeded(tmp_path_factory):
    path = str(tmp_path_factory.mktemp("exp") / "exp.duckdb")
    conn = connect(path)
    seed_database(conn, n_customers=2000, seed=5)
    create_segment(conn, "All UK", [Rule(attribute="send_country", op="eq", value="UK")])  # id 1, ~1,100
    create_segment(conn, "Tiny", [Rule(attribute="age", op="gt", value=74)])  # id 2, a handful
    conn.close()
    return path


@pytest.fixture
def conn(seeded, tmp_path):
    path = tmp_path / "c.duckdb"
    shutil.copy(seeded, path)
    c = connect(str(path))
    yield c
    c.close()


def prereg(**kw) -> PreRegistration:
    base = dict(
        hypothesis="A €0.50 higher UK fee raises GP per customer without hurting send rate.",
        primary_metric="gp_per_customer",
        guardrails=["send_rate", "churn"],
        decision_rule=DecisionRule(mde_rel=0.03),
    )
    return PreRegistration(**{**base, **kw})


def spec(**kw) -> ExperimentSpec:
    base = dict(
        name="UK fee +€0.50",
        segment_ids=[1],
        eligible_share=1.0,
        control_share=0.5,
        variants=[Variant(name="A", share=0.5, overrides=[PriceOverride(corridor_id=None, fee_delta_eur=0.5)])],
        duration_days=28,
        prereg=prereg(),
    )
    return ExperimentSpec(**{**base, **kw})


def fields(issues, severity="error"):
    return {i.field for i in issues if i.severity == severity}


# --- resolve_prices ---


def test_bulk_fx_delta_changes_only_targeted_corridors():
    v = Variant(name="A", share=0.5, overrides=[PriceOverride(corridor_id=None, fx_delta_bps=10)])
    out = {c.corridor_id: c for c in resolve_prices(v, BASE, {"UK-PL", "DE-PL"})}
    base = {c.corridor_id: c for c in BASE}
    changed = {cid for cid in out if out[cid] != base[cid]}
    assert changed == {"UK-PL", "DE-PL"}
    assert out["UK-PL"].fx_margin_bps == 55 and out["DE-PL"].fx_margin_bps == 50
    assert out["UK-PL"].fee_eur == base["UK-PL"].fee_eur


def test_corridor_override_absolute_after_bulk():
    v = Variant(
        name="A",
        share=0.5,
        overrides=[
            PriceOverride(corridor_id=None, fee_delta_eur=0.5),
            PriceOverride(corridor_id="UK-PL", fee_eur=1.29, fx_margin_bps=40),
        ],
    )
    out = {c.corridor_id: c for c in resolve_prices(v, BASE, {"UK-PL", "UK-RO"})}
    assert (out["UK-PL"].fee_eur, out["UK-PL"].fx_margin_bps) == (1.29, 40)
    assert out["UK-RO"].fee_eur == pytest.approx(1.49)


def test_absolute_and_delta_on_same_field_rejected():
    with pytest.raises(ValidationError):
        PriceOverride(corridor_id="UK-PL", fee_eur=1.0, fee_delta_eur=0.1)


def _one(override: PriceOverride, fee: float, fx: int) -> PriceCell:
    """Resolve one bulk override on a single corridor priced at (fee, fx)."""
    base = [PriceCell(corridor_id="UK-PL", fee_eur=fee, fx_margin_bps=fx)]
    (cell,) = resolve_prices(Variant(name="A", share=0.5, overrides=[override]), base, {"UK-PL"})
    return cell


@pytest.mark.parametrize(
    ("pct", "fx", "expected"),
    [(3, 120, 124), (1, 50, 51), (-10, 45, 41), (0.5, 100, 101)],  # 123.6, 50.5 (half up, not banker's 50), 40.5, 100.5
)
def test_bulk_fx_percent_rounds_half_up_to_whole_bps(pct, fx, expected):
    assert _one(PriceOverride(corridor_id=None, fx_delta_pct=pct), 2.0, fx).fx_margin_bps == expected


@pytest.mark.parametrize(
    ("pct", "fee", "expected"),
    [(10, 2.0, 2.2), (1, 2.5, 2.53), (-50, 1.99, 1.0)],  # 252.5 cents half up; 99.5 cents half up
)
def test_bulk_fee_percent_rounds_half_up_to_the_cent(pct, fee, expected):
    assert _one(PriceOverride(corridor_id=None, fee_delta_pct=pct), fee, 50).fee_eur == expected


def test_fx_percent_result_is_a_whole_number():
    cell = _one(PriceOverride(corridor_id=None, fx_delta_pct=3), 2.0, 120)
    assert isinstance(cell.fx_margin_bps, int)


def test_corridor_absolute_wins_over_bulk_percent():
    v = Variant(
        name="A",
        share=0.5,
        overrides=[
            PriceOverride(corridor_id=None, fee_delta_pct=10, fx_delta_pct=10),
            PriceOverride(corridor_id="UK-PL", fee_eur=1.29),
        ],
    )
    out = {c.corridor_id: c for c in resolve_prices(v, BASE, {"UK-PL", "UK-RO"})}
    base = {c.corridor_id: c for c in BASE}
    assert out["UK-PL"].fee_eur == 1.29
    assert out["UK-PL"].fx_margin_bps == round(base["UK-PL"].fx_margin_bps * 1.1)
    assert out["UK-RO"].fee_eur == pytest.approx(round(base["UK-RO"].fee_eur * 1.1, 2))


@pytest.mark.parametrize(
    "kw",
    [
        {"fee_delta_eur": 0.1, "fee_delta_pct": 5},
        {"fee_eur": 1.0, "fee_delta_pct": 5},
        {"fx_delta_bps": 5, "fx_delta_pct": 5},
        {"fx_margin_bps": 50, "fx_delta_pct": 5},
    ],
)
def test_one_form_per_field_includes_percent(kw):
    with pytest.raises(ValidationError):
        PriceOverride(corridor_id=None, **kw)


def test_percent_below_minus_100_gives_a_fee_the_price_checks_reject():
    cell = _one(PriceOverride(corridor_id=None, fee_delta_pct=-150), 2.0, 50)
    assert cell.fee_eur == -1.0
    assert "fee_eur" in {i.field for i in validate_prices([cell])}


# --- validate_experiment ---


def test_valid_spec_has_no_issues(conn):
    assert validate_experiment(conn, spec()) == []


def test_shares_must_sum_to_one(conn):
    assert "control_share" in fields(validate_experiment(conn, spec(control_share=0.4)))


@pytest.mark.parametrize("days", [0, 10, 91, 6])
def test_duration_whole_weeks_7_to_84(conn, days):
    assert "duration_days" in fields(validate_experiment(conn, spec(duration_days=days)))


@pytest.mark.parametrize(
    "bad, field",
    [
        (dict(hypothesis="too short"), "prereg.hypothesis"),
        (dict(guardrails=[]), "prereg.guardrails"),
        (dict(decision_rule=DecisionRule(mde_rel=None)), "prereg.decision_rule.mde_rel"),
    ],
)
def test_missing_prereg_field(conn, bad, field):
    assert field in fields(validate_experiment(conn, spec(prereg=prereg(**bad))))


def test_variant_price_issue_is_prefixed(conn):
    v = Variant(name="Cheap", share=0.5, overrides=[PriceOverride(corridor_id=None, fee_eur=0, fx_margin_bps=5)])
    issues = validate_experiment(conn, spec(variants=[v]))
    neg = [i for i in issues if "negative margin" in i.message]
    assert neg and all(i.message.startswith("Cheap: ") for i in neg)
    assert {i.corridor_id for i in neg} <= {c.id for c in CORRIDORS if c.send_country == "UK"}


def test_fewer_than_100_per_arm(conn):  # Review Focus 1
    issues = validate_experiment(conn, spec(segment_ids=[2]))
    assert "segment_ids" in fields(issues)
    assert any("100" in i.message for i in issues)


def test_small_eligible_share_also_trips_the_minimum(conn):
    assert "segment_ids" in fields(validate_experiment(conn, spec(eligible_share=0.1)))


def test_unknown_segment(conn):
    assert "segment_ids" in fields(validate_experiment(conn, spec(segment_ids=[1, 99])))


def test_identical_variant_is_a_warning_only(conn):
    issues = validate_experiment(conn, spec(variants=[Variant(name="Same", share=0.5, overrides=[])]))
    assert fields(issues) == set()
    assert any(i.severity == "warning" and "Same" in i.message for i in issues)


def test_override_for_untargeted_corridor_warns(conn):
    v = Variant(name="A", share=0.5, overrides=[PriceOverride(corridor_id="DE-PL", fee_delta_eur=0.5)])
    issues = validate_experiment(conn, spec(variants=[v]))
    assert any(i.severity == "warning" and i.corridor_id == "DE-PL" for i in issues)


def test_spec_model_limits():
    with pytest.raises(ValidationError):
        spec(variants=[])
    with pytest.raises(ValidationError):
        spec(segment_ids=[])
    with pytest.raises(ValidationError):
        spec(variants=[Variant(name="A", share=0.25, overrides=[]), Variant(name="A", share=0.25, overrides=[])])
    with pytest.raises(ValidationError):
        spec(variants=[Variant(name="control", share=0.5, overrides=[])])
