"""Statistics for the readout: per-customer metrics, winsorising, CUPED, bootstrap CIs and the verdict."""

from collections.abc import Collection
from typing import Literal

import numpy as np
import pandas as pd
from pydantic import BaseModel

from app.experiments.models import DecisionRule
from app.pricing.economics import BPS

Verdict = Literal["scale", "hold", "stop", "unclear"]
GUARDRAILS = ("send_rate", "churn")
SEND_RATE_DAYS = 30  # send rate = transfers per customer per 30 days
BOOT_CHUNK = 200


class Estimate(BaseModel):
    """Treatment minus control, absolute and relative to control, with percentile-bootstrap CIs at `level`."""

    diff: float
    rel: float
    ci_low: float
    ci_high: float
    rel_ci_low: float
    rel_ci_high: float
    level: float = 0.95  # stored readouts from before the variant correction have no level: they were 95%


def per_customer_metrics(
    assignment: pd.DataFrame, sim: pd.DataFrame, churn: pd.DataFrame, pre: pd.DataFrame, days: int
) -> pd.DataFrame:
    """One row per assigned customer: totals over the run and over the pre-period (the D days before it).

    Customers with no activity get 0 (Review Focus 3); nobody is dropped. `send_rate` and `send_rate_pre`
    are transfers per `SEND_RATE_DAYS` days.
    """
    s = sim.assign(revenue=sim["fee_eur"] + sim["amount"] * sim["fx_margin_bps"] / BPS)
    post = s.groupby("customer_id").agg(
        gp=("gp_eur", "sum"), transfers=("gp_eur", "size"), volume=("amount", "sum"), revenue=("revenue", "sum")
    )
    before = pre.groupby("customer_id").agg(
        gp_pre=("gp_eur", "sum"), transfers_pre=("gp_eur", "size"), volume_pre=("amount", "sum"), revenue_pre=("revenue", "sum")
    )
    m = assignment[["customer_id", "arm"]].set_index("customer_id").join(post).join(before).fillna(0)
    m["sent_any"] = (m["transfers"] > 0).astype(int)
    m["sent_any_pre"] = (m["transfers_pre"] > 0).astype(int)
    m["churned"] = m.index.isin(churn["customer_id"]).astype(int)
    m["send_rate"] = m["transfers"] * SEND_RATE_DAYS / days
    m["send_rate_pre"] = m["transfers_pre"] * SEND_RATE_DAYS / days
    for col in ("transfers", "transfers_pre"):
        m[col] = m[col].astype(int)
    cols = ["arm", "gp", "transfers", "volume", "revenue", "sent_any", "churned", "send_rate"]
    cols += ["gp_pre", "transfers_pre", "volume_pre", "revenue_pre", "sent_any_pre", "send_rate_pre"]
    return m[cols].reset_index()


def winsorize(x: np.ndarray, upper_q: float = 0.995) -> np.ndarray:
    """Clip values above the `upper_q` quantile (heavy right tail of amounts and GP)."""
    x = np.asarray(x, dtype=float)
    if x.size == 0:
        return x
    return np.minimum(x, np.quantile(x, upper_q))


def cuped(y: np.ndarray, x: np.ndarray) -> np.ndarray:
    """y − θ(x − mean x), θ = cov(x, y)/var(x) over all arms pooled; θ = 0 when var(x) = 0 (Review Focus 2).

    The pooled mean of y is unchanged; with randomised arms the difference between arms stays unbiased.
    """
    y = np.asarray(y, dtype=float)
    x = np.asarray(x, dtype=float)
    var = x.var()
    if y.size < 2 or var == 0:
        return y.copy()
    theta = np.mean((x - x.mean()) * (y - y.mean())) / var
    return y - theta * (x - x.mean())


def _rel(diff: np.ndarray | float, base: np.ndarray | float) -> np.ndarray:
    base = np.asarray(base, dtype=float)
    return np.where(base != 0, np.asarray(diff, dtype=float) / np.where(base != 0, base, 1), 0.0)


def _boot_means(x: np.ndarray, n_boot: int, rng: np.random.Generator) -> np.ndarray:
    out = np.empty(n_boot)
    for start in range(0, n_boot, BOOT_CHUNK):
        k = min(BOOT_CHUNK, n_boot - start)
        out[start : start + k] = x[rng.integers(0, x.size, size=(k, x.size))].mean(axis=1)
    return out


def bootstrap_diff(y_t: np.ndarray, y_c: np.ndarray, n_boot: int = 2000, seed: int = 0, level: float = 0.95) -> Estimate:
    """Mean difference with a percentile bootstrap CI at `level`, each arm resampled on its own."""
    t = np.asarray(y_t, dtype=float)
    c = np.asarray(y_c, dtype=float)
    diff = float(t.mean() - c.mean())
    rel = float(_rel(diff, c.mean()))
    if np.ptp(t) == 0 and np.ptp(c) == 0:  # constant inputs: nothing to resample (Review Focus 2)
        return Estimate(diff=diff, rel=rel, ci_low=diff, ci_high=diff, rel_ci_low=rel, rel_ci_high=rel, level=level)
    rng = np.random.default_rng(seed)
    mt, mc = _boot_means(t, n_boot, rng), _boot_means(c, n_boot, rng)
    d = mt - mc
    r = _rel(d, mc)
    tail = (1 - level) / 2
    lo, hi = np.quantile(d, [tail, 1 - tail])
    rlo, rhi = np.quantile(r, [tail, 1 - tail])
    return Estimate(
        diff=diff, rel=rel, ci_low=float(lo), ci_high=float(hi), rel_ci_low=float(rlo), rel_ci_high=float(rhi), level=level
    )


ReasonCode = Literal["gp_down", "churn_breach", "send_breach", "gp_up_by_mde", "guardrail_unproven", "within_mde", "inconclusive"]


class VerdictReason(BaseModel):
    """Which test of the decision rule decided the verdict, and the metric it was about."""

    code: ReasonCode
    metric: Literal["gp_per_customer", "churn_rate", "send_rate"]


def _decide(
    gp: Estimate,
    churn: Estimate,
    send: Estimate,
    rule: DecisionRule,
    baseline_gp: float,
    guardrails: Collection[str],
) -> tuple[Verdict, list[VerdictReason]]:
    """The pre-registered decision rule, in order: stop, scale, hold, unclear; with every reason that decided it."""
    mde = rule.mde_rel or 0.0
    churn_breach = (
        "churn" in guardrails and churn.diff > rule.max_churn_increase_pp / 100 and churn.ci_low > 0
    )
    send_breach = (
        "send_rate" in guardrails and -send.rel > rule.max_send_rate_drop_rel and send.ci_high < 0
    )
    stops = [
        VerdictReason(code=code, metric=metric)
        for hit, code, metric in (
            (gp.ci_high < 0, "gp_down", "gp_per_customer"),
            (churn_breach, "churn_breach", "churn_rate"),
            (send_breach, "send_breach", "send_rate"),
        )
        if hit
    ]
    if stops:
        return "stop", stops
    churn_safe = "churn" not in guardrails or churn.ci_high <= rule.max_churn_increase_pp / 100
    send_safe = "send_rate" not in guardrails or send.rel_ci_low >= -rule.max_send_rate_drop_rel
    if gp.ci_low > 0 and gp.rel >= mde:
        if churn_safe and send_safe:
            return "scale", [VerdictReason(code="gp_up_by_mde", metric="gp_per_customer")]
        unproven = [("churn_rate", churn_safe), ("send_rate", send_safe)]
        return "unclear", [VerdictReason(code="guardrail_unproven", metric=m) for m, safe in unproven if not safe]
    band = mde * abs(baseline_gp)
    if -band <= gp.ci_low and gp.ci_high <= band:
        return "hold", [VerdictReason(code="within_mde", metric="gp_per_customer")]
    return "unclear", [VerdictReason(code="inconclusive", metric="gp_per_customer")]


def verdict(
    gp: Estimate,
    churn: Estimate,
    send: Estimate,
    rule: DecisionRule,
    baseline_gp: float,
    guardrails: Collection[str] = GUARDRAILS,
) -> Verdict:
    """The pre-registered decision rule, in order: stop, scale, hold, unclear.

    Only the guardrails pre-registered in `guardrails` count. A guardrail stops a test when harm past its limit
    is shown (point past the limit, CI clear of 0). To scale, each guardrail must instead be shown within its
    limit (non-inferiority: the harmful end of its CI inside the limit); otherwise the verdict is unclear.
    """
    return _decide(gp, churn, send, rule, baseline_gp, guardrails)[0]


def verdict_reasons(
    gp: Estimate,
    churn: Estimate,
    send: Estimate,
    rule: DecisionRule,
    baseline_gp: float,
    guardrails: Collection[str] = GUARDRAILS,
) -> list[VerdictReason]:
    """Why `verdict` decided what it did: from the same tests, so the two can't disagree (decision 35)."""
    return _decide(gp, churn, send, rule, baseline_gp, guardrails)[1]
