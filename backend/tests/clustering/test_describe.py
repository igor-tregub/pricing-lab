import numpy as np

from app.clustering.describe import propose_rules
from app.segments.rules import compile_rules


def test_rule_for_a_group_planted_by_amount(planted):
    labels = planted["group"].to_numpy()
    p = propose_rules(planted, labels, cluster=0)
    amount = [r for r in p.rules if r.attribute == "avg_amount_eur"]
    assert amount and any(r.op == "gt" for r in amount)
    assert p.precision > 0.9 and p.recall > 0.5
    assert p.member_count > 0


def test_all_proposed_rules_compile(planted):
    labels = planted["group"].to_numpy()
    for c in range(3):
        p = propose_rules(planted, labels, cluster=c)
        assert p.rules
        compile_rules(p.rules)  # raises RuleError if any rule is invalid


def test_each_attribute_has_at_most_one_bound_per_direction(planted):
    rng = np.random.default_rng(3)
    labels = rng.integers(0, 3, len(planted))  # noisy labels: deep, messy trees
    p = propose_rules(planted, labels, cluster=1, max_depth=6)
    seen = [(r.attribute, r.op) for r in p.rules if r.op in ("gt", "lte")]
    assert len(seen) == len(set(seen))


def test_numeric_thresholds_have_two_significant_figures(planted):
    p = propose_rules(planted, planted["group"].to_numpy(), cluster=1)
    for r in p.rules:
        if isinstance(r.value, float) and r.value != 0:
            digits = f"{r.value:.10g}".replace("-", "").replace(".", "").strip("0")
            assert len(digits) <= 2


def test_rules_use_only_the_selected_attributes(planted):
    from app.clustering.kproto import fit_clusters

    attrs = ["freq_per_month"]
    labels = fit_clusters(planted, k=3, sample=1000, attributes=attrs).labels
    for c in range(3):
        p = propose_rules(planted, labels, c, attributes=attrs)
        assert {r.attribute for r in p.rules} <= set(attrs)
