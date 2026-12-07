import json
import shutil

import pytest
from fastapi.testclient import TestClient

from app.db import connect
from app.main import create_app
from app.segments.rules import Rule, count_members
from app.seed.pipeline import seed_database

UK = [{"attribute": "send_country", "op": "eq", "value": "UK"}]
UK_PL = [{"attribute": "corridor_id", "op": "eq", "value": "UK-PL"}]  # a subset of UK
DE = [{"attribute": "send_country", "op": "eq", "value": "DE"}]


@pytest.fixture(scope="module")
def seeded(tmp_path_factory):
    path = str(tmp_path_factory.mktemp("seg") / "seg.duckdb")
    conn = connect(path)
    seed_database(conn, n_customers=400, seed=3)
    conn.close()
    return path


@pytest.fixture
def db_path(seeded, tmp_path):
    """A fresh copy per test, so segments made in one test don't leak into another."""
    path = tmp_path / "copy.duckdb"
    shutil.copy(seeded, path)
    return str(path)


@pytest.fixture
def client(db_path):
    with TestClient(create_app(db_path=db_path)) as c:
        yield c


def count(db_path, rules):
    conn = connect(db_path)
    try:
        return count_members(conn, [Rule(**r) for r in rules])
    finally:
        conn.close()


def create(client, name, rules, **extra):
    r = client.post("/api/segments", json={"name": name, "rules": rules, **extra})
    assert r.status_code == 201, r.text
    return r.json()


def test_crud_round_trip(client, db_path):
    seg = create(client, "UK senders", UK)
    assert seg["source"] == "rules" and seg["member_count"] == count(db_path, UK)
    sid = seg["segment_id"]

    assert client.get(f"/api/segments/{sid}").json()["name"] == "UK senders"
    assert [s["segment_id"] for s in client.get("/api/segments").json()] == [sid]

    r = client.put(f"/api/segments/{sid}", json={"name": "UK to PL", "rules": UK_PL})
    assert r.status_code == 200 and r.json()["rules"] == UK_PL
    assert r.json()["member_count"] == count(db_path, UK_PL)

    assert client.delete(f"/api/segments/{sid}").status_code == 204
    assert client.get(f"/api/segments/{sid}").status_code == 404
    assert client.get("/api/segments").json() == []


def test_cluster_source_is_kept(client):
    seg = create(client, "Cluster 2", UK, source="cluster", source_meta={"k": 4, "cluster": 2})
    assert seg["source"] == "cluster" and seg["source_meta"] == {"k": 4, "cluster": 2}


def test_preview_equals_count_members(client, db_path):
    rules = UK + [{"attribute": "age", "op": "between", "value": [25, 40]}]
    assert client.post("/api/segments/preview", json={"rules": rules}).json() == {"member_count": count(db_path, rules)}


def test_overlap_of_nested_segments_is_exclusive(client, db_path):
    a = create(client, "UK-PL", UK_PL)["segment_id"]
    b = create(client, "UK", UK)["segment_id"]
    body = client.post("/api/segments/overlap", json={"segment_ids": [a, b]}).json()
    size_a, size_b = count(db_path, UK_PL), count(db_path, UK)
    assert {s["segment_id"]: s["size"] for s in body["sets"]} == {a: size_a, b: size_b}
    inter = {tuple(sorted(i["segment_ids"])): i["size"] for i in body["intersections"]}
    assert inter == {tuple(sorted([a, b])): size_a, (b,): size_b - size_a}  # no {A} alone: A ⊂ B
    assert body["customers"] == 400


def test_overlap_of_disjoint_segments(client, db_path):
    a = create(client, "UK", UK)["segment_id"]
    b = create(client, "DE", DE)["segment_id"]
    inter = {tuple(i["segment_ids"]): i["size"] for i in client.post("/api/segments/overlap", json={"segment_ids": [a, b]}).json()["intersections"]}
    assert inter == {(a,): count(db_path, UK), (b,): count(db_path, DE)}


@pytest.mark.parametrize("ids", [[1], list(range(1, 10)), [1, 1]])
def test_overlap_needs_2_to_8_distinct_segments(client, ids):
    assert client.post("/api/segments/overlap", json={"segment_ids": ids}).status_code == 422


def test_overlap_unknown_segment_404(client):
    a = create(client, "UK", UK)["segment_id"]
    assert client.post("/api/segments/overlap", json={"segment_ids": [a, 999]}).status_code == 404


def test_delete_used_by_completed_experiment_409(client, db_path):
    sid = create(client, "UK", UK)["segment_id"]
    draft = create(client, "DE", DE)["segment_id"]
    conn = connect(db_path)
    conn.execute(
        "insert into experiments (experiment_id, name, status, spec) values (1, 'E1', 'completed', ?), (2, 'E2', 'draft', ?)",
        [json.dumps({"segment_ids": [sid]}), json.dumps({"segment_ids": [draft]})],
    )
    conn.close()
    r = client.delete(f"/api/segments/{sid}")
    assert r.status_code == 409 and "E1" in r.json()["detail"]
    assert client.delete(f"/api/segments/{draft}").status_code == 204  # only drafts use it


def test_invalid_rule_422_with_detail(client):
    r = client.post("/api/segments", json={"name": "Bad", "rules": [{"attribute": "gender", "op": "lt", "value": "M"}]})
    assert r.status_code == 422 and "Gender" in r.json()["detail"]
    r = client.post("/api/segments/preview", json={"rules": [{"attribute": "nope", "op": "eq", "value": 1}]})
    assert r.status_code == 422 and "nope" in r.json()["detail"]


def test_duplicate_name_409(client):
    create(client, "UK", UK)
    assert client.post("/api/segments", json={"name": "UK", "rules": DE}).status_code == 409
    other = create(client, "DE", DE)["segment_id"]
    assert client.put(f"/api/segments/{other}", json={"name": "UK", "rules": DE}).status_code == 409


def test_unknown_segment_404(client):
    assert client.get("/api/segments/999").status_code == 404
    assert client.put("/api/segments/999", json={"name": "X", "rules": UK}).status_code == 404
    assert client.delete("/api/segments/999").status_code == 404


def test_attributes_endpoint(client):
    attrs = client.get("/api/segments/attributes").json()
    assert attrs["age"] == {"type": "number", "label": "Age", "options": None}
    assert attrs["is_active"]["type"] == "boolean"
    assert "UK-PL" in attrs["corridor_id"]["options"] and attrs["gender"]["options"] == ["F", "M", "X"]
    assert "price_sensitivity" not in attrs and "customer_id" not in attrs


def test_corridors_of_the_union_of_segments(client, db_path):
    """Members per corridor across the chosen segments, each customer once: the experiment form shows only these."""
    a = create(client, "UK-PL", UK_PL)["segment_id"]
    b = create(client, "DE", DE)["segment_id"]
    body = client.post("/api/segments/corridors", json={"segment_ids": [a, b]}).json()
    assert set(body) == {"UK-PL", "DE-PL", "DE-RO", "DE-TR", "DE-UA"} - {c for c in body if body[c] == 0}
    assert all(n > 0 for n in body.values())
    assert body["UK-PL"] == count(db_path, UK_PL)
    assert sum(n for c, n in body.items() if c.startswith("DE")) == count(db_path, DE)
    # Overlapping segments count each customer once
    c = create(client, "UK", UK)["segment_id"]
    union = client.post("/api/segments/corridors", json={"segment_ids": [a, c]}).json()
    assert sum(union.values()) == count(db_path, UK)


@pytest.mark.parametrize("ids", [[], list(range(1, 10)), [1, 1]])
def test_corridors_needs_1_to_8_distinct_segments(client, ids):
    assert client.post("/api/segments/corridors", json={"segment_ids": ids}).status_code == 422


def test_corridors_unknown_segment_404(client):
    assert client.post("/api/segments/corridors", json={"segment_ids": [999]}).status_code == 404
