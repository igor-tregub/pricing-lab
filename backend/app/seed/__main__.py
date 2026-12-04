"""CLI: uv run python -m app.seed --customers 50000 --seed 42 --db data/pricing.duckdb"""

import argparse

from app.db import connect
from app.main import DEFAULT_DB_PATH
from app.seed.pipeline import seed_database


def main() -> None:
    parser = argparse.ArgumentParser(description="Rebuild the pricing database. Keeps segments, deletes experiments.")
    parser.add_argument("--customers", type=int, default=50_000)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--days", type=int, default=365, help="days of history ending today (2026-11-30)")
    parser.add_argument("--db", default=DEFAULT_DB_PATH)
    args = parser.parse_args()

    conn = connect(args.db)
    try:
        stats = seed_database(conn, n_customers=args.customers, seed=args.seed, history_days=args.days)
    finally:
        conn.close()
    print(f"Seeded {args.db}: {stats.customers:,} customers, {stats.transfers:,} transfers in {stats.seconds:.1f} s")


if __name__ == "__main__":
    main()
