import json
import shutil

import pytest
from fastapi.testclient import TestClient

from app.db import connect
from app.main import create_app
from app.market.params import MarketParams, save_market_params
from app.seed.pipeline import seed_database


@pytest.fixture(scope="module")
def seeded(tmp_path_factory):
    path = str(tmp_path_factory.mktemp("xapi") / "xapi.duckdb")
    conn = connect(path)
    seed_database(conn, n_customers=1500, seed=9)
    conn.close()
    return path


@pytest.fixture
def db_path(seeded, tmp_path):
    path = tmp_path / "copy.duckdb"
    shutil.copy(seeded, path)
    return str(path)


@pytest.fixture
def client(db_path):
    with TestClient(create_app(db_path=db_path)) as c:
        c.post("/api/segments", json={"name": "UK", "rules": [{"attribute": "send_country", "op": "eq", "value": "UK"}]})
        yield c


def spec(**kw) -> dict:
    base = {
        "name": "UK fee +€0.50",
        "segment_ids": [1],
        "control_share": 0.5,
        "variants": [{"name": "A", "share": 0.5, "changes": [{"field": "fee", "method": "add", "value": 0.5}]}],
        "duration_days": 28,
        "seed": 4,
        "prereg": {
            "hypothesis": "A €0.50 higher UK fee raises GP per customer.",
            "guardrails": ["send_rate", "churn"],
            "decision_rule": {"mde_rel": 0.05},
        },
    }
    return {**base, **kw}


def test_create_run_readout_round_trip(client):
    r = client.post("/api/experiments", json=spec())
    assert r.status_code == 201
    e = r.json()
    eid = e["experiment_id"]
    assert e["status"] == "draft" and e["readout"] is None

    listed = client.get("/api/experiments").json()
    assert listed[0]["experiment_id"] == eid and listed[0]["segment_names"] == ["UK"]
    assert listed[0]["status"] == "draft" and listed[0]["verdicts"] is None
    assert listed[0]["variants"] == ["A"] and listed[0]["duration_days"] == 28

    run = client.post(f"/api/experiments/{eid}/run")
    assert run.status_code == 200, run.text
    readout = run.json()
    assert readout["variants"][0]["arm"] == "A" and readout["params_version"] == 1

    assert client.get(f"/api/experiments/{eid}/readout").json() == readout
    got = client.get(f"/api/experiments/{eid}").json()
    assert got["status"] == "completed" and got["market_params_version"] == 1 and got["run_at"]
    assert got["market_params"]["price_weight"] == 1.0
    listed = client.get("/api/experiments").json()
    assert listed[0]["verdicts"] == {"A": readout["variants"][0]["verdict"]}


def test_running_an_invalid_spec_is_422(client):
    eid = client.post("/api/experiments", json=spec(prereg={})).json()["experiment_id"]  # no hypothesis/MDE
    r = client.post(f"/api/experiments/{eid}/run")
    assert r.status_code == 422
    fields = {i["field"] for i in r.json()["detail"]["issues"]}
    assert "prereg.hypothesis" in fields
    assert client.get(f"/api/experiments/{eid}").json()["status"] == "draft"
    assert client.get(f"/api/experiments/{eid}/readout").status_code == 404


def test_completed_experiment_is_frozen(client):
    eid = client.post("/api/experiments", json=spec()).json()["experiment_id"]
    assert client.post(f"/api/experiments/{eid}/run").status_code == 200
    assert client.put(f"/api/experiments/{eid}", json=spec(name="Changed")).status_code == 409
    assert client.post(f"/api/experiments/{eid}/run").status_code == 409


def test_draft_put_and_delete(client):
    eid = client.post("/api/experiments", json=spec()).json()["experiment_id"]
    r = client.put(f"/api/experiments/{eid}", json=spec(name="Renamed"))
    assert r.status_code == 200 and r.json()["name"] == "Renamed"
    assert client.delete(f"/api/experiments/{eid}").status_code == 204
    assert client.get(f"/api/experiments/{eid}").status_code == 404
    assert client.put("/api/experiments/999", json=spec()).status_code == 404
    assert client.post("/api/experiments/999/run").status_code == 404


def test_readout_never_recomputed(client, db_path):  # Review Focus 5
    eid = client.post("/api/experiments", json=spec()).json()["experiment_id"]
    client.post(f"/api/experiments/{eid}/run")
    before = client.get(f"/api/experiments/{eid}/readout").content

    conn = connect(db_path)
    save_market_params(conn, MarketParams(price_weight=3))
    conn.close()

    after = client.get(f"/api/experiments/{eid}/readout")
    assert after.content == before
    assert after.json()["params_version"] == 1


def test_validate(client):
    issues = client.post("/api/experiments/validate", json=spec(prereg={})).json()["issues"]
    assert any(i["field"] == "prereg.hypothesis" and i["severity"] == "error" for i in issues)
    assert client.post("/api/experiments/validate", json=spec()).json()["issues"] == []


def test_power(client):
    body = {"segment_ids": [1], "eligible_share": 1.0, "control_share": 0.5, "variants_count": 1, "mde_rel": 0.3}
    r = client.post("/api/experiments/power", json=body)
    assert r.status_code == 200, r.text
    p = r.json()
    assert p["available_per_arm"] > 0 and "underpowered" in p
    half = client.post("/api/experiments/power", json={**body, "eligible_share": 0.5}).json()
    assert half["available_per_arm"] == pytest.approx(p["available_per_arm"] / 2, abs=1)
    assert client.post("/api/experiments/power", json={**body, "segment_ids": [99]}).status_code == 404


def test_duplicate_a_completed_experiment_as_an_editable_draft(client):
    eid = client.post("/api/experiments", json=spec()).json()["experiment_id"]
    assert client.post(f"/api/experiments/{eid}/run").status_code == 200
    r = client.post(f"/api/experiments/{eid}/duplicate")
    assert r.status_code == 201
    copy = r.json()
    assert copy["experiment_id"] != eid and copy["status"] == "draft" and copy["readout"] is None
    assert copy["name"] == "Copy of UK fee +€0.50"
    original = client.get(f"/api/experiments/{eid}").json()["spec"]
    assert copy["spec"] == {**original, "name": "Copy of UK fee +€0.50"}  # same setup and seed: same split
    # The copy can be changed and run; the original stays frozen
    changed = spec(name="UK fee +€0.30", variants=[{"name": "A", "share": 0.5, "changes": [{"field": "fee", "method": "add", "value": 0.3}]}])
    assert client.put(f"/api/experiments/{copy['experiment_id']}", json=changed).status_code == 200
    assert client.post(f"/api/experiments/{copy['experiment_id']}/run").status_code == 200
    assert client.get(f"/api/experiments/{eid}").json()["spec"] == original


def test_duplicate_keeps_the_name_within_80_characters(client):
    eid = client.post("/api/experiments", json=spec(name="x" * 80)).json()["experiment_id"]
    name = client.post(f"/api/experiments/{eid}/duplicate").json()["name"]
    assert name.startswith("Copy of ") and len(name) <= 80


def test_duplicate_unknown_experiment_404(client):
    assert client.post("/api/experiments/999/duplicate").status_code == 404


def test_changes_save_read_back_and_run(client):
    changes = [
        {"corridor_ids": [], "field": "fx", "method": "pct", "value": 3.0},
        {"corridor_ids": ["UK-PL", "UK-RO"], "field": "fee", "method": "set", "value": 1.29},
    ]
    r = client.post("/api/experiments", json=spec(variants=[{"name": "A", "share": 0.5, "changes": changes}]))
    assert r.status_code == 201, r.text
    eid = r.json()["experiment_id"]
    assert client.get(f"/api/experiments/{eid}").json()["spec"]["variants"][0]["changes"] == changes
    run = client.post(f"/api/experiments/{eid}/run")
    assert run.status_code == 200, run.text


def test_an_old_shape_experiment_reads_and_duplicates_as_changes(client, db_path):
    eid = client.post("/api/experiments", json=spec()).json()["experiment_id"]
    old = spec(variants=[{"name": "A", "share": 0.5, "overrides": [{"corridor_id": None, "fx_delta_bps": 15}]}])
    c = connect(db_path)
    c.execute("update experiments set spec = ? where experiment_id = ?", [json.dumps(old), eid])
    c.close()
    expected = [{"corridor_ids": [], "field": "fx", "method": "add", "value": 15.0}]
    assert client.get(f"/api/experiments/{eid}").json()["spec"]["variants"][0]["changes"] == expected
    assert client.get("/api/experiments").json()[0]["variants"] == ["A"]
    copy = client.post(f"/api/experiments/{eid}/duplicate").json()
    assert copy["spec"]["variants"][0]["changes"] == expected


def test_a_bad_change_is_422(client):
    changes = [{"corridor_ids": [], "field": "fx", "method": "add", "value": 2.5}]
    r = client.post("/api/experiments", json=spec(variants=[{"name": "A", "share": 0.5, "changes": changes}]))
    assert r.status_code == 422
