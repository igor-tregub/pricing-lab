"""Segment rules: a flat AND of (attribute, operator, value), compiled to safe SQL over customer features.

Safety: attribute names are only ever taken from ATTRIBUTES' keys, and every value is a bound parameter.
"""

from datetime import date
from typing import Literal

import duckdb
import numpy as np
from pydantic import BaseModel

from app.customers.features import FEATURE_SQL

Op = Literal["eq", "ne", "lt", "lte", "gt", "gte", "between", "in"]
AttrType = Literal["number", "category", "boolean"]


class RuleError(ValueError):
    """A rule that can't be compiled; the message is safe to show to the user."""


class Rule(BaseModel):
    attribute: str
    op: Op
    # bool first, so True stays a bool rather than becoming 1.0 or "True"
    value: bool | float | str | list[float | str]


class AttrSpec(BaseModel):
    type: AttrType
    label: str


# Every feature column except identity (customer_id, full_name). Latent fields are not features at all.
ATTRIBUTES: dict[str, AttrSpec] = {
    "gender": AttrSpec(type="category", label="Gender"),
    "age": AttrSpec(type="number", label="Age"),
    "nationality": AttrSpec(type="category", label="Nationality"),
    "monthly_income_eur": AttrSpec(type="number", label="Monthly income (€)"),
    "send_country": AttrSpec(type="category", label="Send country"),
    "corridor_id": AttrSpec(type="category", label="Corridor"),
    "tenure_days": AttrSpec(type="number", label="Tenure (days)"),
    "transfers_12m": AttrSpec(type="number", label="Transfers, 12 months"),
    "avg_amount_eur": AttrSpec(type="number", label="Average amount (€)"),
    "freq_per_month": AttrSpec(type="number", label="Transfers per month"),
    "days_since_last": AttrSpec(type="number", label="Days since last transfer"),
    "gp_90d_eur": AttrSpec(type="number", label="Gross profit, 90 days (€)"),
    "is_new": AttrSpec(type="boolean", label="New customer"),
    "is_active": AttrSpec(type="boolean", label="Active (60 days)"),
}

SQL_OP = {"eq": "=", "ne": "<>", "lt": "<", "lte": "<=", "gt": ">", "gte": ">="}
ALLOWED_OPS: dict[AttrType, set[str]] = {
    "number": {"eq", "ne", "lt", "lte", "gt", "gte", "between", "in"},
    "category": {"eq", "ne", "in"},
    "boolean": {"eq", "ne"},
}


def _scalar(spec: AttrSpec, v: object) -> bool | float | str:
    """Check one value against the attribute's type and return it ready to bind."""
    if spec.type == "number":
        if isinstance(v, bool) or not isinstance(v, (int, float)):
            raise RuleError(f"{spec.label} needs a number, got {v!r}")
        return float(v)
    if spec.type == "boolean":
        if isinstance(v, bool):
            return v
        if isinstance(v, str) and v.lower() in ("true", "false"):
            return v.lower() == "true"
        raise RuleError(f"{spec.label} needs true or false, got {v!r}")
    if not isinstance(v, str):
        raise RuleError(f"{spec.label} needs a text value, got {v!r}")
    return v


def compile_rules(rules: list[Rule]) -> tuple[str, dict[str, object]]:
    """Return a WHERE fragment over FEATURE_SQL's columns and its named parameters ($r0, $r1, ...)."""
    if not rules:
        return "true", {}
    clauses: list[str] = []
    params: dict[str, object] = {}

    def bind(value: object) -> str:
        name = f"r{len(params)}"
        params[name] = value
        return f"${name}"

    for rule in rules:
        spec = ATTRIBUTES.get(rule.attribute)
        if spec is None:
            raise RuleError(f"unknown attribute {rule.attribute!r}")
        if rule.op not in ALLOWED_OPS[spec.type]:
            raise RuleError(f"{spec.label} can't use {rule.op!r}")
        col = rule.attribute  # a key of ATTRIBUTES, never user text

        if rule.op == "between":
            if not isinstance(rule.value, list) or len(rule.value) != 2:
                raise RuleError(f"{spec.label} 'between' needs [min, max]")
            lo, hi = (_scalar(spec, v) for v in rule.value)
            if lo > hi:
                raise RuleError(f"{spec.label} 'between' needs min ≤ max")
            clauses.append(f"{col} between {bind(lo)} and {bind(hi)}")
        elif rule.op == "in":
            if not isinstance(rule.value, list) or not rule.value:
                raise RuleError(f"{spec.label} 'in' needs a non-empty list")
            values = ", ".join(bind(_scalar(spec, v)) for v in rule.value)
            clauses.append(f"{col} in ({values})")
        else:
            if isinstance(rule.value, list):
                raise RuleError(f"{spec.label} {rule.op!r} needs a single value")
            clauses.append(f"{col} {SQL_OP[rule.op]} {bind(_scalar(spec, rule.value))}")

    return " and ".join(clauses), params


def _today(conn: duckdb.DuckDBPyConnection) -> date:
    return conn.execute("select today from meta").fetchone()[0]


def member_ids(conn: duckdb.DuckDBPyConnection, rules: list[Rule], as_of: date | None = None) -> np.ndarray:
    """Ids of customers matching every rule, as of `as_of` (default meta.today), ascending."""
    where, params = compile_rules(rules)
    sql = f"select customer_id from ({FEATURE_SQL}) where {where} order by customer_id"
    rows = conn.execute(sql, {"as_of": as_of or _today(conn), **params}).fetchall()
    return np.array([r[0] for r in rows], dtype=np.int64)


def count_members(conn: duckdb.DuckDBPyConnection, rules: list[Rule], as_of: date | None = None) -> int:
    where, params = compile_rules(rules)
    sql = f"select count(*) from ({FEATURE_SQL}) where {where}"
    return conn.execute(sql, {"as_of": as_of or _today(conn), **params}).fetchone()[0]
