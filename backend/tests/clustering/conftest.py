import numpy as np
import pandas as pd
import pytest


@pytest.fixture(scope="session")
def planted() -> pd.DataFrame:
    """Three well-separated groups of 600 customers. Group 0 is exactly the customers with avg_amount_eur > 1000."""
    rng = np.random.default_rng(0)
    n = 600
    groups = {
        0: dict(age=(45, 5), income=(6000, 800), amount=(2500, 400), freq=(0.5, 0.2), days=(40, 10), tenure=(900, 100), gp=(60, 10),
                corridor="UK-NG", nationality="NG", country="UK"),
        1: dict(age=(25, 3), income=(1800, 300), amount=(120, 30), freq=(6.0, 1.0), days=(3, 1), tenure=(200, 50), gp=(15, 4),
                corridor="DE-PL", nationality="PL", country="DE"),
        2: dict(age=(60, 4), income=(3000, 400), amount=(450, 80), freq=(2.0, 0.5), days=(15, 4), tenure=(1500, 150), gp=(25, 5),
                corridor="PL-UA", nationality="UA", country="PL"),
    }
    frames = []
    for g, p in groups.items():
        draw = lambda key, lo=0.0: np.maximum(lo, rng.normal(*p[key], n))  # noqa: E731
        frames.append(
            pd.DataFrame(
                {
                    "group": g,
                    "age": draw("age", 18).round(),
                    "monthly_income_eur": draw("income", 100),
                    "avg_amount_eur": np.clip(draw("amount", 10), 1001 if g == 0 else 10, None if g == 0 else 999),
                    "freq_per_month": draw("freq", 0.05),
                    "days_since_last": draw("days").round(),
                    "tenure_days": draw("tenure", 1).round(),
                    "gp_90d_eur": rng.normal(*p["gp"], n),
                    "gender": rng.choice(["F", "M", "X"], n, p=[0.48, 0.48, 0.04]),
                    "nationality": p["nationality"],
                    "send_country": p["country"],
                    "corridor_id": p["corridor"],
                }
            )
        )
    df = pd.concat(frames, ignore_index=True)
    df = df.sample(frac=1, random_state=1).reset_index(drop=True)
    df.insert(0, "customer_id", np.arange(1, len(df) + 1))
    return df
