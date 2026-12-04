"""Customer-level random assignment to arms, stratified by corridor and new vs repeat (decision 11).

The input is already the de-duplicated union of the experiment's segments (decision 12).
"""

import numpy as np
import pandas as pd


def _largest_remainder(n: int, shares: list[float]) -> list[int]:
    """Split n into whole counts as close as possible to n × share (each within 1 of its target)."""
    raw = [n * s for s in shares]
    counts = [int(np.floor(r)) for r in raw]
    order = sorted(range(len(shares)), key=lambda i: (-(raw[i] - counts[i]), i))
    for i in order[: n - sum(counts)]:
        counts[i] += 1
    return counts


def assign_arms(
    customers: pd.DataFrame,
    arm_shares: dict[str, float],
    eligible_share: float,
    seed: int,
) -> pd.DataFrame:
    """Assign each eligible customer to exactly one arm.

    1. Sort by customer_id (so input order never matters).
    2. Sample `eligible_share` of the rows with rng(seed).
    3. Within each (corridor_id, is_new) stratum: shuffle, then cut by the arm shares
       (largest-remainder rounding).

    Returns columns customer_id, arm; ordered by customer_id.
    """
    rng = np.random.default_rng(seed)
    df = customers[["customer_id", "corridor_id", "is_new"]].sort_values("customer_id", kind="stable").reset_index(drop=True)

    n_eligible = int(round(len(df) * eligible_share))
    picked = np.sort(rng.choice(len(df), size=n_eligible, replace=False))
    df = df.iloc[picked].reset_index(drop=True)

    arms = list(arm_shares)
    shares = [arm_shares[a] for a in arms]
    arm_of = np.empty(len(df), dtype=object)
    for _, idx in sorted(df.groupby(["corridor_id", "is_new"]).indices.items()):
        idx = rng.permutation(idx)
        start = 0
        for arm, k in zip(arms, _largest_remainder(len(idx), shares)):
            arm_of[idx[start : start + k]] = arm
            start += k

    return pd.DataFrame({"customer_id": df["customer_id"].to_numpy(), "arm": arm_of})
