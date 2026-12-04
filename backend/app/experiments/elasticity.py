"""Price response (decisions 27 and 28): elasticity of transfers per variant, and the GP curve across variants.

An arm's price change x is the mean over its customers of the relative change in their total price (fee plus
FX margin) at their median amount: what the behaviour model reacts to. Control is 0. Both outputs are
exploratory: they read across arms that the decision rule compares one at a time.
"""

import numpy as np
import pandas as pd
from pydantic import BaseModel

from app.experiments.analysis import Estimate, cuped
from app.experiments.models import CONTROL

MIN_PRICE_CHANGE = 0.005  # below 0.5%, an elasticity is mostly noise divided by almost nothing
BOOT_CHUNK = 200


class CurvePoint(BaseModel):
    arm: str
    x: float  # relative price change
    y: float  # relative GP-per-customer change vs control (CUPED)


class GpCurve(BaseModel):
    points: list[CurvePoint]
    b: float  # y = b·x + c·x², through control at the origin
    c: float
    best_x: float | None  # the price change where GP peaks; only when inside the tested range
    best_ci: tuple[float, float] | None  # 95% bootstrap CI of best_x
    in_range: bool


class PriceResponse(BaseModel):
    x_by_arm: dict[str, float]
    elasticity_by_arm: dict[str, Estimate | None]
    curve: GpCurve | None


def elasticity(send: Estimate, x: float) -> Estimate | None:
    """Relative change in transfers ÷ relative change in price, CI ends divided too (and swapped when x < 0)."""
    if abs(x) < MIN_PRICE_CHANGE:
        return None
    e = send.rel / x
    lo, hi = sorted((send.rel_ci_low / x, send.rel_ci_high / x))
    return Estimate(diff=e, rel=e, ci_low=lo, ci_high=hi, rel_ci_low=lo, rel_ci_high=hi, level=send.level)


def _fit(x: np.ndarray, y: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Least squares of y = b·x + c·x² for each row of y (shape draws × variants). Returns (b, c)."""
    x2 = x * x
    sxx, sx3, sx4 = (x * x).sum(), (x * x2).sum(), (x2 * x2).sum()
    sxy, sx2y = y @ x, y @ x2
    det = sxx * sx4 - sx3 * sx3
    return (sx4 * sxy - sx3 * sx2y) / det, (sxx * sx2y - sx3 * sxy) / det


def _peak(b: np.ndarray, c: np.ndarray) -> np.ndarray:
    return np.where(c < 0, -b / (2 * np.where(c < 0, c, -1.0)), np.nan)


def gp_curve(m: pd.DataFrame, x_by_arm: dict[str, float], n_boot: int = 1000, seed: int = 0) -> GpCurve | None:
    """Fit the GP curve through control and two or more variants; `m` has arm, gp, gp_pre."""
    variants = [a for a in x_by_arm if a != CONTROL]
    if len(variants) < 2:
        return None
    y_all = cuped(m["gp"].to_numpy(dtype=float), m["gp_pre"].to_numpy(dtype=float))
    by_arm = {a: y_all[(m["arm"] == a).to_numpy()] for a in [CONTROL, *variants]}
    if any(len(v) == 0 for v in by_arm.values()):
        return None
    x = np.array([x_by_arm[a] for a in variants])
    base = by_arm[CONTROL].mean()
    y = np.array([by_arm[a].mean() / base - 1 for a in variants])
    b, c = (float(v[0]) for v in _fit(x, y[None, :]))
    lo_x, hi_x = min(0.0, x.min()), max(0.0, x.max())
    best = float(_peak(np.array([b]), np.array([c]))[0])
    in_range = bool(np.isfinite(best) and lo_x <= best <= hi_x)

    best_ci = None
    if in_range:
        rng = np.random.default_rng(seed)
        draws = []
        for start in range(0, n_boot, BOOT_CHUNK):
            k = min(BOOT_CHUNK, n_boot - start)
            means = {a: v[rng.integers(0, len(v), size=(k, len(v)))].mean(axis=1) for a, v in by_arm.items()}
            yb = np.stack([means[a] / means[CONTROL] - 1 for a in variants], axis=1)
            draws.append(_peak(*_fit(x, yb)))
        peaks = np.concatenate(draws)
        if np.isfinite(peaks).mean() >= 0.5:
            lo, hi = np.nanquantile(peaks, [0.025, 0.975])
            best_ci = (float(lo), float(hi))

    points = [CurvePoint(arm=CONTROL, x=0.0, y=0.0)] + [CurvePoint(arm=a, x=float(xi), y=float(yi)) for a, xi, yi in zip(variants, x, y)]
    return GpCurve(points=points, b=b, c=c, best_x=best if in_range else None, best_ci=best_ci, in_range=in_range)
