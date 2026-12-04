from datetime import date

import pytest

from app.customers.features import FEATURE_SQL, customer_features
from app.db import connect

TODAY = date(2026, 11, 30)
MONTH = 365 / 12


def add_customer(conn, cid: int, signup: date) -> None:
    conn.execute(
        "insert into customers values (?, 'Test Person', ?, 'Somewhere 1', 'F', 30, 'PL', 2000, 'UK', 'UK-PL', ?, "
        "0.05, 5.5, 0.4, 1.3, null)",
        [cid, f"t{cid}@example.com", signup],
    )


def add_transfer(conn, tid: int, cid: int, day: date, amount: float, gp: float) -> None:
    conn.execute(
        "insert into transfers values (?, ?, 'UK-PL', ?, ?, 'Addr', 0.99, 45, ?, 0, ?)",
        [tid, cid, day, amount, gp, gp],
    )


@pytest.fixture
def conn(tmp_path):
    c = connect(str(tmp_path / "f.duckdb"))
    c.execute("insert into meta values (42, ?, 365, 3)", [TODAY])
    # 1: three transfers inside the year, two inside the last 90 days.
    add_customer(c, 1, date(2026, 1, 1))
    add_transfer(c, 1, 1, date(2026, 6, 1), 100.0, 1.0)
    add_transfer(c, 2, 1, date(2026, 10, 15), 200.0, 2.0)
    add_transfer(c, 3, 1, date(2026, 11, 20), 300.0, 3.0)
    # 2: long tenure; one transfer before the 12-month window, one exactly 90 days ago.
    add_customer(c, 2, date(2024, 1, 1))
    add_transfer(c, 4, 2, date(2025, 6, 1), 999.0, 9.0)
    add_transfer(c, 5, 2, date(2026, 9, 1), 500.0, 5.0)
    # 3: new, never sent.
    add_customer(c, 3, date(2026, 11, 1))
    yield c
    c.close()


def row(df, cid: int):
    return df.set_index("customer_id").loc[cid]


def test_hand_computed_features(conn):
    r = row(customer_features(conn), 1)
    assert r.tenure_days == 333 and r.transfers_12m == 3
    assert r.avg_amount_eur == pytest.approx(200.0)
    assert r.days_since_last == 10
    assert r.freq_per_month == pytest.approx(3 / (333 / MONTH))
    assert r.gp_90d_eur == pytest.approx(5.0)
    assert not r.is_new and r.is_active


def test_windows_exclude_their_start_day(conn):
    r = row(customer_features(conn), 2)
    assert r.transfers_12m == 1 and r.avg_amount_eur == pytest.approx(500.0)  # 2025-06-01 is outside the year
    assert r.freq_per_month == pytest.approx(1 / 12)  # tenure capped at 12 months
    assert r.days_since_last == 90 and r.gp_90d_eur == 0  # 2026-09-01 is exactly 90 days ago: outside
    assert not r.is_active  # 90 > 60


def test_customer_without_transfers(conn):
    r = row(customer_features(conn), 3)
    assert r.days_since_last == 9999 and r.avg_amount_eur == 0
    assert r.transfers_12m == 0 and r.freq_per_month == 0 and r.gp_90d_eur == 0
    assert r.is_new and not r.is_active


def test_as_of_moves_the_clock(conn):
    df = customer_features(conn, as_of=date(2026, 10, 31))
    assert 3 not in set(df.customer_id)  # signed up after as_of
    r = row(df, 1)
    assert r.days_since_last == 16 and r.transfers_12m == 2  # the 2026-11-20 transfer is in the future


def test_columns_and_no_latent_fields(conn):
    df = customer_features(conn)
    assert list(df.columns) == [
        "customer_id", "full_name", "gender", "age", "nationality", "monthly_income_eur", "send_country",
        "corridor_id", "tenure_days", "transfers_12m", "avg_amount_eur", "freq_per_month", "days_since_last",
        "gp_90d_eur", "is_new", "is_active",
    ]
    for hidden in ("price_sensitivity", "base_daily_rate", "amount_mu", "amount_sigma"):
        assert hidden not in df.columns


def test_feature_sql_is_reusable(conn):
    n = conn.execute(f"select count(*) from ({FEATURE_SQL}) where is_active", {"as_of": TODAY}).fetchone()[0]
    assert n == 1
