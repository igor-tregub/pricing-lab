"""Experiments table: drafts can change; a completed experiment and its readout are frozen."""

import json
from typing import Any

import duckdb

from app.experiments.models import ExperimentSpec


class ExperimentNotFound(LookupError):
    pass


class ExperimentConflict(Exception):
    """The experiment has already run and can't be changed or rerun."""


COLS = "experiment_id, name, status, spec, market_params_version, market_params, readout, created_at, run_at"


def _row(r: tuple) -> dict[str, Any]:
    eid, name, status, spec, mpv, mp, readout, created_at, run_at = r
    return {
        "experiment_id": eid,
        "name": name,
        "status": status,
        # Read through the model, so specs saved in an older shape (variant `overrides`) leave in the current one.
        "spec": ExperimentSpec.model_validate_json(spec).model_dump(mode="json"),
        "market_params_version": mpv,
        "market_params": json.loads(mp) if mp else None,
        "readout": json.loads(readout) if readout else None,
        "created_at": created_at,
        "run_at": run_at,
    }


def list_experiments(conn: duckdb.DuckDBPyConnection) -> list[dict[str, Any]]:
    return [_row(r) for r in conn.execute(f"select {COLS} from experiments order by experiment_id desc").fetchall()]


def get_experiment(conn: duckdb.DuckDBPyConnection, experiment_id: int) -> dict[str, Any]:
    r = conn.execute(f"select {COLS} from experiments where experiment_id = ?", [experiment_id]).fetchone()
    if r is None:
        raise ExperimentNotFound(f"experiment {experiment_id} not found")
    return _row(r)


def create_experiment(conn: duckdb.DuckDBPyConnection, spec: ExperimentSpec) -> dict[str, Any]:
    eid = conn.execute("select coalesce(max(experiment_id), 0) + 1 from experiments").fetchone()[0]
    conn.execute(
        "insert into experiments (experiment_id, name, status, spec) values (?, ?, 'draft', ?)",
        [eid, spec.name, spec.model_dump_json()],
    )
    return get_experiment(conn, eid)


def _require_draft(conn: duckdb.DuckDBPyConnection, experiment_id: int) -> None:
    if get_experiment(conn, experiment_id)["status"] != "draft":
        raise ExperimentConflict(f"experiment {experiment_id} has already run; its design is frozen")


def update_experiment(conn: duckdb.DuckDBPyConnection, experiment_id: int, spec: ExperimentSpec) -> dict[str, Any]:
    _require_draft(conn, experiment_id)
    conn.execute(
        "update experiments set name = ?, spec = ? where experiment_id = ?",
        [spec.name, spec.model_dump_json(), experiment_id],
    )
    return get_experiment(conn, experiment_id)


def delete_experiment(conn: duckdb.DuckDBPyConnection, experiment_id: int) -> None:
    get_experiment(conn, experiment_id)
    conn.execute("delete from experiments where experiment_id = ?", [experiment_id])


def complete_experiment(
    conn: duckdb.DuckDBPyConnection,
    experiment_id: int,
    readout: dict[str, Any],
    params_version: int,
    params: dict[str, Any],
) -> dict[str, Any]:
    """Store the readout and the market params it ran with. Never recomputed afterwards (Review Focus 5)."""
    _require_draft(conn, experiment_id)
    conn.execute(
        """update experiments
           set status = 'completed', readout = ?, market_params_version = ?, market_params = ?,
               run_at = current_timestamp
           where experiment_id = ?""",
        [json.dumps(readout), params_version, json.dumps(params), experiment_id],
    )
    return get_experiment(conn, experiment_id)
