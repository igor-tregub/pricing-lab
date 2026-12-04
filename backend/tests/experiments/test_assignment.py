import numpy as np
import pandas as pd
import pytest

from app.experiments.assignment import assign_arms

SHARES = {"control": 0.4, "A": 0.3, "B": 0.3}


@pytest.fixture(scope="module")
def customers() -> pd.DataFrame:
    rng = np.random.default_rng(0)
    n = 10_000
    df = pd.DataFrame(
        {
            "customer_id": rng.permutation(np.arange(1, n + 1)),  # unsorted on purpose
            "corridor_id": rng.choice(["UK-PL", "UK-RO", "DE-TR", "PL-UA"], size=n, p=[0.4, 0.3, 0.2, 0.1]),
            "is_new": rng.random(n) < 0.15,
        }
    )
    return df


def test_every_stratum_within_one_customer_of_target(customers):
    out = assign_arms(customers, SHARES, eligible_share=1.0, seed=42).merge(customers, on="customer_id")
    for _, g in out.groupby(["corridor_id", "is_new"]):
        counts = g["arm"].value_counts()
        for arm, share in SHARES.items():
            assert abs(counts.get(arm, 0) - share * len(g)) <= 1


def test_every_customer_exactly_once(customers):
    out = assign_arms(customers, SHARES, eligible_share=1.0, seed=42)
    assert len(out) == len(customers) and out["customer_id"].is_unique
    assert set(out["customer_id"]) == set(customers["customer_id"])
    assert set(out["arm"]) == set(SHARES)
    assert list(out.columns) == ["customer_id", "arm"]


def test_eligible_share_samples_rows(customers):
    out = assign_arms(customers, SHARES, eligible_share=0.5, seed=42)
    assert len(out) == 5000 and out["customer_id"].is_unique
    assert set(out["customer_id"]) <= set(customers["customer_id"])


def test_same_seed_same_frame_different_seed_differs(customers):
    a = assign_arms(customers, SHARES, eligible_share=0.5, seed=7)
    b = assign_arms(customers, SHARES, eligible_share=0.5, seed=7)
    c = assign_arms(customers, SHARES, eligible_share=0.5, seed=8)
    pd.testing.assert_frame_equal(a, b)
    assert not a.equals(c)


def test_input_order_does_not_matter(customers):
    shuffled = customers.sample(frac=1, random_state=3)
    pd.testing.assert_frame_equal(
        assign_arms(customers, SHARES, 0.8, seed=1), assign_arms(shuffled, SHARES, 0.8, seed=1)
    )


def test_tiny_stratum_still_assigned():
    df = pd.DataFrame({"customer_id": [1, 2, 3], "corridor_id": ["UK-PL"] * 3, "is_new": [False] * 3})
    out = assign_arms(df, {"control": 0.5, "A": 0.5}, eligible_share=1.0, seed=1)
    assert len(out) == 3 and set(out["arm"]) <= {"control", "A"}
