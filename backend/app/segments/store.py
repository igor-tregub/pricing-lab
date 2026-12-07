"""Saved segments: named rule lists. Membership is never stored; it is evaluated live from the rules."""

import json
from datetime import date
from typing import Any, Literal

import duckdb
import numpy as np

from app.segments.rules import Rule, compile_rules, count_members, member_ids

Source = Literal["rules", "cluster"]


class SegmentNotFound(LookupError):
    pass


class SegmentConflict(Exception):
    """Duplicate name, or a delete that would orphan a completed experiment."""


def _row(conn: duckdb.DuckDBPyConnection, r: tuple, with_count: bool) -> dict[str, Any]:
    segment_id, name, rules_json, source, meta_json, created_at, updated_at = r
    rules = json.loads(rules_json)
    out = {
        "segment_id": segment_id,
        "name": name,
        "rules": rules,
        "source": source,
        "source_meta": json.loads(meta_json) if meta_json else None,
        "created_at": created_at,
        "updated_at": updated_at,
    }
    if with_count:
        out["member_count"] = count_members(conn, [Rule(**x) for x in rules])
    return out


COLS = "segment_id, name, rules, source, source_meta, created_at, updated_at"


def list_segments(conn: duckdb.DuckDBPyConnection) -> list[dict[str, Any]]:
    rows = conn.execute(f"select {COLS} from segments order by segment_id").fetchall()
    return [_row(conn, r, with_count=True) for r in rows]


def get_segment(conn: duckdb.DuckDBPyConnection, segment_id: int, with_count: bool = True) -> dict[str, Any]:
    r = conn.execute(f"select {COLS} from segments where segment_id = ?", [segment_id]).fetchone()
    if r is None:
        raise SegmentNotFound(f"segment {segment_id} not found")
    return _row(conn, r, with_count)


def _check_name_free(conn: duckdb.DuckDBPyConnection, name: str, except_id: int | None = None) -> None:
    taken = conn.execute(
        "select segment_id from segments where lower(name) = lower(?) and segment_id is distinct from ?",
        [name, except_id],
    ).fetchone()
    if taken:
        raise SegmentConflict(f"a segment named {name!r} already exists")


def create_segment(
    conn: duckdb.DuckDBPyConnection,
    name: str,
    rules: list[Rule],
    source: Source = "rules",
    source_meta: dict | None = None,
) -> dict[str, Any]:
    compile_rules(rules)  # raises RuleError before anything is written
    _check_name_free(conn, name)
    segment_id = conn.execute("select coalesce(max(segment_id), 0) + 1 from segments").fetchone()[0]
    conn.execute(
        "insert into segments (segment_id, name, rules, source, source_meta) values (?, ?, ?, ?, ?)",
        [
            segment_id,
            name,
            json.dumps([r.model_dump() for r in rules]),
            source,
            json.dumps(source_meta) if source_meta is not None else None,
        ],
    )
    return get_segment(conn, segment_id)


def update_segment(conn: duckdb.DuckDBPyConnection, segment_id: int, name: str, rules: list[Rule]) -> dict[str, Any]:
    get_segment(conn, segment_id, with_count=False)
    compile_rules(rules)
    _check_name_free(conn, name, except_id=segment_id)
    conn.execute(
        "update segments set name = ?, rules = ?, updated_at = current_timestamp where segment_id = ?",
        [name, json.dumps([r.model_dump() for r in rules]), segment_id],
    )
    return get_segment(conn, segment_id)


def delete_segment(conn: duckdb.DuckDBPyConnection, segment_id: int) -> None:
    get_segment(conn, segment_id, with_count=False)
    users = [
        r[0]
        for r in conn.execute(
            """select name from experiments
               where status <> 'draft'
                 and list_contains(cast(json_extract(spec, '$.segment_ids') as integer[]), ?)
               order by experiment_id""",
            [segment_id],
        ).fetchall()
    ]
    if users:
        raise SegmentConflict(f"segment {segment_id} is used by experiment(s): {', '.join(users)}")
    conn.execute("delete from segments where segment_id = ?", [segment_id])


def overlap(conn: duckdb.DuckDBPyConnection, segment_ids: list[int], as_of: date | None = None) -> dict[str, Any]:
    """Sizes of each segment and of every non-empty exclusive combination (for Venn and UpSet).

    Each customer gets a bitmask (bit i set = in segment_ids[i]); grouping by mask gives exclusive regions.
    """
    segs = [get_segment(conn, sid, with_count=False) for sid in segment_ids]
    members = [member_ids(conn, [Rule(**r) for r in s["rules"]], as_of) for s in segs]
    all_ids = np.unique(np.concatenate(members)) if members else np.array([], dtype=np.int64)
    mask = np.zeros(len(all_ids), dtype=np.int64)
    for bit, ids in enumerate(members):
        mask |= np.isin(all_ids, ids).astype(np.int64) << bit
    masks, sizes = np.unique(mask, return_counts=True)

    intersections = [
        {
            "segment_ids": [segment_ids[i] for i in range(len(segment_ids)) if m >> i & 1],
            "size": int(n),
        }
        for m, n in zip(masks.tolist(), sizes.tolist())
        if m > 0
    ]
    intersections.sort(key=lambda x: (-x["size"], x["segment_ids"]))
    total = conn.execute("select count(*) from customers").fetchone()[0]
    return {
        "sets": [{"segment_id": s["segment_id"], "name": s["name"], "size": len(m)} for s, m in zip(segs, members)],
        "intersections": intersections,
        "customers": total,
    }


def corridors(conn: duckdb.DuckDBPyConnection, segment_ids: list[int], as_of: date | None = None) -> dict[str, int]:
    """Members per corridor in the union of the segments (each customer once); corridors with none are left out."""
    segs = [get_segment(conn, sid, with_count=False) for sid in segment_ids]
    ids = np.unique(np.concatenate([member_ids(conn, [Rule(**r) for r in s["rules"]], as_of) for s in segs]))
    rows = conn.execute(
        "select corridor_id, count(*) from customers where customer_id in (select unnest(?)) group by 1 order by 2 desc, 1",
        [ids.tolist()],
    ).fetchall()
    return {c: int(n) for c, n in rows}
