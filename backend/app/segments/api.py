"""/api/segments: CRUD, live count preview, overlap and members per corridor."""

from typing import Annotated, Any

import duckdb
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field, field_validator

from app.deps import get_conn
from app.segments import store
from app.pricing.corridors import CORRIDORS
from app.segments.rules import ATTRIBUTES, Rule, RuleError, count_members

router = APIRouter(prefix="/segments")
Conn = Annotated[duckdb.DuckDBPyConnection, Depends(get_conn)]


class SegmentIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    rules: list[Rule]
    source: store.Source = "rules"
    source_meta: dict[str, Any] | None = None

    @field_validator("name")
    @classmethod
    def strip(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("name can't be blank")
        return v


class PreviewIn(BaseModel):
    rules: list[Rule]


class OverlapIn(BaseModel):
    segment_ids: list[int] = Field(min_length=2, max_length=8)

    @field_validator("segment_ids")
    @classmethod
    def distinct(cls, v: list[int]) -> list[int]:
        if len(set(v)) != len(v):
            raise ValueError("segment ids must be distinct")
        return v


class CorridorsIn(BaseModel):
    segment_ids: list[int] = Field(min_length=1, max_length=8)

    @field_validator("segment_ids")
    @classmethod
    def distinct(cls, v: list[int]) -> list[int]:
        if len(set(v)) != len(v):
            raise ValueError("segment ids must be distinct")
        return v


def _errors(fn, *args):
    """Map store and rule errors to HTTP statuses."""
    try:
        return fn(*args)
    except RuleError as e:
        raise HTTPException(422, str(e)) from e
    except store.SegmentNotFound as e:
        raise HTTPException(404, str(e)) from e
    except store.SegmentConflict as e:
        raise HTTPException(409, str(e)) from e


@router.get("")
def list_segments(conn: Conn) -> list[dict[str, Any]]:
    return store.list_segments(conn)


# Known value lists for category attributes; others (nationality) come from the data.
FIXED_OPTIONS: dict[str, list[str]] = {
    "gender": ["F", "M", "X"],
    "send_country": sorted({c.send_country for c in CORRIDORS}),
    "corridor_id": [c.id for c in CORRIDORS],
}


@router.get("/attributes")
def attributes(conn: Conn) -> dict[str, dict[str, Any]]:
    """Attributes usable in rules, with type, label and (for categories) the allowed values."""
    out: dict[str, dict[str, Any]] = {}
    for key, spec in ATTRIBUTES.items():
        options = None
        if spec.type == "category":
            # key is an ATTRIBUTES key (a customers column), never user input
            options = FIXED_OPTIONS.get(key) or [
                r[0] for r in conn.execute(f"select distinct {key} from customers order by 1").fetchall()
            ]
        out[key] = {"type": spec.type, "label": spec.label, "options": options}
    return out


@router.post("", status_code=201)
def create_segment(body: SegmentIn, conn: Conn) -> dict[str, Any]:
    return _errors(store.create_segment, conn, body.name, body.rules, body.source, body.source_meta)


@router.post("/preview")
def preview(body: PreviewIn, conn: Conn) -> dict[str, int]:
    return {"member_count": _errors(count_members, conn, body.rules)}


@router.post("/overlap")
def overlap(body: OverlapIn, conn: Conn) -> dict[str, Any]:
    return _errors(store.overlap, conn, body.segment_ids)


@router.post("/corridors")
def corridors(body: CorridorsIn, conn: Conn) -> dict[str, int]:
    """Members per corridor across the chosen segments: the experiment form prices only these."""
    return _errors(store.corridors, conn, body.segment_ids)


@router.get("/{segment_id}")
def get_segment(segment_id: int, conn: Conn) -> dict[str, Any]:
    return _errors(store.get_segment, conn, segment_id)


@router.put("/{segment_id}")
def update_segment(segment_id: int, body: SegmentIn, conn: Conn) -> dict[str, Any]:
    return _errors(store.update_segment, conn, segment_id, body.name, body.rules)


@router.delete("/{segment_id}", status_code=204)
def delete_segment(segment_id: int, conn: Conn) -> Response:
    _errors(store.delete_segment, conn, segment_id)
    return Response(status_code=204)
