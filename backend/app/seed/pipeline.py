"""Build the database: customers, 12 months of transfers from the behaviour engine, prices and params."""

import time
from dataclasses import dataclass
from datetime import date, timedelta

import duckdb
import numpy as np
import pandas as pd
from faker import Faker

from app.db import SEED_TABLES, create_schema
from app.market.engine import Population, simulate_days
from app.market.params import MarketParams, save_market_params
from app.pricing.corridors import CORRIDORS, CORRIDORS_BY_ID
from app.pricing.economics import BPS
from app.seed.customers import generate_customers

DEFAULT_TODAY = date(2026, 11, 30)

# Recipient addresses use a locale of the receive country (en_US stands in for Nigeria).
RECIPIENT_LOCALE = {"PL": "pl_PL", "RO": "ro_RO", "UA": "uk_UA", "IN": "en_IN", "NG": "en_US", "TR": "tr_TR"}


@dataclass
class SeedStats:
    customers: int
    transfers: int
    seconds: float


def _recipient_addresses(receive_country: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    """One address per customer, in their receive country's locale; reused for all their transfers."""
    fakers = {}
    for country, locale in RECIPIENT_LOCALE.items():
        f = Faker(locale)
        f.seed_instance(int(rng.integers(2**31)))
        fakers[country] = f
    return np.array([fakers[c].address().replace("\n", ", ") for c in receive_country], dtype=object)


def _population(customers: pd.DataFrame) -> Population:
    corridor_rate = customers.groupby("corridor_id")["base_daily_rate"].transform("mean").to_numpy()
    return Population(
        customer_id=customers["customer_id"].to_numpy(),
        base_daily_rate=customers["base_daily_rate"].to_numpy(),
        corridor_rate=corridor_rate,
        amount_mu=customers["amount_mu"].to_numpy(),
        amount_sigma=customers["amount_sigma"].to_numpy(),
        sensitivity=customers["price_sensitivity"].to_numpy(),
        active_from=pd.to_datetime(customers["signup_date"]).to_numpy().astype("datetime64[D]"),
        churned=np.zeros(len(customers), dtype=bool),
    )


def seed_database(
    conn: duckdb.DuckDBPyConnection,
    n_customers: int = 50_000,
    seed: int = 42,
    today: date = DEFAULT_TODAY,
    history_days: int = 365,
) -> SeedStats:
    """Rebuild every seed table from `seed`. Segment definitions are kept; experiments are deleted."""
    started = time.perf_counter()
    rng = np.random.default_rng(seed)
    params = MarketParams()

    # --- Generate (pure, before touching the database). ---
    customers = generate_customers(n_customers, today, rng)
    receive_country = customers["corridor_id"].map(lambda cid: CORRIDORS_BY_ID[cid].receive_country).to_numpy()
    recipient = _recipient_addresses(receive_country, rng)

    pop = _population(customers)
    start = today - timedelta(days=history_days - 1)
    sim = simulate_days(pop, start, history_days, np.zeros(n_customers), params, rng)
    customers["churned_on"] = pd.Series(sim.churn_date).dt.date.astype(object).where(~np.isnat(sim.churn_date), None)

    t = sim.transfers
    row = t["customer_id"].to_numpy() - 1  # customer_id is 1..n, aligned with the frame's rows
    corridor = customers["corridor_id"].to_numpy()[row]
    prices = pd.DataFrame(
        {
            "corridor_id": [c.id for c in CORRIDORS],
            "fee_eur": [c.fee_eur for c in CORRIDORS],
            "fx_margin_bps": [c.fx_margin_bps for c in CORRIDORS],
            "cost_fixed_eur": [c.cost_fixed_eur for c in CORRIDORS],
            "cost_bps": [c.cost_bps for c in CORRIDORS],
        }
    )
    p = prices.set_index("corridor_id").loc[corridor]
    amount = t["amount"].to_numpy()
    revenue = p["fee_eur"].to_numpy() + amount * p["fx_margin_bps"].to_numpy() / BPS
    cost = p["cost_fixed_eur"].to_numpy() + amount * p["cost_bps"].to_numpy() / BPS
    transfers = pd.DataFrame(
        {
            "transfer_id": np.arange(1, len(t) + 1),
            "customer_id": t["customer_id"].to_numpy(),
            "corridor_id": corridor,
            "date": t["date"].to_numpy().astype("datetime64[D]"),
            "amount_eur": amount,
            "recipient_address": recipient[row],
            "fee_eur": p["fee_eur"].to_numpy(),
            "fx_margin_bps": p["fx_margin_bps"].to_numpy(),
            "revenue_eur": revenue,
            "cost_eur": cost,
            "gp_eur": revenue - cost,
        }
    )
    meta = pd.DataFrame([{"seed": seed, "today": today, "history_days": history_days, "n_customers": n_customers}])

    # --- Write, all or nothing. ---
    conn.execute("begin transaction")
    try:
        for table in SEED_TABLES:
            conn.execute(f"drop table if exists {table}")
        conn.execute("delete from experiments")  # their readouts describe data that no longer exists
        create_schema(conn)
        for table, frame in (("customers", customers), ("transfers", transfers), ("prices", prices), ("meta", meta)):
            conn.register("_frame", frame)
            cols = ", ".join(frame.columns)
            conn.execute(f"insert into {table} ({cols}) select {cols} from _frame")
            conn.unregister("_frame")
        save_market_params(conn, params)
        conn.execute("commit")
    except Exception:
        conn.execute("rollback")
        raise

    return SeedStats(customers=n_customers, transfers=len(transfers), seconds=round(time.perf_counter() - started, 2))
