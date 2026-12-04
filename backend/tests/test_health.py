def test_health(client):  # client fixture in tests/conftest.py builds create_app(tmp db)
    r = client.get("/api/health")
    assert r.status_code == 200 and r.json() == {"status": "ok"}
