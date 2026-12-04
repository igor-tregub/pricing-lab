"""/api/prices: the default price table (what control arms and new transfers are charged)."""

from typing import Annotated, Any

import duckdb
from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse

from app.deps import get_conn, rows
from app.pricing.corridors import CORRIDORS
from app.pricing.economics import gross_profit
from app.pricing.validation import REFERENCE_AMOUNTS, PriceCell, validate_prices

router = APIRouter()
Conn = Annotated[duckdb.DuckDBPyConnection, Depends(get_conn)]
ORDER = {c.id: i for i, c in enumerate(CORRIDORS)}


def price_rows(conn: duckdb.DuckDBPyConnection) -> list[dict[str, Any]]:
    """Every corridor's price and cost, plus GP per transfer at each reference amount."""
    out = rows(conn.execute("select corridor_id, fee_eur, fx_margin_bps, cost_fixed_eur, cost_bps from prices"))
    for r in out:
        r["gp_at_reference"] = {
            str(a): gross_profit(a, r["fee_eur"], r["fx_margin_bps"], r["cost_fixed_eur"], r["cost_bps"])
            for a in REFERENCE_AMOUNTS
        }
    return sorted(out, key=lambda r: ORDER.get(r["corridor_id"], len(ORDER)))


@router.get("/prices")
def get_prices(conn: Conn) -> list[dict[str, Any]]:
    return price_rows(conn)


@router.put("/prices", response_model=None)
def put_prices(cells: list[PriceCell], conn: Conn) -> list[dict[str, Any]] | JSONResponse:
    """Update the listed corridors (others keep their price). Nothing is saved if any cell is invalid."""
    issues = validate_prices(cells)
    if issues:
        return JSONResponse(status_code=422, content={"issues": [i.model_dump() for i in issues]})
    conn.execute("begin transaction")
    try:
        for c in cells:
            conn.execute(
                "update prices set fee_eur = ?, fx_margin_bps = ? where corridor_id = ?",
                [c.fee_eur, c.fx_margin_bps, c.corridor_id],
            )
        conn.execute("commit")
    except Exception:
        conn.execute("rollback")
        raise
    return price_rows(conn)
