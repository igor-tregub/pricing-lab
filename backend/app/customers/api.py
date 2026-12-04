"""/api/customers, /api/transfers and /api/summary."""

from datetime import date
from typing import Annotated, Any

import duckdb
from fastapi import APIRouter, Depends, HTTPException, Query

from app.customers.features import FEATURE_SQL
from app.deps import get_conn, page_bounds, rows

router = APIRouter()
Conn = Annotated[duckdb.DuckDBPyConnection, Depends(get_conn)]

# Columns a customer list can be sorted by ("-col" for descending). Never latent fields.
SORTABLE = {
    "customer_id", "full_name", "email", "gender", "age", "nationality", "monthly_income_eur", "send_country",
    "corridor_id", "tenure_days", "transfers_12m", "avg_amount_eur", "freq_per_month", "days_since_last",
    "gp_90d_eur",
}

CUSTOMER_SQL = f"""
select f.*, c.email
from ({FEATURE_SQL}) f
join customers c using (customer_id)
"""


def _today(conn: duckdb.DuckDBPyConnection) -> date:
    return conn.execute("select today from meta").fetchone()[0]


def _order_by(sort: str | None) -> str:
    if not sort:
        return "customer_id"
    col = sort.lstrip("-")
    if col not in SORTABLE:
        raise HTTPException(422, f"cannot sort by {col!r}")
    # col is from the whitelist above, so it is safe to place in SQL.
    return f"{col} {'desc' if sort.startswith('-') else 'asc'}, customer_id"


@router.get("/customers")
def list_customers(
    conn: Conn,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1)] = 50,
    q: str | None = None,
    corridor_id: str | None = None,
    sort: str | None = None,
) -> dict[str, Any]:
    limit, offset = page_bounds(page, page_size)
    where, params = ["true"], {"as_of": _today(conn)}
    if q:
        where.append("(full_name ilike $q or email ilike $q)")
        params["q"] = f"%{q}%"
    if corridor_id:
        where.append("corridor_id = $corridor_id")
        params["corridor_id"] = corridor_id
    base = f"select * from ({CUSTOMER_SQL}) where {' and '.join(where)}"
    total = _count(conn, f"select count(*) from ({base})", params)
    items = rows(conn.execute(f"{base} order by {_order_by(sort)} limit {limit} offset {offset}", params))
    return {"items": items, "total": total}


def _count(conn: duckdb.DuckDBPyConnection, sql: str, params: dict) -> int:
    return conn.execute(sql, params).fetchone()[0]


@router.get("/customers/{customer_id}")
def get_customer(customer_id: int, conn: Conn) -> dict[str, Any]:
    found = rows(
        conn.execute(
            f"""select f.*, c.email, c.address, c.signup_date, c.churned_on
                from ({FEATURE_SQL}) f join customers c using (customer_id)
                where customer_id = $id""",
            {"as_of": _today(conn), "id": customer_id},
        )
    )
    if not found:
        raise HTTPException(404, f"customer {customer_id} not found")
    transfers = rows(
        conn.execute(
            "select * from transfers where customer_id = ? order by date desc, transfer_id desc limit 200",
            [customer_id],
        )
    )
    return {"customer": found[0], "transfers": transfers}


@router.get("/transfers")
def list_transfers(
    conn: Conn,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1)] = 50,
    corridor_id: str | None = None,
    customer_id: int | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> dict[str, Any]:
    limit, offset = page_bounds(page, page_size)
    where, params = ["true"], {}
    for col, value, op in (
        ("corridor_id", corridor_id, "="),
        ("customer_id", customer_id, "="),
        ("date", date_from, ">="),
        ("date", date_to, "<="),
    ):
        if value is not None:
            name = f"p{len(params)}"
            where.append(f"{col} {op} ${name}")
            params[name] = value
    cond = " and ".join(where)
    total = _count(conn, f"select count(*) from transfers where {cond}", params)
    items = rows(
        conn.execute(
            f"select * from transfers where {cond} order by date desc, transfer_id desc limit {limit} offset {offset}",
            params,
        )
    )
    return {"items": items, "total": total}


@router.get("/summary")
def summary(conn: Conn) -> dict[str, Any]:
    params = {"as_of": _today(conn)}
    head = rows(
        conn.execute(
            f"""
            select
                (select count(*) from customers) as customers,
                (select count(*) from ({FEATURE_SQL}) where is_active) as active_customers,
                count(*) as transfers_12m,
                coalesce(sum(amount_eur), 0) as volume_12m_eur,
                coalesce(sum(gp_eur), 0) as gp_12m_eur
            from transfers where date > $as_of - interval 365 day and date <= $as_of
            """,
            params,
        )
    )[0]
    by_corridor = rows(
        conn.execute(
            """
            select c.corridor_id,
                   count(distinct c.customer_id) as customers,
                   coalesce(sum(t.amount_eur), 0) as volume_12m_eur,
                   coalesce(sum(t.gp_eur), 0) as gp_12m_eur
            from customers c
            left join transfers t
              on t.customer_id = c.customer_id and t.date > $as_of - interval 365 day and t.date <= $as_of
            group by c.corridor_id
            order by c.corridor_id
            """,
            params,
        )
    )
    return {**head, "by_corridor": by_corridor}
