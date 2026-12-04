"""Trust checks on a readout (decision 23): did the experiment run as designed?

- Sample ratio mismatch (SRM): customers per arm against the planned split, chi-squared goodness of fit.
  A p-value below 0.001 means the assignment or the data is broken and the result can't be trusted.
- Pre-period balance: the arms compared on the D days before the test (an A/A on history). Information only:
  with several metrics some differ by chance, and randomisation already makes the comparison fair on average.
"""

import pandas as pd
from pydantic import BaseModel
from scipy.stats import chisquare

from app.experiments.analysis import bootstrap_diff
from app.experiments.models import CONTROL

SRM_ALPHA = 0.001
BALANCE_METRICS = {"gp_per_customer": "gp_pre", "send_rate": "send_rate_pre"}


class SrmCheck(BaseModel):
    expected_by_arm: dict[str, float]
    chi2: float
    p_value: float
    ok: bool


class BalanceRow(BaseModel):
    arm: str
    metric: str  # gp_per_customer or send_rate, over the pre-period
    diff: float
    rel: float
    ci_low: float
    ci_high: float


class TrustChecks(BaseModel):
    srm: SrmCheck
    balance: list[BalanceRow]


def srm_check(n_by_arm: dict[str, int], planned_shares: dict[str, float]) -> SrmCheck:
    arms = list(planned_shares)
    total = sum(n_by_arm.get(a, 0) for a in arms)
    expected = {a: total * planned_shares[a] for a in arms}
    if total == 0:
        return SrmCheck(expected_by_arm=expected, chi2=0.0, p_value=1.0, ok=True)
    chi2, p = chisquare([n_by_arm.get(a, 0) for a in arms], [expected[a] for a in arms])
    return SrmCheck(expected_by_arm=expected, chi2=float(chi2), p_value=float(p), ok=bool(p >= SRM_ALPHA))


def balance_check(m: pd.DataFrame, arms: list[str], seed: int) -> list[BalanceRow]:
    """Each variant vs control on the pre-period, 95% bootstrap CIs. `m` has arm, gp_pre, send_rate_pre."""
    rows: list[BalanceRow] = []
    control = m[m["arm"] == CONTROL]
    for vi, arm in enumerate(a for a in arms if a != CONTROL):
        t = m[m["arm"] == arm]
        for mi, (metric, col) in enumerate(BALANCE_METRICS.items()):
            e = bootstrap_diff(t[col].to_numpy(dtype=float), control[col].to_numpy(dtype=float), seed=seed + 10 * vi + mi)
            rows.append(BalanceRow(arm=arm, metric=metric, diff=e.diff, rel=e.rel, ci_low=e.ci_low, ci_high=e.ci_high))
    return rows
