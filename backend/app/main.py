"""FastAPI application factory: the API under /api, and (when built) the React app for every other path."""

import logging
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import APIRouter, FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.clustering.api import router as clustering_router
from app.customers.api import router as customers_router
from app.db import connect
from app.deps import get_conn  # noqa: F401  (re-exported: routes use app.deps.get_conn)
from app.experiments.api import router as experiments_router
from app.market.api import router as market_router
from app.pricing.api import router as pricing_router
from app.segments.api import router as segments_router
from app.seed.pipeline import seed_database

log = logging.getLogger("pricing")

DEFAULT_DB_PATH = os.environ.get("PRICING_DB", "data/pricing.duckdb")
# The built SPA: frontend/dist next to backend/, unless PRICING_STATIC points elsewhere.
DEFAULT_STATIC_DIR = os.environ.get("PRICING_STATIC", str(Path(__file__).resolve().parents[2] / "frontend" / "dist"))


def _is_seeded(db_path: str) -> bool:
    conn = connect(db_path)
    try:
        return conn.execute("select count(*) from meta").fetchone()[0] > 0
    finally:
        conn.close()


def _mount_spa(app: FastAPI, static_dir: Path) -> None:
    """Serve the built React app: real files as they are, any other non-API path as index.html."""
    index = static_dir / "index.html"
    if not index.is_file():
        return
    if (static_dir / "assets").is_dir():
        app.mount("/assets", StaticFiles(directory=static_dir / "assets"), name="assets")
    root = static_dir.resolve()

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str) -> FileResponse:
        if path == "api" or path.startswith("api/"):
            raise HTTPException(404, "Not Found")
        candidate = (root / path).resolve()
        if path and candidate.is_file() and candidate.is_relative_to(root):
            return FileResponse(candidate)
        return FileResponse(index)  # a client-side route such as /experiments/3


def create_app(
    db_path: str | None = None,
    static_dir: str | None = None,
    seed_if_missing: bool = False,
    seed_customers: int = 50_000,
    seed: int = 42,
) -> FastAPI:
    db = db_path or DEFAULT_DB_PATH

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        if seed_if_missing and not _is_seeded(db):
            conn = connect(db)
            try:
                stats = seed_database(conn, n_customers=seed_customers, seed=seed)
            finally:
                conn.close()
            log.warning("Seeded %s: %s customers, %s transfers in %.1f s", db, stats.customers, stats.transfers, stats.seconds)
        yield

    app = FastAPI(title="Pricing Prototype", lifespan=lifespan)
    app.state.db_path = db

    api = APIRouter(prefix="/api")

    @api.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    api.include_router(customers_router)
    api.include_router(pricing_router)
    api.include_router(segments_router)
    api.include_router(experiments_router)
    api.include_router(clustering_router)
    api.include_router(market_router)
    app.include_router(api)
    _mount_spa(app, Path(static_dir or DEFAULT_STATIC_DIR))  # last, so /api routes win
    return app


# `uvicorn app.main:app`: seeds an empty database on first start (the container, or a fresh checkout).
app = create_app(
    seed_if_missing=os.environ.get("PRICING_SEED_ON_START", "1") == "1",
    seed_customers=int(os.environ.get("PRICING_N_CUSTOMERS", "50000")),
    seed=int(os.environ.get("PRICING_SEED", "42")),
)
