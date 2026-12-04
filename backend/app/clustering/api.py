"""/api/clustering: elbow, run (profiles, map, proposed rules) and save a cluster as a rule-based segment.

The user picks the attributes (decision 32). The elbow is computed on each request, never cached. A run is kept
in memory only so its clusters can be saved, keyed by (k, seed, attributes) and the database's identity (meta
seed and size), so a regenerated database gets fresh runs. Only rules are ever saved, never
a member list (decision 18): the saved segment is live like any other.
"""

import hashlib
from typing import Annotated, Any

import duckdb
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, field_validator

from app.clustering.describe import propose_rules
from app.clustering.kproto import elbow as elbow_costs
from app.clustering.kproto import CATEGORICAL, GROUPS, NUMERIC, algorithm, fit_clusters, profiles, project_2d, split
from app.customers.features import customer_features
from app.deps import get_conn
from app.segments import store as segment_store
from app.segments.rules import Rule

router = APIRouter(prefix="/clustering")
Conn = Annotated[duckdb.DuckDBPyConnection, Depends(get_conn)]

K_MIN, K_MAX = 2, 8
ALL = [a for group in GROUPS.values() for a in group]


class _Selection(BaseModel):
    seed: int = 42
    attributes: list[str] = Field(default_factory=lambda: list(ALL))

    @field_validator("attributes")
    @classmethod
    def _known(cls, v: list[str]) -> list[str]:
        if not v:
            raise ValueError("Select at least one attribute.")
        unknown = sorted(set(v) - set(ALL))
        if unknown:
            raise ValueError(f"Unknown attributes: {', '.join(unknown)}.")
        if len(set(v)) != len(v):
            raise ValueError("Each attribute can be selected once.")
        return v


class ElbowIn(_Selection):
    ks: list[int] = Field(default_factory=lambda: list(range(K_MIN, K_MAX + 1)))


class RunIn(_Selection):
    k: int = Field(ge=K_MIN, le=K_MAX)


class SaveIn(BaseModel):
    cluster: int = Field(ge=0)
    name: str = Field(min_length=1, max_length=80)


def _cache(request: Request) -> dict[str, Any]:
    if not hasattr(request.app.state, "clustering"):
        request.app.state.clustering = {"runs": {}}
    return request.app.state.clustering


def _db_identity(conn: duckdb.DuckDBPyConnection) -> tuple:
    return tuple(conn.execute("select seed, n_customers, today from meta").fetchone())


@router.get("/attributes")
def attributes() -> list[dict[str, str]]:
    """The attributes clustering can use, in display order, with their group and kind."""
    return [
        {"name": a, "group": group, "kind": "number" if a in NUMERIC else "category"}
        for group, attrs in GROUPS.items()
        for a in attrs
    ]


@router.post("/elbow")
def elbow(body: ElbowIn, conn: Conn) -> list[dict[str, float]]:
    if any(not K_MIN <= k <= K_MAX for k in body.ks):
        raise HTTPException(422, f"k must be between {K_MIN} and {K_MAX}")
    return elbow_costs(customer_features(conn), ks=body.ks, seed=body.seed, attributes=body.attributes)


@router.post("/run")
def run(body: RunIn, request: Request, conn: Conn) -> dict[str, Any]:
    ident = _db_identity(conn)
    attrs = [a for group in split(body.attributes) for a in group]  # canonical order: the same selection, the same id
    key = (body.k, body.seed, ident) if attrs == NUMERIC + CATEGORICAL else (body.k, body.seed, ident, tuple(attrs))
    run_id = hashlib.sha1(repr(key).encode()).hexdigest()[:12]
    runs = _cache(request)["runs"]
    if run_id not in runs:
        features = customer_features(conn)
        result = fit_clusters(features, k=body.k, seed=body.seed, attributes=attrs)
        proposed = []
        for c in range(body.k):
            p = propose_rules(features, result.labels, c, attributes=attrs)
            proposed.append({"cluster": c, **p.model_dump()})
        runs[run_id] = {
            "run_id": run_id,
            "k": body.k,
            "seed": body.seed,
            "attributes": body.attributes,
            "algorithm": algorithm(attrs),
            "profiles": profiles(features, result.labels),
            "projection": project_2d(features, result.labels, seed=body.seed, attributes=attrs),
            "proposed": proposed,
        }
    return runs[run_id]


@router.post("/{run_id}/save", status_code=201)
def save(run_id: str, body: SaveIn, request: Request, conn: Conn) -> dict[str, Any]:
    r = _cache(request)["runs"].get(run_id)
    if r is None:
        raise HTTPException(404, "This clustering run is no longer available; run it again.")
    proposal = next((p for p in r["proposed"] if p["cluster"] == body.cluster), None)
    if proposal is None:
        raise HTTPException(404, f"Run {run_id} has no cluster {body.cluster}.")
    meta = {"run_id": run_id, "k": r["k"], "cluster": body.cluster, "precision": proposal["precision"], "recall": proposal["recall"],
            "attributes": r["attributes"]}
    try:
        return segment_store.create_segment(
            conn, body.name.strip(), [Rule(**x) for x in proposal["rules"]], source="cluster", source_meta=meta
        )
    except segment_store.SegmentConflict as e:
        raise HTTPException(409, str(e)) from e
