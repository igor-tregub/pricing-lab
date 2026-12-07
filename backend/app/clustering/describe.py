"""Describe a cluster as segment rules (decision 18): a shallow decision tree, one leaf turned into an AND list.

A cluster is saved as a rule-based segment, not a frozen list of ids, so it stays live like any other segment.
The rules approximate the cluster; precision and recall say how well.
"""

import math

import numpy as np
import pandas as pd
from pydantic import BaseModel
from sklearn.tree import DecisionTreeClassifier

from collections.abc import Iterable

from app.clustering.kproto import split
from app.customers.features import NEVER
from app.segments.rules import Rule

SEP = "="  # one-hot column name: "<attribute>=<value>"


class ProposedRules(BaseModel):
    rules: list[Rule]
    precision: float  # share of customers matching the rules who are in the cluster
    recall: float  # share of the cluster that matches the rules
    member_count: int  # customers matching the rules


def _two_sig_figs(x: float) -> float:
    if x == 0 or not math.isfinite(x):
        return 0.0
    return float(round(x, 1 - int(math.floor(math.log10(abs(x))))))


def _design(features: pd.DataFrame, num: list[str], cat: list[str]) -> pd.DataFrame:
    """Raw numerics (thresholds stay in the units a PM reads) plus one-hot categoricals."""
    parts = [features[num].astype(float).reset_index(drop=True)]
    if cat:
        parts.append(pd.get_dummies(features[cat].astype(str), prefix_sep=SEP, dtype=float).reset_index(drop=True))
    return pd.concat(parts, axis=1)


def _leaf_path(tree, leaf: int) -> list[tuple[int, float, bool]]:
    """(feature index, threshold, went_right) from the root down to `leaf`."""
    parent: dict[int, tuple[int, bool]] = {}
    for node in range(tree.node_count):
        for child, right in ((tree.children_left[node], False), (tree.children_right[node], True)):
            if child != -1:
                parent[child] = (node, right)
    path = []
    node = leaf
    while node in parent:
        p, right = parent[node]
        path.append((int(tree.feature[p]), float(tree.threshold[p]), right))
        node = p
    return path[::-1]


def _to_rules(path: list[tuple[int, float, bool]], columns: list[str], num: list[str], cat: list[str]) -> list[Rule]:
    """Turn a tree path into AND rules, keeping one bound per attribute and direction."""
    lower: dict[str, float] = {}  # attribute > value (keep the largest)
    upper: dict[str, float] = {}  # attribute <= value (keep the smallest)
    eq: dict[str, str] = {}
    ne: dict[str, list[str]] = {}
    for f, t, right in path:
        col = columns[f]
        if SEP in col:
            attr, value = col.split(SEP, 1)
            if right:  # one-hot > 0.5: the customer has this value
                eq[attr] = value
            elif value not in ne.setdefault(attr, []):
                ne[attr].append(value)
        else:
            v = _two_sig_figs(t)
            if right:
                lower[col] = max(lower.get(col, -math.inf), v)
            else:
                upper[col] = min(upper.get(col, math.inf), v)

    rules: list[Rule] = []
    # A split above NEVER / 2 can only separate never-senders (days_since_last = NEVER) from everyone else, since real
    # values are at most the history's length. Say it as transfers in 12 months, not as a sentinel threshold.
    never = "days_since_last"
    if never in lower and lower[never] > NEVER / 2:
        del lower[never]
        rules.append(Rule(attribute="transfers_12m", op="eq", value=0))
    if never in upper and upper[never] > NEVER / 2:
        del upper[never]
        rules.append(Rule(attribute="transfers_12m", op="gt", value=0))
    for attr in num:
        if attr in lower:
            rules.append(Rule(attribute=attr, op="gt", value=lower[attr]))
        if attr in upper:
            rules.append(Rule(attribute=attr, op="lte", value=upper[attr]))
    for attr in cat:
        if attr in eq:  # an equality makes any "not equal" on the same attribute redundant
            rules.append(Rule(attribute=attr, op="eq", value=eq[attr]))
        else:
            rules += [Rule(attribute=attr, op="ne", value=v) for v in ne.get(attr, [])]
    return rules


def _matches(features: pd.DataFrame, rules: list[Rule]) -> np.ndarray:
    mask = np.ones(len(features), dtype=bool)
    for r in rules:
        col = features[r.attribute]
        if r.op == "gt":
            mask &= (col > r.value).to_numpy()
        elif r.op == "lte":
            mask &= (col <= r.value).to_numpy()
        elif r.op == "eq" and not isinstance(r.value, str):
            mask &= (col == r.value).to_numpy()
        elif r.op == "eq":
            mask &= (col.astype(str) == r.value).to_numpy()
        elif r.op == "ne":
            mask &= (col.astype(str) != r.value).to_numpy()
    return mask


def propose_rules(
    features: pd.DataFrame, labels: np.ndarray, cluster: int, max_depth: int = 3, attributes: Iterable[str] | None = None
) -> ProposedRules:
    """Rules for one cluster from a one-vs-rest tree: the leaf predicting the cluster with the highest F1.

    The tree sees only the selected attributes (None = all), so the rules describe what defined the cluster. The one
    exception: a split that only separates never-senders becomes a rule on transfers in 12 months.
    """
    num, cat = split(attributes)
    x = _design(features, num, cat)
    y = np.asarray(labels) == cluster
    tree = DecisionTreeClassifier(max_depth=max_depth, min_samples_leaf=50, class_weight="balanced", random_state=0)
    tree.fit(x.to_numpy(), y)

    leaves = tree.apply(x.to_numpy())
    t = tree.tree_
    in_cluster = int(y.sum())
    best, best_f1 = None, -1.0
    all_leaves = np.unique(leaves)
    pos = list(tree.classes_).index(True) if True in tree.classes_ else None
    # Leaves the tree assigns to the cluster; if none (a tiny cluster), any leaf.
    candidates = [leaf for leaf in all_leaves if pos is not None and t.value[leaf][0].argmax() == pos]
    for leaf in candidates or all_leaves:
        members = leaves == leaf
        tp = int((members & y).sum())
        f1 = 2 * tp / (int(members.sum()) + in_cluster) if in_cluster else 0.0
        if f1 > best_f1:
            best, best_f1 = int(leaf), f1

    rules = _to_rules(_leaf_path(t, best), list(x.columns), num, cat) if best is not None else []
    # Score the rounded rules themselves: they are what the saved segment will use.
    match = _matches(features.reset_index(drop=True), rules)
    tp = int((match & y).sum())
    n_match = int(match.sum())
    return ProposedRules(
        rules=rules,
        precision=tp / n_match if n_match else 0.0,
        recall=tp / in_cluster if in_cluster else 0.0,
        member_count=n_match,
    )
