"""k-prototypes on customer features: elbow, fit, profiles and a 2D projection.

Numerics are log-transformed where heavy-tailed, then standard-scaled; categoricals are matched by k-prototypes'
simple-mismatch distance. Fitting runs on a seeded sample and every customer is then labelled with `predict`,
so the full base costs one fit on the sample plus a cheap assignment pass.
"""

from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any

import numpy as np
import pandas as pd
from kmodes.kprototypes import KPrototypes
from sklearn.decomposition import PCA
from sklearn.preprocessing import StandardScaler

NUMERIC = ["age", "monthly_income_eur", "avg_amount_eur", "freq_per_month", "days_since_last", "tenure_days", "gp_90d_eur"]
CATEGORICAL = ["gender", "nationality", "send_country", "corridor_id"]
LOGGED = ["monthly_income_eur", "avg_amount_eur", "days_since_last", "gp_90d_eur"]


@dataclass
class ClusterResult:
    labels: np.ndarray  # one per row of the features frame
    centroids: list[dict[str, Any]]  # per cluster: numeric centres (original units) and categorical modes
    cost: float


def _signed_log1p(x: np.ndarray) -> np.ndarray:
    """log1p that also works below zero (GP can be negative): sign(x) · log1p(|x|)."""
    return np.sign(x) * np.log1p(np.abs(x))


def _numeric(features: pd.DataFrame) -> np.ndarray:
    x = features[NUMERIC].to_numpy(dtype=float).copy()
    for i, col in enumerate(NUMERIC):
        if col in LOGGED:
            x[:, i] = _signed_log1p(x[:, i])
    return x


def _sample_idx(n: int, sample: int, seed: int) -> np.ndarray:
    if n <= sample:
        return np.arange(n)
    return np.sort(np.random.default_rng(seed).choice(n, size=sample, replace=False))


def _matrix(num_scaled: np.ndarray, features: pd.DataFrame) -> np.ndarray:
    cat = features[CATEGORICAL].astype(str).to_numpy(dtype=object)
    return np.concatenate([num_scaled.astype(object), cat], axis=1)


CAT_IDX = list(range(len(NUMERIC), len(NUMERIC) + len(CATEGORICAL)))


def _fit(features: pd.DataFrame, k: int, sample: int, seed: int) -> tuple[KPrototypes, StandardScaler, np.ndarray]:
    idx = _sample_idx(len(features), sample, seed)
    sub = features.iloc[idx]
    scaler = StandardScaler().fit(_numeric(sub))
    model = KPrototypes(n_clusters=k, init="Cao", random_state=seed, n_init=3)
    model.fit(_matrix(scaler.transform(_numeric(sub)), sub), categorical=CAT_IDX)
    return model, scaler, idx


def elbow(features: pd.DataFrame, ks: Iterable[int] = range(2, 9), sample: int = 5000, seed: int = 42) -> list[dict[str, float]]:
    """Clustering cost for each k, on the same seeded sample (decision 18: k is chosen from this chart)."""
    return [{"k": k, "cost": float(_fit(features, k, sample, seed)[0].cost_)} for k in ks]


def fit_clusters(features: pd.DataFrame, k: int, sample: int = 10_000, seed: int = 42) -> ClusterResult:
    model, scaler, _ = _fit(features, k, sample, seed)
    labels = model.predict(_matrix(scaler.transform(_numeric(features)), features), categorical=CAT_IDX)
    labels = np.asarray(labels, dtype=int)

    centres_num = np.asarray(model.cluster_centroids_[:, : len(NUMERIC)], dtype=float)
    centres_cat = model.cluster_centroids_[:, len(NUMERIC) :]
    unscaled = scaler.inverse_transform(centres_num)
    centroids = []
    for c in range(k):
        row: dict[str, Any] = {"cluster": c}
        for i, col in enumerate(NUMERIC):
            v = unscaled[c, i]
            row[col] = float(np.sign(v) * np.expm1(np.abs(v))) if col in LOGGED else float(v)
        for j, col in enumerate(CATEGORICAL):
            row[col] = str(centres_cat[c, j])
        centroids.append(row)
    return ClusterResult(labels=labels, centroids=centroids, cost=float(model.cost_))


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


def _design(features: pd.DataFrame, scaler: StandardScaler | None = None) -> tuple[np.ndarray, StandardScaler]:
    num = _numeric(features)
    scaler = scaler or StandardScaler().fit(num)
    onehot = pd.get_dummies(features[CATEGORICAL].astype(str), dtype=float).to_numpy()
    return np.concatenate([scaler.transform(num), onehot], axis=1), scaler


def project_2d(features: pd.DataFrame, labels: np.ndarray, sample: int = 3000, seed: int = 42) -> list[dict[str, float | int]]:
    """A seeded sample of customers in 2D: PCA on the scaled numerics plus one-hot categoricals."""
    idx = _sample_idx(len(features), sample, seed)
    x, _ = _design(features.iloc[idx])
    xy = PCA(n_components=2, random_state=seed).fit_transform(x)
    lab = np.asarray(labels)[idx]
    return [{"x": float(a), "y": float(b), "cluster": int(c)} for (a, b), c in zip(xy, lab)]
