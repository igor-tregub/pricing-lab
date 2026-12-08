"""/api/experiments: drafts, duplicates, validation, power, run, and the stored readout."""

import json
from typing import Annotated, Any

import duckdb
import numpy as np
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field

from app.deps import get_conn
from app.experiments import store
from app.experiments.models import ExperimentSpec
from app.experiments.power import PowerSuggestion, suggest_duration
from app.experiments.readout import build_readout
from app.experiments.runner import run_experiment
from app.experiments.validation import eligible_union, validate_experiment
from app.market.params import get_market_params
from app.pricing.validation import ValidationIssue
from app.segments import store as segment_store

router = APIRouter(prefix="/experiments")
Conn = Annotated[duckdb.DuckDBPyConnection, Depends(get_conn)]


class PowerIn(BaseModel):
    segment_ids: list[int] = Field(min_length=1)
    eligible_share: float = Field(1.0, gt=0, le=1)
    control_share: float = Field(gt=0, lt=1)
    variants_count: int = Field(ge=1, le=3)
    mde_rel: float = Field(gt=0)


class IssuesOut(BaseModel):
    issues: list[ValidationIssue]


def _get(conn: duckdb.DuckDBPyConnection, experiment_id: int) -> dict[str, Any]:
    try:
        return store.get_experiment(conn, experiment_id)
    except store.ExperimentNotFound as e:
        raise HTTPException(404, str(e)) from e


def _summary(e: dict[str, Any], names: dict[int, str]) -> dict[str, Any]:
    spec = e["spec"]
    readout = e["readout"]
    return {
        "experiment_id": e["experiment_id"],
        "name": e["name"],
        "status": e["status"],
        "segment_names": [names.get(sid, f"Deleted segment {sid}") for sid in spec["segment_ids"]],
        "variants": [v["name"] for v in spec["variants"]],
        "duration_days": spec["duration_days"],
        "verdicts": {v["arm"]: v["verdict"] for v in readout["variants"]} if readout else None,
        "created_at": e["created_at"],
        "run_at": e["run_at"],
    }


@router.get("")
def list_experiments(conn: Conn) -> list[dict[str, Any]]:
    names = {s["segment_id"]: s["name"] for s in segment_store.list_segments(conn)}
    return [_summary(e, names) for e in store.list_experiments(conn)]


@router.post("", status_code=201)
def create_experiment(spec: ExperimentSpec, conn: Conn) -> dict[str, Any]:
    return store.create_experiment(conn, spec)


@router.post("/validate")
def validate(spec: ExperimentSpec, conn: Conn) -> IssuesOut:
    return IssuesOut(issues=validate_experiment(conn, spec))


@router.post("/power")
def power(body: PowerIn, conn: Conn) -> PowerSuggestion:
    try:
        union = eligible_union(conn, body.segment_ids)
    except segment_store.SegmentNotFound as e:
        raise HTTPException(404, str(e)) from e
    # The eligible share is a random sample of the union at run time; a fixed sample stands in for it here.
    n = int(round(len(union) * body.eligible_share))
    ids = np.sort(np.random.default_rng(0).choice(union, size=n, replace=False)) if n < len(union) else union
    return suggest_duration(conn, ids, 1 + body.variants_count, body.mde_rel, body.control_share)


@router.get("/{experiment_id}")
def get_experiment(experiment_id: int, conn: Conn) -> dict[str, Any]:
    return _get(conn, experiment_id)


@router.put("/{experiment_id}")
def update_experiment(experiment_id: int, spec: ExperimentSpec, conn: Conn) -> dict[str, Any]:
    _get(conn, experiment_id)
    try:
        return store.update_experiment(conn, experiment_id, spec)
    except store.ExperimentConflict as e:
        raise HTTPException(409, str(e)) from e


@router.delete("/{experiment_id}", status_code=204)
def delete_experiment(experiment_id: int, conn: Conn) -> Response:
    _get(conn, experiment_id)
    store.delete_experiment(conn, experiment_id)
    return Response(status_code=204)


@router.post("/{experiment_id}/duplicate", status_code=201)
def duplicate_experiment(experiment_id: int, conn: Conn) -> dict[str, Any]:
    """A new draft with the same setup, seed included (so the same customers land in the same arms), to change and run."""
    spec = ExperimentSpec.model_validate(_get(conn, experiment_id)["spec"])
    name = f"Copy of {spec.name}"
    return store.create_experiment(conn, spec.model_copy(update={"name": name[:80].rstrip()}))


@router.post("/{experiment_id}/run")
def run(experiment_id: int, conn: Conn) -> Response:
    e = _get(conn, experiment_id)
    if e["status"] != "draft":
        raise HTTPException(409, f"experiment {experiment_id} has already run; its readout is frozen")
    spec = ExperimentSpec.model_validate(e["spec"])
    errors = [i for i in validate_experiment(conn, spec) if i.severity == "error"]
    if errors:
        raise HTTPException(422, {"message": "Fix these before running.", "issues": [i.model_dump() for i in errors]})

    version, params = get_market_params(conn)
    readout = build_readout(run_experiment(conn, spec), spec)
    stored = readout.model_dump(mode="json")
    store.complete_experiment(conn, experiment_id, stored, version, params.model_dump(mode="json"))
    return _stored_readout(conn, experiment_id)


def _stored_readout(conn: duckdb.DuckDBPyConnection, experiment_id: int) -> Response:
    """The readout exactly as stored: never recomputed, so later edits to the world can't change it."""
    readout = _get(conn, experiment_id)["readout"]
    if readout is None:
        raise HTTPException(404, f"experiment {experiment_id} has not run yet")
    return Response(json.dumps(readout), media_type="application/json")


@router.get("/{experiment_id}/readout")
def get_readout(experiment_id: int, conn: Conn) -> Response:
    return _stored_readout(conn, experiment_id)
