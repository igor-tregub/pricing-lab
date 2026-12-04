import shutil

import pytest
from fastapi.testclient import TestClient

from app.db import connect
from app.main import create_app
from app.market.params import MarketParams
from app.seed.pipeline import seed_database


@pytest.fixture(scope="module")
def seeded(tmp_path_factory):
    path = str(tmp_path_factory.mktemp("mapi") / "mapi.duckdb")
    conn = connect(path)
    seed_database(conn, n_customers=400, seed=2)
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
        yield c


def defaults() -> dict:
    return MarketParams().model_dump(mode="json")


def test_get_returns_version_1_with_defaults(client):
    r = client.get("/api/market-params").json()
    assert r["version"] == 1 and r["params"] == defaults()
    assert [h["version"] for h in r["history"]] == [1]
    assert r["defaults"] == defaults()


def test_put_creates_a_new_version(client):
    r = client.put("/api/market-params", json={**defaults(), "churn_weight": 2.0})
    assert r.status_code == 200 and r.json()["version"] == 2
    got = client.get("/api/market-params").json()
    assert got["version"] == 2 and got["params"]["churn_weight"] == 2.0
    assert [h["version"] for h in got["history"]] == [2, 1]


@pytest.mark.parametrize(
    ("field", "value"),
    [("price_weight", -0.1), ("loss_aversion", 1.5), ("noise_sd", 1.2), ("baseline_churn_daily", 0.05), ("payday_factor", -1)],
)
def test_out_of_bounds_is_422(client, field, value):
    r = client.put("/api/market-params", json={**defaults(), field: value})
    assert r.status_code == 422
    assert client.get("/api/market-params").json()["version"] == 1


def _checksum(db_path) -> int:
    conn = connect(db_path)
    try:
        return conn.execute("select sum(hash(customer_id, full_name, corridor_id, age)) from customers").fetchone()[0]
    finally:
        conn.close()


def test_regenerate_keeps_segments_and_empties_experiments(client, db_path):  # Review Focus 5
    seg = client.post("/api/segments", json={"name": "UK", "rules": [{"attribute": "send_country", "op": "eq", "value": "UK"}]})
    assert seg.status_code == 201
    exp = client.post(
        "/api/experiments",
        json={"name": "Draft", "segment_ids": [1], "control_share": 0.5, "variants": [{"name": "A", "share": 0.5}], "duration_days": 28},
    )
    assert exp.status_code == 201
    client.put("/api/market-params", json={**defaults(), "churn_weight": 2.0})
    before = _checksum(db_path)

    r = client.post("/api/admin/regenerate", json={"seed": 77, "n_customers": 300})
    assert r.status_code == 200, r.text
    stats = r.json()
    assert stats["customers"] == 300 and stats["transfers"] > 0

    assert _checksum(db_path) != before
    assert [s["name"] for s in client.get("/api/segments").json()] == ["UK"]
    assert client.get("/api/experiments").json() == []
    params = client.get("/api/market-params").json()
    assert params["version"] == 1 and params["params"] == defaults()  # the history is built with the default model


def test_regenerate_bounds(client):
    assert client.post("/api/admin/regenerate", json={"seed": 1, "n_customers": 10}).status_code == 422
    assert client.post("/api/admin/regenerate", json={"seed": -1, "n_customers": 500}).status_code == 422
