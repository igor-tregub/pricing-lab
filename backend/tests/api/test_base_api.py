import pytest
from fastapi.testclient import TestClient

from app.db import connect
from app.main import create_app
from app.pricing.corridors import CORRIDORS
from app.seed.pipeline import seed_database


@pytest.fixture(scope="module")
def db_path(tmp_path_factory):
    path = str(tmp_path_factory.mktemp("api") / "api.duckdb")
    conn = connect(path)
    seed_database(conn, n_customers=300, seed=1)
    conn.close()
    return path


@pytest.fixture
def client(db_path):
    with TestClient(create_app(db_path=db_path)) as c:
        yield c


def sql(db_path, query, params=None):
    conn = connect(db_path)
    try:
        return conn.execute(query, params or []).fetchall()
    finally:
        conn.close()


DEFAULT_CELLS = [{"corridor_id": c.id, "fee_eur": c.fee_eur, "fx_margin_bps": c.fx_margin_bps} for c in CORRIDORS]


# --- customers ---


def test_customers_pagination(client):
    body = client.get("/api/customers", params={"page": 2, "page_size": 50}).json()
    assert body["total"] == 300 and len(body["items"]) == 50
    assert body["items"][0]["customer_id"] == 51  # default order: customer_id


def test_customers_page_size_capped(client):
    assert len(client.get("/api/customers", params={"page_size": 1000}).json()["items"]) == 200


def test_customers_row_has_features_and_email_but_no_latent_fields(client):
    row = client.get("/api/customers").json()["items"][0]
    assert {"email", "tenure_days", "freq_per_month", "is_active", "gp_90d_eur"} <= row.keys()
    assert not {"price_sensitivity", "base_daily_rate", "amount_mu", "amount_sigma"} & row.keys()


def test_customers_q_matches_name_or_email_case_insensitive(client, db_path):
    name, email = sql(db_path, "select full_name, email from customers where customer_id = 7")[0]
    last = name.split()[-1]
    by_name = client.get("/api/customers", params={"q": last.upper()}).json()
    assert by_name["total"] >= 1 and all(last.lower() in (r["full_name"] + r["email"]).lower() for r in by_name["items"])
    by_email = client.get("/api/customers", params={"q": email.upper()}).json()
    assert [r["customer_id"] for r in by_email["items"]] == [7]


def test_customers_q_is_bound_not_interpolated(client):
    r = client.get("/api/customers", params={"q": "' or 1=1 --"})
    assert r.status_code == 200 and r.json()["total"] == 0


def test_customers_filter_and_sort(client, db_path):
    body = client.get("/api/customers", params={"corridor_id": "UK-PL", "sort": "-gp_90d_eur", "page_size": 200}).json()
    expected = sql(db_path, "select count(*) from customers where corridor_id = 'UK-PL'")[0][0]
    assert body["total"] == expected and all(r["corridor_id"] == "UK-PL" for r in body["items"])
    gps = [r["gp_90d_eur"] for r in body["items"]]
    assert gps == sorted(gps, reverse=True)


def test_customers_unknown_sort_rejected(client):
    assert client.get("/api/customers", params={"sort": "price_sensitivity"}).status_code == 422


def test_customer_detail(client, db_path):
    body = client.get("/api/customers/7").json()
    assert body["customer"]["customer_id"] == 7 and "price_sensitivity" not in body["customer"]
    n = sql(db_path, "select count(*) from transfers where customer_id = 7")[0][0]
    assert len(body["transfers"]) == min(n, 200)
    dates = [t["date"] for t in body["transfers"]]
    assert dates == sorted(dates, reverse=True)


def test_unknown_customer_404(client):
    assert client.get("/api/customers/999999").status_code == 404


# --- transfers ---


def test_transfers_filters(client, db_path):
    params = {"corridor_id": "DE-PL", "date_from": "2026-06-01", "date_to": "2026-06-30", "page_size": 200}
    body = client.get("/api/transfers", params=params).json()
    expected = sql(
        db_path,
        "select count(*) from transfers where corridor_id = 'DE-PL' and date between '2026-06-01' and '2026-06-30'",
    )[0][0]
    assert body["total"] == expected
    assert all(r["corridor_id"] == "DE-PL" and "2026-06-01" <= r["date"] <= "2026-06-30" for r in body["items"])


def test_transfers_by_customer(client, db_path):
    body = client.get("/api/transfers", params={"customer_id": 7}).json()
    assert body["total"] == sql(db_path, "select count(*) from transfers where customer_id = 7")[0][0]


# --- prices ---


def test_get_prices(client):
    rows = client.get("/api/prices").json()
    assert [r["corridor_id"] for r in rows] == [c.id for c in CORRIDORS]
    uk_pl = rows[0]
    assert uk_pl["gp_at_reference"]["1000"] == pytest.approx(0.99 + 4.5 - 0.25 - 1.5)
    assert {"cost_fixed_eur", "cost_bps", "fee_eur", "fx_margin_bps"} <= uk_pl.keys()


def test_put_defaults_ok(client):
    r = client.put("/api/prices", json=DEFAULT_CELLS)
    assert r.status_code == 200 and len(r.json()) == len(CORRIDORS)


def test_put_updates_one_cell(client):
    r = client.put("/api/prices", json=[{"corridor_id": "UK-PL", "fee_eur": 1.49, "fx_margin_bps": 50}])
    assert r.status_code == 200
    row = next(x for x in client.get("/api/prices").json() if x["corridor_id"] == "UK-PL")
    assert (row["fee_eur"], row["fx_margin_bps"]) == (1.49, 50)
    client.put("/api/prices", json=DEFAULT_CELLS)  # restore for other tests


def test_put_negative_margin_422(client):  # Review Focus 4
    r = client.put("/api/prices", json=[{"corridor_id": "UK-NG", "fee_eur": 0, "fx_margin_bps": 10}])
    assert r.status_code == 422
    issues = r.json()["issues"]
    assert any(i["corridor_id"] == "UK-NG" and "€50" in i["message"] for i in issues)
    row = next(x for x in client.get("/api/prices").json() if x["corridor_id"] == "UK-NG")
    assert row["fee_eur"] == 2.99  # nothing saved


# --- summary ---


def test_summary_matches_sql(client, db_path):
    s = client.get("/api/summary").json()
    n, vol, gp = sql(
        db_path,
        "select count(*), sum(amount_eur), sum(gp_eur) from transfers "
        "where date > (select today from meta) - interval 365 day",
    )[0]
    assert s["customers"] == 300 and s["transfers_12m"] == n
    assert s["volume_12m_eur"] == pytest.approx(vol) and s["gp_12m_eur"] == pytest.approx(gp)
    assert sum(c["gp_12m_eur"] for c in s["by_corridor"]) == pytest.approx(gp)
    assert sum(c["customers"] for c in s["by_corridor"]) == 300
    active = sql(db_path, "select count(*) from customers c where exists (select 1 from transfers t where t.customer_id = c.customer_id and t.date > (select today from meta) - interval 61 day)")[0][0]
    assert s["active_customers"] == active
