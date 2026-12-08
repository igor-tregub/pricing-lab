import json

import pytest

from app.db import connect
from app.experiments import store
from app.experiments.models import ExperimentSpec, PreRegistration, Variant


@pytest.fixture
def conn(tmp_path):
    c = connect(str(tmp_path / "s.duckdb"))
    yield c
    c.close()


def draft_spec(name="Draft") -> ExperimentSpec:
    return ExperimentSpec(
        name=name,
        segment_ids=[1],
        control_share=0.5,
        variants=[Variant(name="A", share=0.5, changes=[])],
        duration_days=28,
        prereg=PreRegistration(),  # incomplete pre-registration is fine for a draft
    )


def test_create_get_list_update_delete(conn):
    e = store.create_experiment(conn, draft_spec())
    assert e["status"] == "draft" and e["spec"]["name"] == "Draft" and e["name"] == "Draft"
    eid = e["experiment_id"]
    assert [x["experiment_id"] for x in store.list_experiments(conn)] == [eid]
    updated = store.update_experiment(conn, eid, draft_spec("Renamed"))
    assert updated["name"] == "Renamed" and updated["spec"]["name"] == "Renamed"
    store.delete_experiment(conn, eid)
    with pytest.raises(store.ExperimentNotFound):
        store.get_experiment(conn, eid)


def test_completed_experiment_is_frozen(conn):
    eid = store.create_experiment(conn, draft_spec())["experiment_id"]
    store.complete_experiment(conn, eid, readout={"verdict": "scale"}, params_version=3, params={"price_weight": 1.0})
    e = store.get_experiment(conn, eid)
    assert e["status"] == "completed" and e["readout"] == {"verdict": "scale"}
    assert e["market_params_version"] == 3 and e["run_at"] is not None
    with pytest.raises(store.ExperimentConflict):
        store.update_experiment(conn, eid, draft_spec("Changed"))
    with pytest.raises(store.ExperimentConflict):
        store.complete_experiment(conn, eid, readout={}, params_version=3, params={})


def test_an_old_shape_spec_leaves_the_store_as_changes(conn):
    eid = store.create_experiment(conn, draft_spec())["experiment_id"]
    old = draft_spec().model_dump(mode="json")
    old["variants"][0] = {
        "name": "A",
        "share": 0.5,
        "overrides": [{"corridor_id": None, "fx_delta_bps": 15}, {"corridor_id": "UK-PL", "fee_eur": 1.29, "fx_margin_bps": 40}],
    }
    conn.execute("update experiments set spec = ? where experiment_id = ?", [json.dumps(old), eid])
    variant = store.get_experiment(conn, eid)["spec"]["variants"][0]
    assert "overrides" not in variant
    assert variant["changes"] == [
        {"corridor_ids": [], "field": "fx", "method": "add", "value": 15.0},
        {"corridor_ids": ["UK-PL"], "field": "fee", "method": "set", "value": 1.29},
        {"corridor_ids": ["UK-PL"], "field": "fx", "method": "set", "value": 40.0},
    ]
