from datetime import date

import pytest

from app.db import connect
from app.market.params import MarketParams, get_market_params, save_market_params
from app.pricing.corridors import CORRIDORS
from app.pricing.economics import gross_profit
from app.seed.pipeline import seed_database


@pytest.fixture
def conn(tmp_path):
    c = connect(str(tmp_path / "t.duckdb"))
    yield c
    c.close()


def count(conn, table: str) -> int:
    return conn.execute(f"select count(*) from {table}").fetchone()[0]


def test_counts_and_integrity(conn):
    s = seed_database(conn, n_customers=800, seed=1)
    assert s.customers == 800 and s.transfers > 800 * 0.5 * 12 * 0.5
    assert count(conn, "customers") == 800 and count(conn, "transfers") == s.transfers
    assert conn.execute("select count(*) from transfers t join customers c using(customer_id) where t.date < c.signup_date").fetchone()[0] == 0
    assert conn.execute("select count(*) from transfers t join customers c using(customer_id) where t.corridor_id <> c.corridor_id").fetchone()[0] == 0


def test_history_window_and_churn(conn):
    seed_database(conn, n_customers=800, seed=1, today=date(2026, 11, 30), history_days=365)
    lo, hi = conn.execute("select min(date), max(date) from transfers").fetchone()
    assert lo >= date(2025, 12, 1) and hi <= date(2026, 11, 30)
    churned = conn.execute("select count(*) from customers where churned_on is not null").fetchone()[0]
    assert churned > 0
    assert conn.execute(
        "select count(*) from transfers t join customers c using(customer_id) where t.date >= c.churned_on"
    ).fetchone()[0] == 0


def test_fees_match_prices_and_gp_formula(conn):
    seed_database(conn, n_customers=300, seed=1)
    rows = conn.execute(
        "select t.amount_eur, t.fee_eur, t.fx_margin_bps, p.cost_fixed_eur, p.cost_bps, t.gp_eur, "
        "t.revenue_eur, t.cost_eur, p.fee_eur, p.fx_margin_bps "
        "from transfers t join prices p using(corridor_id) limit 50"
    ).fetchall()
    for r in rows:
        assert r[5] == pytest.approx(gross_profit(*r[:5]), abs=0.01)
        assert r[6] - r[7] == pytest.approx(r[5], abs=0.01)
        assert (r[1], r[2]) == (r[8], r[9])


def test_prices_meta_and_params(conn):
    seed_database(conn, n_customers=300, seed=7)
    assert count(conn, "prices") == len(CORRIDORS)
    assert conn.execute("select seed, today, history_days, n_customers from meta").fetchall() == [(7, date(2026, 11, 30), 365, 300)]
    assert get_market_params(conn) == (1, MarketParams())
    v = save_market_params(conn, MarketParams(price_weight=3))
    assert v == 2 and get_market_params(conn) == (2, MarketParams(price_weight=3))


def test_recipient_address_is_per_customer(conn):
    seed_database(conn, n_customers=300, seed=1)
    assert conn.execute(
        "select count(*) from (select customer_id from transfers group by customer_id having count(distinct recipient_address) > 1)"
    ).fetchone()[0] == 0
    assert conn.execute("select count(*) from transfers where recipient_address is null or recipient_address = ''").fetchone()[0] == 0


def test_same_seed_same_data(tmp_path):
    a, b = connect(str(tmp_path / "a.duckdb")), connect(str(tmp_path / "b.duckdb"))
    seed_database(a, n_customers=300, seed=3)
    seed_database(b, n_customers=300, seed=3)
    q = "select * from transfers order by transfer_id"
    assert a.execute(q).fetchall() == b.execute(q).fetchall()
    q = "select * from customers order by customer_id"
    assert a.execute(q).fetchall() == b.execute(q).fetchall()


def test_reseed_keeps_segments_drops_experiments(conn):  # Review Focus 5
    seed_database(conn, 300, seed=1)
    conn.execute("insert into segments (segment_id, name, rules, source) values (1, 'All UK', '[]', 'rules')")
    conn.execute("insert into experiments (experiment_id, name, status, spec) values (1, 'Exp', 'draft', '{}')")
    seed_database(conn, 300, seed=2)
    assert count(conn, "segments") == 1 and count(conn, "experiments") == 0
    assert conn.execute("select seed from meta").fetchone()[0] == 2
