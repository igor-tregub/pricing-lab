"""/api/market-params (versioned market model settings) and /api/admin/regenerate (rebuild the data)."""

from typing import Annotated, Any

import duckdb
from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field, field_validator

from app.deps import get_conn
from app.market.params import MarketParams, get_market_params, save_market_params
from app.seed.pipeline import SeedStats, seed_database

router = APIRouter()
Conn = Annotated[duckdb.DuckDBPyConnection, Depends(get_conn)]


class MarketParamsIn(MarketParams):
    """The editable settings, with the page's bounds on top of the model's own (weights ≥ 0, loss aversion 0–1)."""

    noise_sd: float = Field(0.25, ge=0, le=1, description="SD of the per-customer log-normal noise on the send rate")
    baseline_churn_daily: float = Field(0.0015, ge=0, le=0.02, description="Daily churn hazard at today's prices")

    @field_validator("weekday_factors")
    @classmethod
    def non_negative(cls, v: tuple[float, ...]) -> tuple[float, ...]:
        if any(x < 0 for x in v):
            raise ValueError("weekday factors must be 0 or more")
        return v


class RegenerateIn(BaseModel):
    seed: int = Field(ge=0, le=2**31 - 1)
    n_customers: int = Field(50_000, ge=100, le=100_000)


def _state(conn: duckdb.DuckDBPyConnection) -> dict[str, Any]:
    version, params = get_market_params(conn)
    history = conn.execute("select version, created_at from market_params order by version desc").fetchall()
    return {
        "version": version,
        "params": params.model_dump(mode="json"),
        "defaults": MarketParams().model_dump(mode="json"),
        "history": [{"version": v, "created_at": c} for v, c in history],
    }


@router.get("/market-params")
def get_params(conn: Conn) -> dict[str, Any]:
    return _state(conn)


@router.put("/market-params")
def put_params(body: MarketParamsIn, conn: Conn) -> dict[str, Any]:
    """Save as a new version. Experiments already run keep the version they ran with (Review Focus 5)."""
    save_market_params(conn, MarketParams(**body.model_dump()))
    return _state(conn)


@router.post("/admin/regenerate")
def regenerate(body: RegenerateIn, request: Request, conn: Conn) -> SeedStats:
    """Rebuild customers and history from `seed` with the default market model. Deletes experiments, keeps
    segment definitions."""
    stats = seed_database(conn, n_customers=body.n_customers, seed=body.seed)
    if hasattr(request.app.state, "clustering"):
        del request.app.state.clustering  # results described data that no longer exists
    return stats
