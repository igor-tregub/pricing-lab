import shutil

import pytest
from pydantic import ValidationError

from app.db import connect
from app.experiments.models import DecisionRule, ExperimentSpec, PreRegistration, PriceChange, Variant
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
        variants=[Variant(name="A", share=0.5, changes=[PriceChange(field="fee", method="add", value=0.5)])],
        duration_days=28,
        prereg=prereg(),
    )
    return ExperimentSpec(**{**base, **kw})


def fields(issues, severity="error"):
    return {i.field for i in issues if i.severity == severity}


# --- resolve_prices ---


def ch(field, method, value, *corridors) -> PriceChange:
    return PriceChange(corridor_ids=list(corridors), field=field, method=method, value=value)


def prices(*changes: PriceChange, targeted=("UK-PL", "UK-RO")) -> dict[str, PriceCell]:
    v = Variant(name="A", share=0.5, changes=list(changes))
    return {c.corridor_id: c for c in resolve_prices(v, BASE, set(targeted))}


BASE_BY_ID = {c.corridor_id: c for c in BASE}


def test_all_corridor_change_hits_only_targeted_corridors():
    out = prices(ch("fx", "add", 10), targeted=("UK-PL", "DE-PL"))
    changed = {cid for cid in out if out[cid] != BASE_BY_ID[cid]}
    assert changed == {"UK-PL", "DE-PL"}
    assert out["UK-PL"].fx_margin_bps == 55 and out["DE-PL"].fx_margin_bps == 50
    assert out["UK-PL"].fee_eur == BASE_BY_ID["UK-PL"].fee_eur


def test_a_corridor_change_leaves_the_others_at_default():
    out = prices(ch("fee", "set", 1.29, "UK-PL"))
    assert out["UK-PL"].fee_eur == 1.29
    assert out["UK-RO"] == BASE_BY_ID["UK-RO"]


@pytest.mark.parametrize(
    ("change", "fee", "fx"),
    [
        (ch("fee", "set", 1.29), 1.29, 45),
        (ch("fee", "add", 0.2), 1.19, 45),
        (ch("fee", "pct", 10), 1.09, 45),  # 108.9 cents, half up
        (ch("fx", "set", 60), 0.99, 60),
        (ch("fx", "add", -5), 0.99, 40),
        (ch("fx", "pct", 3), 0.99, 46),  # 46.35
    ],
)
def test_each_method_on_each_field(change, fee, fx):
    cell = prices(change)["UK-PL"]  # UK-PL: €0.99, 45 bps
    assert (cell.fee_eur, cell.fx_margin_bps) == (fee, fx)
    assert isinstance(cell.fx_margin_bps, int)


def _one(change: PriceChange, fee: float, fx: int) -> PriceCell:
    """Apply one change to a single corridor priced at (fee, fx)."""
    base = [PriceCell(corridor_id="UK-PL", fee_eur=fee, fx_margin_bps=fx)]
    (cell,) = resolve_prices(Variant(name="A", share=0.5, changes=[change]), base, {"UK-PL"})
    return cell


@pytest.mark.parametrize(
    ("pct", "fx", "expected"),
    [(3, 120, 124), (1, 50, 51), (-10, 45, 41), (0.5, 100, 101)],  # 123.6, 50.5 (half up, not banker's 50), 40.5, 100.5
)
def test_fx_percent_rounds_half_up_to_whole_bps(pct, fx, expected):
    assert _one(ch("fx", "pct", pct), 2.0, fx).fx_margin_bps == expected


@pytest.mark.parametrize(
    ("pct", "fee", "expected"),
    [(10, 2.0, 2.2), (1, 2.5, 2.53), (-50, 1.99, 1.0)],  # 252.5 cents half up; 99.5 cents half up
)
def test_fee_percent_rounds_half_up_to_the_cent(pct, fee, expected):
    assert _one(ch("fee", "pct", pct), fee, 50).fee_eur == expected


def test_changes_apply_in_list_order():
    pct_all, add_pl = ch("fx", "pct", 3), ch("fx", "add", 5, "UK-PL")
    assert prices(pct_all, add_pl)["UK-PL"].fx_margin_bps == 51  # 45 -> 46 -> 51
    assert prices(add_pl, pct_all)["UK-PL"].fx_margin_bps == 52  # 45 -> 50 -> 51.5, half up


def test_a_later_new_price_replaces_earlier_changes():
    assert prices(ch("fee", "add", 0.5), ch("fee", "set", 1.29, "UK-PL"))["UK-PL"].fee_eur == 1.29
    assert prices(ch("fee", "set", 1.29, "UK-PL"), ch("fee", "add", 0.5))["UK-PL"].fee_eur == 1.79


@pytest.mark.parametrize(
    "kw",
    [
        {"field": "fx", "method": "set", "value": 45.5},
        {"field": "fx", "method": "add", "value": 2.5},
        {"field": "fee", "method": "set", "value": 1.0, "corridor_ids": ["XX-YY"]},
        {"field": "fee", "method": "set", "value": 1.0, "corridor_ids": ["UK-PL", "UK-PL"]},
        {"field": "rate", "method": "set", "value": 1.0},
        {"field": "fee", "method": "times", "value": 1.0},
    ],
)
def test_bad_changes_are_rejected(kw):
    with pytest.raises(ValidationError):
        PriceChange(**kw)


def test_fx_percent_may_be_fractional():
    assert PriceChange(field="fx", method="pct", value=2.5).value == 2.5


def test_percent_below_minus_100_gives_a_fee_the_price_checks_reject():
    cell = _one(ch("fee", "pct", -150), 2.0, 50)
    assert cell.fee_eur == -1.0
    assert "fee_eur" in {i.field for i in validate_prices([cell])}


# --- reading the old shape (overrides) ---


def test_old_overrides_are_read_as_changes_in_order():
    v = Variant.model_validate(
        {
            "name": "A",
            "share": 0.5,
            "overrides": [
                {"corridor_id": None, "fee_delta_eur": 0.5, "fx_delta_bps": 15},
                {"corridor_id": "UK-PL", "fee_eur": 1.29, "fx_margin_bps": 40},
                {"corridor_id": None, "fee_delta_pct": 10, "fx_delta_pct": 3},
            ],
        }
    )
    assert v.changes == [
        ch("fee", "add", 0.5),
        ch("fx", "add", 15),
        ch("fee", "set", 1.29, "UK-PL"),
        ch("fx", "set", 40, "UK-PL"),
        ch("fee", "pct", 10),
        ch("fx", "pct", 3),
    ]


def test_old_overrides_price_exactly_as_before():
    # The old normal form: the bulk delta first, then a corridor's absolute price (the old resolve_prices order).
    v = Variant.model_validate(
        {"name": "A", "share": 0.5, "overrides": [{"corridor_id": None, "fee_delta_eur": 0.5}, {"corridor_id": "UK-PL", "fee_eur": 1.29, "fx_margin_bps": 40}]}
    )
    out = {c.corridor_id: c for c in resolve_prices(v, BASE, {"UK-PL", "UK-RO"})}
    assert (out["UK-PL"].fee_eur, out["UK-PL"].fx_margin_bps) == (1.29, 40)
    assert out["UK-RO"].fee_eur == pytest.approx(1.49)


def test_old_and_new_keys_together_are_rejected():
    with pytest.raises(ValidationError):
        Variant.model_validate({"name": "A", "share": 0.5, "overrides": [{"fx_delta_bps": 5}], "changes": []})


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
    v = Variant(name="Cheap", share=0.5, changes=[ch("fee", "set", 0), ch("fx", "set", 5)])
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
    issues = validate_experiment(conn, spec(variants=[Variant(name="Same", share=0.5, changes=[])]))
    assert fields(issues) == set()
    assert any(i.severity == "warning" and "Same" in i.message for i in issues)


def warnings_for(conn, *changes: PriceChange) -> list:
    issues = validate_experiment(conn, spec(variants=[Variant(name="A", share=0.5, changes=list(changes))]))
    return [(i.field, i.message) for i in issues if i.severity == "warning" and ".changes." in i.field]


def test_a_change_on_untargeted_corridors_warns(conn):
    assert warnings_for(conn, ch("fee", "add", 0.5), ch("fee", "add", 0.5, "DE-PL")) == [
        ("variants.A.changes.1", "A: rule 2 changes nothing: no eligible customers send on its corridors."),
    ]


def test_a_change_replaced_by_a_later_new_price_warns(conn):
    assert warnings_for(conn, ch("fee", "add", 0.5, "UK-PL"), ch("fee", "set", 1.29, "UK-PL", "UK-RO")) == [
        ("variants.A.changes.0", "A: rule 1 changes nothing: rule 2 replaces it on UK→PL."),
    ]


def test_a_change_still_used_somewhere_does_not_warn(conn):
    # Rule 1 covers every UK corridor; rule 2 replaces it only on UK→PL.
    assert warnings_for(conn, ch("fee", "add", 0.5), ch("fee", "set", 1.29, "UK-PL")) == []


def test_a_zero_change_warns(conn):
    assert warnings_for(conn, ch("fx", "pct", 0), ch("fee", "add", 0.5)) == [
        ("variants.A.changes.0", "A: rule 1 changes nothing."),
    ]


def test_spec_model_limits():
    with pytest.raises(ValidationError):
        spec(variants=[])
    with pytest.raises(ValidationError):
        spec(segment_ids=[])
    with pytest.raises(ValidationError):
        spec(variants=[Variant(name="A", share=0.25, changes=[]), Variant(name="A", share=0.25, changes=[])])
    with pytest.raises(ValidationError):
        spec(variants=[Variant(name="control", share=0.5, changes=[])])
