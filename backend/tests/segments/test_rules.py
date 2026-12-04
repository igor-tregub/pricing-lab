from datetime import date

import pytest

from app.db import connect
from app.segments.rules import ATTRIBUTES, Rule, RuleError, compile_rules, count_members, member_ids

TODAY = date(2026, 11, 30)

# id, gender, age, nationality, income, corridor, signup
CUSTOMERS = [
    (1, "M", 25, "PL", 1000, "UK-PL", date(2025, 1, 1)),
    (2, "F", 35, "RO", 2000, "UK-RO", date(2025, 1, 1)),
    (3, "F", 45, "UA", 3000, "UK-UA", date(2025, 1, 1)),
    (4, "M", 55, "IN", 4000, "UK-IN", date(2025, 1, 1)),
    (5, "X", 65, "GB", 5000, "UK-NG", date(2026, 11, 1)),  # new
    (6, "M", 30, "TR", 6000, "DE-TR", date(2025, 1, 1)),
]


@pytest.fixture
def conn(tmp_path):
    c = connect(str(tmp_path / "r.duckdb"))
    c.execute("insert into meta values (42, ?, 365, 6)", [TODAY])
    for cid, g, age, nat, inc, cor, signup in CUSTOMERS:
        c.execute(
            "insert into customers values (?, 'N', ?, 'A', ?, ?, ?, ?, ?, ?, ?, 0.05, 5.5, 0.4, 1.0, null)",
            [cid, f"c{cid}@example.com", g, age, nat, inc, cor.split("-")[0], cor, signup],
        )
    # customer 1 sent twice recently, customer 2 once long ago
    for tid, cid, d in [(1, 1, date(2026, 11, 20)), (2, 1, date(2026, 11, 25)), (3, 2, date(2026, 1, 10))]:
        c.execute("insert into transfers values (?, ?, 'UK-PL', ?, 100, 'x', 1, 45, 1.5, 0.5, 1.0)", [tid, cid, d])
    yield c
    c.close()


def ids(conn, *rules: Rule) -> set[int]:
    return set(member_ids(conn, list(rules)).tolist())


def R(attribute, op, value) -> Rule:
    return Rule(attribute=attribute, op=op, value=value)


def test_attributes_are_features_without_identity():
    assert "customer_id" not in ATTRIBUTES and "full_name" not in ATTRIBUTES
    assert {"gender", "age", "corridor_id", "gp_90d_eur", "is_active"} <= ATTRIBUTES.keys()
    assert "price_sensitivity" not in ATTRIBUTES
    assert ATTRIBUTES["age"].type == "number" and ATTRIBUTES["gender"].type == "category"


@pytest.mark.parametrize(
    "rule, expected",
    [
        (R("gender", "eq", "F"), {2, 3}),
        (R("gender", "ne", "M"), {2, 3, 5}),
        (R("age", "lt", 35), {1, 6}),
        (R("age", "lte", 35), {1, 2, 6}),
        (R("age", "gt", 55), {5}),
        (R("age", "gte", 55), {4, 5}),
        (R("monthly_income_eur", "between", [2000, 4000]), {2, 3, 4}),
        (R("corridor_id", "in", ["UK-PL", "DE-TR"]), {1, 6}),
        (R("age", "in", [25, 65]), {1, 5}),
        (R("transfers_12m", "gte", 1), {1, 2}),
        (R("is_new", "eq", True), {5}),
        (R("is_active", "ne", True), {2, 3, 4, 5, 6}),
    ],
)
def test_each_operator(conn, rule, expected):
    assert ids(conn, rule) == expected


def test_rules_are_anded(conn):
    assert ids(conn, R("gender", "eq", "M"), R("age", "gt", 26)) == {4, 6}


def test_empty_rules_mean_everyone(conn):
    assert ids(conn) == {1, 2, 3, 4, 5, 6} and count_members(conn, []) == 6


def test_count_matches_ids(conn):
    rules = [R("send_country", "eq", "UK")]
    assert count_members(conn, rules) == len(member_ids(conn, rules)) == 5


@pytest.mark.parametrize(
    "rule",
    [
        R("price_sensitivity", "gt", 1),  # unknown (and latent)
        R("nope", "eq", "x"),
        R("gender", "lt", "M"),  # ordering on a category
        R("corridor_id", "between", ["A", "B"]),
        R("is_new", "gt", 0),  # ordering on a boolean
        R("age", "between", [40, 30]),  # min > max
        R("age", "between", [30]),
        R("age", "between", 30),
        R("corridor_id", "in", []),
        R("corridor_id", "in", "UK-PL"),
        R("age", "eq", "old"),  # not a number
        R("gender", "eq", ["F"]),  # list where a scalar is needed
    ],
)
def test_invalid_rules_raise(conn, rule):
    with pytest.raises(RuleError):
        compile_rules([rule])


def test_injection_is_bound_not_executed(conn):
    assert ids(conn, R("gender", "eq", "x'; drop table customers;--")) == set()
    assert conn.execute("select count(*) from customers").fetchone()[0] == 6


def test_compile_returns_fragment_and_named_params():
    sql, params = compile_rules([R("age", "between", [30, 40]), R("gender", "eq", "F")])
    assert "$" in sql and "30" not in sql and "'F'" not in sql
    assert sorted(params.values(), key=str) == sorted([30.0, 40.0, "F"], key=str)
