"""Shared FastAPI dependencies and small query helpers."""

from collections.abc import Iterator
from typing import Any

import duckdb
from fastapi import Request

from app.db import connect

MAX_PAGE_SIZE = 200


def get_conn(request: Request) -> Iterator[duckdb.DuckDBPyConnection]:
    """A connection to the app's DuckDB file, closed after the request."""
    conn = connect(request.app.state.db_path)
    try:
        yield conn
    finally:
        conn.close()


def rows(cursor: duckdb.DuckDBPyConnection) -> list[dict[str, Any]]:
    """Fetch all rows of an executed query as dicts of plain Python values."""
    cols = [d[0] for d in cursor.description]
    return [dict(zip(cols, r)) for r in cursor.fetchall()]


def page_bounds(page: int, page_size: int) -> tuple[int, int]:
    """(limit, offset) with page_size capped at MAX_PAGE_SIZE."""
    size = min(page_size, MAX_PAGE_SIZE)
    return size, (page - 1) * size
