"""DuckDB connection and schema DDL."""

from pathlib import Path

import duckdb

# Rebuilt by every seed run (app.seed.pipeline). `segments` survive a reseed; `experiments` are emptied.
SEED_TABLES = ("transfers", "customers", "prices", "market_params", "meta")

SCHEMA_DDL: list[str] = [
    """
    create table if not exists customers (
        customer_id integer primary key,
        full_name varchar not null,
        email varchar not null,
        address varchar not null,
        gender varchar not null,            -- M | F | X
        age integer not null,
        nationality varchar not null,       -- ISO 3166 alpha-2
        monthly_income_eur double not null,
        send_country varchar not null,      -- UK | DE | PL
        corridor_id varchar not null,
        signup_date date not null,
        base_daily_rate double not null,
        amount_mu double not null,
        amount_sigma double not null,
        price_sensitivity double not null,  -- latent: never exposed by list/feature/segment/clustering APIs
        churned_on date                     -- null while active
    )
    """,
    """
    create table if not exists transfers (
        transfer_id bigint primary key,
        customer_id integer not null,
        corridor_id varchar not null,
        date date not null,
        amount_eur double not null,
        recipient_address varchar not null,
        fee_eur double not null,
        fx_margin_bps integer not null,
        revenue_eur double not null,
        cost_eur double not null,
        gp_eur double not null
    )
    """,
    """
    create table if not exists prices (
        corridor_id varchar primary key,
        fee_eur double not null,
        fx_margin_bps integer not null,
        cost_fixed_eur double not null,
        cost_bps integer not null
    )
    """,
    """
    create table if not exists market_params (
        version integer primary key,
        params json not null,
        created_at timestamp not null default current_timestamp
    )
    """,
    """
    create table if not exists meta (
        seed integer not null,
        today date not null,
        history_days integer not null,
        n_customers integer not null
    )
    """,
    # Columns as specified by Task 10 (segments) and Task 12 (experiments).
    """
    create table if not exists segments (
        segment_id integer primary key,
        name varchar not null unique,
        rules json not null,
        source varchar not null default 'rules',  -- rules | cluster
        source_meta json,
        created_at timestamp not null default current_timestamp,
        updated_at timestamp not null default current_timestamp
    )
    """,
    """
    create table if not exists experiments (
        experiment_id integer primary key,
        name varchar not null,
        status varchar not null,  -- draft | completed
        spec json not null,
        market_params_version integer,
        market_params json,
        readout json,
        created_at timestamp not null default current_timestamp,
        run_at timestamp
    )
    """,
]


def create_schema(conn: duckdb.DuckDBPyConnection) -> None:
    for ddl in SCHEMA_DDL:
        conn.execute(ddl)


def connect(path: str) -> duckdb.DuckDBPyConnection:
    """Open the DuckDB file at `path`, creating its folder and the schema if needed."""
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    conn = duckdb.connect(path)
    create_schema(conn)
    return conn
