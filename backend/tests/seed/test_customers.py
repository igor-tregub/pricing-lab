from datetime import date, timedelta

import numpy as np
import pandas as pd
import pytest

from app.pricing.corridors import CORRIDORS
from app.seed.customers import generate_customers

TODAY = date(2026, 11, 30)


def rng(seed: int) -> np.random.Generator:
    return np.random.default_rng(seed)


@pytest.fixture(scope="module")
def df() -> pd.DataFrame:
    return generate_customers(5000, TODAY, rng(42))


def test_shape_and_ranges(df):
    assert len(df) == 5000 and df.customer_id.is_unique
    assert list(df.customer_id[:3]) == [1, 2, 3]
    assert df.age.between(18, 75).all() and set(df.gender) <= {"M", "F", "X"}
    assert set(df.corridor_id) <= {c.id for c in CORRIDORS}
    assert df.email.str.endswith("@example.com").all() and df.email.is_unique
    assert df.full_name.str.len().gt(0).all() and df.address.str.len().gt(0).all()


def test_columns(df):
    assert list(df.columns) == [
        "customer_id", "full_name", "email", "address", "gender", "age", "nationality",
        "monthly_income_eur", "send_country", "corridor_id", "signup_date",
        "base_daily_rate", "amount_mu", "amount_sigma", "price_sensitivity",
    ]


def test_signup_window(df):
    assert df.signup_date.min() >= TODAY - timedelta(days=730)
    assert df.signup_date.max() <= TODAY - timedelta(days=7)


def test_nationality_is_receive_or_send_country(df):
    by_id = {c.id: c for c in CORRIDORS}
    receive = df.corridor_id.map(lambda cid: by_id[cid].receive_country)
    send_iso = df.send_country.map({"UK": "GB", "DE": "DE", "PL": "PL"})
    assert ((df.nationality == receive) | (df.nationality == send_iso)).all()
    assert (df.nationality == receive).mean() == pytest.approx(0.8, abs=0.03)


def test_income_medians(df):
    med = df.groupby("send_country").monthly_income_eur.median()
    assert med["UK"] == pytest.approx(2600, rel=0.1)
    assert med["DE"] == pytest.approx(2800, rel=0.1)
    assert med["PL"] == pytest.approx(1500, rel=0.15)


def test_amounts_and_rates(df):
    assert np.exp(df.amount_mu).between(20, 5000).all() and (df.amount_sigma == 0.4).all()
    assert df.base_daily_rate.mean() == pytest.approx(2.2 / 30, rel=0.05)


def test_sensitivity_signs(df):
    assert np.corrcoef(np.log(df.monthly_income_eur), np.log(df.price_sensitivity))[0, 1] < -0.15
    comp = df.corridor_id.map({c.id: c.competitiveness for c in CORRIDORS})
    assert np.corrcoef(comp, np.log(df.price_sensitivity))[0, 1] > 0.1


def test_names_have_no_titles_and_emails_are_ascii(df):
    assert not df.full_name.str.contains(r"Dr\.|Prof\.|B\.Sc|M\.Sc|^(?:Mr|Mrs|Ms|Miss|Pan|Pani|Herr|Frau) ", regex=True).any()
    assert df.email.str.fullmatch(r"[a-z.]+\.\d+@example\.com").all()


def test_reproducible():
    a, b = generate_customers(500, TODAY, rng(42)), generate_customers(500, TODAY, rng(42))
    pd.testing.assert_frame_equal(a, b)


def test_different_seed_differs():
    a, b = generate_customers(200, TODAY, rng(1)), generate_customers(200, TODAY, rng(2))
    assert not a.full_name.equals(b.full_name)
