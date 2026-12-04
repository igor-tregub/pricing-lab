from fastapi.testclient import TestClient

from app.db import connect
from app.main import create_app


def _dist(tmp_path):
    d = tmp_path / "dist"
    (d / "assets").mkdir(parents=True)
    (d / "index.html").write_text("<!doctype html><title>Pricing Lab</title>")
    (d / "assets" / "app.js").write_text("console.log('hi')")
    return d


def test_serves_the_spa_for_non_api_paths(tmp_path):
    app = create_app(db_path=str(tmp_path / "x.duckdb"), static_dir=str(_dist(tmp_path)))
    with TestClient(app) as c:
        assert "Pricing Lab" in c.get("/").text
        assert "Pricing Lab" in c.get("/experiments/3/edit").text  # client-side route
        assert c.get("/assets/app.js").text == "console.log('hi')"
        assert c.get("/api/health").json() == {"status": "ok"}
        r = c.get("/api/nope")
        assert r.status_code == 404 and r.headers["content-type"].startswith("application/json")


def test_without_a_build_only_the_api_is_served(tmp_path):
    with TestClient(create_app(db_path=str(tmp_path / "x.duckdb"), static_dir=str(tmp_path / "missing"))) as c:
        assert c.get("/").status_code == 404
        assert c.get("/api/health").status_code == 200


def test_seeds_on_startup_when_the_database_is_missing(tmp_path):
    db = tmp_path / "new.duckdb"
    app = create_app(db_path=str(db), seed_if_missing=True, seed_customers=300, seed=7)
    with TestClient(app) as c:
        assert c.get("/api/summary").json()["customers"] == 300
    conn = connect(str(db))
    assert conn.execute("select seed, n_customers from meta").fetchone() == (7, 300)
    conn.close()


def test_does_not_reseed_an_existing_database(tmp_path):
    db = str(tmp_path / "keep.duckdb")
    with TestClient(create_app(db_path=db, seed_if_missing=True, seed_customers=300, seed=7)) as c:
        c.post("/api/segments", json={"name": "UK", "rules": [{"attribute": "send_country", "op": "eq", "value": "UK"}]})
    with TestClient(create_app(db_path=db, seed_if_missing=True, seed_customers=500, seed=8)) as c:
        assert c.get("/api/summary").json()["customers"] == 300
        assert [s["name"] for s in c.get("/api/segments").json()] == ["UK"]
