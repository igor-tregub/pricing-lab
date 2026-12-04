import numpy as np
from sklearn.metrics import adjusted_rand_score

from app.clustering.kproto import CATEGORICAL, NUMERIC, elbow, fit_clusters, profiles, project_2d


def test_recovers_planted_groups(planted):
    r = fit_clusters(planted, k=3, sample=1000)
    assert len(r.labels) == len(planted)
    assert adjusted_rand_score(planted["group"], r.labels) > 0.8
    assert r.cost > 0 and len(r.centroids) == 3


def test_same_seed_same_labels(planted):
    a = fit_clusters(planted, k=3, sample=1000, seed=7)
    b = fit_clusters(planted, k=3, sample=1000, seed=7)
    np.testing.assert_array_equal(a.labels, b.labels)


def test_elbow_costs_do_not_increase(planted):
    e = elbow(planted, ks=range(2, 7), sample=1000)
    assert [x["k"] for x in e] == [2, 3, 4, 5, 6]
    costs = [x["cost"] for x in e]
    assert all(b <= a + 1e-9 for a, b in zip(costs, costs[1:]))


def test_negative_gp_is_fine(planted):
    df = planted.copy()
    df.loc[:50, "gp_90d_eur"] = -5.0
    r = fit_clusters(df, k=3, sample=1000)
    assert not np.isnan(r.cost)


def test_profiles(planted):
    labels = fit_clusters(planted, k=3, sample=1000).labels
    p = profiles(planted, labels)
    assert sorted(x["cluster"] for x in p) == [0, 1, 2]
    assert sum(x["size"] for x in p) == len(planted)
    assert abs(sum(x["share"] for x in p) - 1) < 1e-9
    for x in p:
        assert x["top_corridors"][0][1] > 0.9  # each planted group sends on one corridor
        assert abs(sum(x["gender_mix"].values()) - 1) < 1e-9
        assert {"avg_amount_eur", "freq_per_month", "days_since_last", "gp_90d_eur", "top_nationality"} <= set(x)


def test_project_2d(planted):
    labels = fit_clusters(planted, k=3, sample=1000).labels
    pts = project_2d(planted, labels, sample=500)
    assert len(pts) == 500 and {"x", "y", "cluster"} == set(pts[0])
    assert project_2d(planted, labels, sample=500) == pts
    assert len(project_2d(planted, labels, sample=10_000)) == len(planted)


def test_feature_lists():
    assert NUMERIC == ["age", "monthly_income_eur", "avg_amount_eur", "freq_per_month", "days_since_last", "tenure_days", "gp_90d_eur"]
    assert CATEGORICAL == ["gender", "nationality", "send_country", "corridor_id"]


BEHAVIOUR = ["avg_amount_eur", "freq_per_month", "days_since_last", "tenure_days", "gp_90d_eur"]


def test_groups_cover_every_attribute_once():
    from app.clustering.kproto import GROUPS

    assert GROUPS["behaviour"] == BEHAVIOUR
    assert sorted(GROUPS["behaviour"] + GROUPS["demographics"]) == sorted(NUMERIC + CATEGORICAL)


def test_algorithm_follows_the_attribute_kinds():
    from app.clustering.kproto import algorithm

    assert algorithm(["age", "gp_90d_eur"]) == "k-means"
    assert algorithm(["gender", "corridor_id"]) == "k-modes"
    assert algorithm(["age", "gender"]) == "k-prototypes"
    assert algorithm(None) == "k-prototypes"


def test_numbers_only_recovers_planted_groups(planted):
    r = fit_clusters(planted, k=3, sample=1000, attributes=BEHAVIOUR)
    assert r.algorithm == "k-means"
    assert adjusted_rand_score(planted["group"], r.labels) > 0.8
    assert set(r.centroids[0]) == {"cluster", *BEHAVIOUR}


def test_categories_only_recovers_planted_groups(planted):
    r = fit_clusters(planted, k=3, sample=1000, attributes=["corridor_id", "nationality"])
    assert r.algorithm == "k-modes"
    assert adjusted_rand_score(planted["group"], r.labels) > 0.8


def test_elbow_and_map_on_a_selection(planted):
    e = elbow(planted, ks=range(2, 5), sample=1000, attributes=["gender"])
    assert [x["k"] for x in e] == [2, 3, 4]
    labels = fit_clusters(planted, k=3, sample=1000, attributes=["age"]).labels
    assert len(project_2d(planted, labels, sample=300, attributes=["age"])) == 300
