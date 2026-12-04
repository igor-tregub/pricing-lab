"""Clustering on customer features: elbow, fit, profiles and a 2D projection.

The user picks the attributes (decision 32): numbers only use k-means, categories only k-modes, both
k-prototypes. Numerics are log-transformed where heavy-tailed, then standard-scaled; categoricals are matched by k-prototypes'
simple-mismatch distance. Fitting runs on a seeded sample and every customer is then labelled with `predict`,
so the full base costs one fit on the sample plus a cheap assignment pass.
"""

from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any, Literal

import numpy as np
import pandas as pd
from kmodes.kmodes import KModes
from kmodes.kprototypes import KPrototypes
from sklearn.cluster import KMeans
from sklearn.decomposition import PCA
from sklearn.preprocessing import StandardScaler

NUMERIC = ["age", "monthly_income_eur", "avg_amount_eur", "freq_per_month", "days_since_last", "tenure_days", "gp_90d_eur"]
CATEGORICAL = ["gender", "nationality", "send_country", "corridor_id"]
LOGGED = ["monthly_income_eur", "avg_amount_eur", "days_since_last", "gp_90d_eur"]


GROUPS = {
    "behaviour": ["avg_amount_eur", "freq_per_month", "days_since_last", "tenure_days", "gp_90d_eur"],
    "demographics": ["age", "monthly_income_eur", "gender", "nationality", "send_country", "corridor_id"],
}
Algorithm = Literal["k-means", "k-modes", "k-prototypes"]


@dataclass
class ClusterResult:
    labels: np.ndarray  # one per row of the features frame
    centroids: list[dict[str, Any]]  # per cluster: numeric centres (original units) and categorical modes
    cost: float
    algorithm: Algorithm = "k-prototypes"


def split(attributes: Iterable[str] | None) -> tuple[list[str], list[str]]:
    """The selected numeric and categorical attributes, in their canonical order (None = all)."""
    chosen = set(NUMERIC + CATEGORICAL) if attributes is None else set(attributes)
    return [c for c in NUMERIC if c in chosen], [c for c in CATEGORICAL if c in chosen]


def algorithm(attributes: Iterable[str] | None) -> Algorithm:
    """Numbers only → k-means, categories only → k-modes, both → k-prototypes (decision 32)."""
    num, cat = split(attributes)
    if not num and not cat:
        raise ValueError("Select at least one attribute.")
    return "k-means" if not cat else "k-modes" if not num else "k-prototypes"


def _signed_log1p(x: np.ndarray) -> np.ndarray:
    """log1p that also works below zero (GP can be negative): sign(x) · log1p(|x|)."""
    return np.sign(x) * np.log1p(np.abs(x))


def _numeric(features: pd.DataFrame, num: list[str]) -> np.ndarray:
    x = features[num].to_numpy(dtype=float).copy()
    for i, col in enumerate(num):
        if col in LOGGED:
            x[:, i] = _signed_log1p(x[:, i])
    return x


def _sample_idx(n: int, sample: int, seed: int) -> np.ndarray:
    if n <= sample:
        return np.arange(n)
    return np.sort(np.random.default_rng(seed).choice(n, size=sample, replace=False))


class _Model:
    """One interface over k-means, k-modes and k-prototypes on the selected attributes."""

    def __init__(self, attributes: Iterable[str] | None, k: int, seed: int):
        self.num, self.cat = split(attributes)
        self.algorithm = algorithm(attributes)
        self.scaler: StandardScaler | None = None
        if self.algorithm == "k-means":
            self.model: Any = KMeans(n_clusters=k, random_state=seed, n_init=3)
        elif self.algorithm == "k-modes":
            self.model = KModes(n_clusters=k, init="Cao", random_state=seed, n_init=3)
        else:
            self.model = KPrototypes(n_clusters=k, init="Cao", random_state=seed, n_init=3)

    def _x(self, features: pd.DataFrame) -> np.ndarray:
        cat = features[self.cat].astype(str).to_numpy(dtype=object)
        if not self.num:
            return cat
        num = self.scaler.transform(_numeric(features, self.num))  # type: ignore[union-attr]
        return num if not self.cat else np.concatenate([num.astype(object), cat], axis=1)

    def _kw(self) -> dict[str, Any]:
        return {"categorical": list(range(len(self.num), len(self.num) + len(self.cat)))} if self.algorithm == "k-prototypes" else {}

    def fit(self, features: pd.DataFrame) -> "_Model":
        if self.num:
            self.scaler = StandardScaler().fit(_numeric(features, self.num))
        self.model.fit(self._x(features), **self._kw())
        return self

    def predict(self, features: pd.DataFrame) -> np.ndarray:
        return np.asarray(self.model.predict(self._x(features), **self._kw()), dtype=int)

    @property
    def cost(self) -> float:
        return float(self.model.inertia_ if self.algorithm == "k-means" else self.model.cost_)

    def centroids(self) -> list[dict[str, Any]]:
        if self.algorithm == "k-means":
            centres_num, centres_cat = self.model.cluster_centers_, None
        elif self.algorithm == "k-modes":
            centres_num, centres_cat = None, self.model.cluster_centroids_
        else:
            c = self.model.cluster_centroids_
            centres_num, centres_cat = np.asarray(c[:, : len(self.num)], dtype=float), c[:, len(self.num) :]
        unscaled = self.scaler.inverse_transform(centres_num) if centres_num is not None else None  # type: ignore[union-attr]
        out = []
        for c in range(self.model.n_clusters):
            row: dict[str, Any] = {"cluster": c}
            for i, col in enumerate(self.num):
                v = unscaled[c, i]  # type: ignore[index]
                row[col] = float(np.sign(v) * np.expm1(np.abs(v))) if col in LOGGED else float(v)
            for j, col in enumerate(self.cat):
                row[col] = str(centres_cat[c, j])  # type: ignore[index]
            out.append(row)
        return out


def _fit(features: pd.DataFrame, k: int, sample: int, seed: int, attributes: Iterable[str] | None) -> _Model:
    return _Model(attributes, k, seed).fit(features.iloc[_sample_idx(len(features), sample, seed)])


def elbow(
    features: pd.DataFrame, ks: Iterable[int] = range(2, 9), sample: int = 5000, seed: int = 42, attributes: Iterable[str] | None = None
) -> list[dict[str, float]]:
    """Clustering cost for each k, on the same seeded sample (decision 18: k is chosen from this chart)."""
    return [{"k": k, "cost": _fit(features, k, sample, seed, attributes).cost} for k in ks]


def fit_clusters(
    features: pd.DataFrame, k: int, sample: int = 10_000, seed: int = 42, attributes: Iterable[str] | None = None
) -> ClusterResult:
    m = _fit(features, k, sample, seed, attributes)
    return ClusterResult(labels=m.predict(features), centroids=m.centroids(), cost=m.cost, algorithm=m.algorithm)


def profiles(features: pd.DataFrame, labels: np.ndarray) -> list[dict[str, Any]]:
    """Plain-language profile of each cluster: size, typical behaviour, where they send, who they are."""
    df = features.assign(_cluster=np.asarray(labels))
    n = len(df)
    out = []
    for c, g in df.groupby("_cluster", sort=True):
        corridors = g["corridor_id"].value_counts(normalize=True).head(3)
        out.append(
            {
                "cluster": int(c),
                "size": len(g),
                "share": len(g) / n,
                "avg_amount_eur": float(g["avg_amount_eur"].mean()),
                "freq_per_month": float(g["freq_per_month"].mean()),
                "days_since_last": float(g["days_since_last"].median()),
                "gp_90d_eur": float(g["gp_90d_eur"].mean()),
                "top_corridors": [(str(cid), float(s)) for cid, s in corridors.items()],
                "top_nationality": str(g["nationality"].mode().iloc[0]),
                "gender_mix": {str(k): float(v) for k, v in g["gender"].value_counts(normalize=True).sort_index().items()},
            }
        )
    return out


def _design(features: pd.DataFrame, num: list[str], cat: list[str]) -> np.ndarray:
    parts = []
    if num:
        parts.append(StandardScaler().fit_transform(_numeric(features, num)))
    if cat:
        parts.append(pd.get_dummies(features[cat].astype(str), dtype=float).to_numpy())
    return np.concatenate(parts, axis=1)


def project_2d(
    features: pd.DataFrame, labels: np.ndarray, sample: int = 3000, seed: int = 42, attributes: Iterable[str] | None = None
) -> list[dict[str, float | int]]:
    """A seeded sample of customers in 2D: PCA on the selected scaled numerics plus one-hot categoricals.

    With a single column there is no second component, so y is 0.
    """
    idx = _sample_idx(len(features), sample, seed)
    x = _design(features.iloc[idx], *split(attributes))
    xy = PCA(n_components=min(2, x.shape[1]), random_state=seed).fit_transform(x)
    if xy.shape[1] == 1:
        xy = np.concatenate([xy, np.zeros_like(xy)], axis=1)
    lab = np.asarray(labels)[idx]
    return [{"x": float(a), "y": float(b), "cluster": int(c)} for (a, b), c in zip(xy, lab)]
