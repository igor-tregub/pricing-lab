import shutil

import pytest
from fastapi.testclient import TestClient

from app.db import connect
from app.main import create_app
from app.seed.pipeline import seed_database


@pytest.fixture(scope="module")
def seeded(tmp_path_factory):
    path = str(tmp_path_factory.mktemp("capi") / "capi.duckdb")
    conn = connect(path)
    seed_database(conn, n_customers=1500, seed=4)
    conn.close()
    return path


@pytest.fixture
def client(seeded, tmp_path):
    path = tmp_path / "copy.duckdb"
    shutil.copy(seeded, path)
    with TestClient(create_app(db_path=str(path))) as c:
        yield c


def test_elbow(client):
    r = client.post("/api/clustering/elbow", json={"ks": [2, 3, 4]})
    assert r.status_code == 200
    assert [x["k"] for x in r.json()] == [2, 3, 4]
    assert all(x["cost"] > 0 for x in r.json())


def test_run_then_save_as_segment(client):
    run = client.post("/api/clustering/run", json={"k": 3})
    assert run.status_code == 200
    body = run.json()
    assert body["k"] == 3 and body["run_id"]
    assert len(body["profiles"]) == 3 and len(body["proposed"]) == 3 and body["projection"]
    proposal = next(p for p in body["proposed"] if p["cluster"] == 1)

    saved = client.post(f"/api/clustering/{body['run_id']}/save", json={"cluster": 1, "name": "Cluster 1"})
    assert saved.status_code == 201, saved.text
    seg = saved.json()
    assert seg["source"] == "cluster" and seg["rules"] == proposal["rules"]
    assert seg["source_meta"] == {
        "run_id": body["run_id"], "k": 3, "cluster": 1, "precision": proposal["precision"], "recall": proposal["recall"],
    }

    listed = client.get("/api/segments").json()
    mine = next(s for s in listed if s["name"] == "Cluster 1")
    assert mine["source"] == "cluster" and mine["rules"] == proposal["rules"]
    assert mine["member_count"] == proposal["member_count"]


def test_run_is_cached(client):
    a = client.post("/api/clustering/run", json={"k": 2, "seed": 5}).json()
    b = client.post("/api/clustering/run", json={"k": 2, "seed": 5}).json()
    assert a == b


def test_save_errors(client):
    run_id = client.post("/api/clustering/run", json={"k": 2}).json()["run_id"]
    assert client.post("/api/clustering/nope/save", json={"cluster": 0, "name": "X"}).status_code == 404
    assert client.post(f"/api/clustering/{run_id}/save", json={"cluster": 9, "name": "X"}).status_code == 404
    assert client.post(f"/api/clustering/{run_id}/save", json={"cluster": 0, "name": "Same"}).status_code == 201
    assert client.post(f"/api/clustering/{run_id}/save", json={"cluster": 1, "name": "Same"}).status_code == 409


def test_k_bounds(client):
    assert client.post("/api/clustering/run", json={"k": 1}).status_code == 422
    assert client.post("/api/clustering/run", json={"k": 9}).status_code == 422
