"""Synthetic customers: PRD attributes, behaviour inputs and a hidden price sensitivity.

`price_sensitivity` is latent: the engine uses it, but list, feature, segment and clustering APIs never
expose it (Global Constraints). Only the experiment readout's ground-truth block shows it.
"""

import re
import unicodedata
from datetime import date, timedelta

import numpy as np
import pandas as pd
from faker import Faker

from app.pricing.corridors import CORRIDORS

FAKER_LOCALE = {"UK": "en_GB", "DE": "de_DE", "PL": "pl_PL"}
ISO2 = {"UK": "GB"}  # corridor ids say "UK"; nationality uses ISO 3166 alpha-2
INCOME_MEDIAN_EUR = {"UK": 2600.0, "DE": 2800.0, "PL": 1500.0}
INCOME_SD_LOG = 0.5
GENDERS = np.array(["M", "F", "X"])
GENDER_P = [0.54, 0.45, 0.01]
MEAN_DAILY_RATE = 2.2 / 30  # about 2.2 transfers a month (≈900k history transfers for 50k customers)
AMOUNT_SIGMA = 0.4

COLUMNS = [
    "customer_id", "full_name", "email", "address", "gender", "age", "nationality",
    "monthly_income_eur", "send_country", "corridor_id", "signup_date",
    "base_daily_rate", "amount_mu", "amount_sigma", "price_sensitivity",
]


def _z(x: np.ndarray) -> np.ndarray:
    sd = x.std()
    return (x - x.mean()) / sd if sd > 0 else np.zeros_like(x)


def _email(full_name: str, customer_id: int) -> str:
    ascii_name = full_name.replace("ł", "l").replace("Ł", "L").replace("ß", "ss")
    ascii_name = unicodedata.normalize("NFKD", ascii_name).encode("ascii", "ignore").decode().lower()
    parts = [p for p in re.split(r"[^a-z]+", ascii_name) if p]
    return f"{'.'.join(parts) or 'customer'}.{customer_id}@example.com"


def generate_customers(n: int, today: date, rng: np.random.Generator) -> pd.DataFrame:
    """Generate `n` customers. The same `rng` state gives the same frame, names included."""
    # --- Numeric draws, in a fixed order. ---
    weights = np.array([c.volume_weight for c in CORRIDORS])
    corridor_idx = rng.choice(len(CORRIDORS), size=n, p=weights / weights.sum())
    corridors = [CORRIDORS[i] for i in corridor_idx]
    send_country = np.array([c.send_country for c in corridors])
    receive_country = np.array([c.receive_country for c in corridors])
    competitiveness = np.array([c.competitiveness for c in corridors])

    gender = GENDERS[rng.choice(3, size=n, p=GENDER_P)]
    age = np.minimum(np.floor(rng.triangular(18, 32, 75, size=n)).astype(int), 75)

    is_receive_national = rng.random(n) < 0.8
    send_iso = np.array([ISO2.get(s, s) for s in send_country])
    nationality = np.where(is_receive_national, receive_country, send_iso)

    median = np.array([INCOME_MEDIAN_EUR[s] for s in send_country])
    income = np.round(median * np.exp(INCOME_SD_LOG * rng.standard_normal(n)), 2)

    signup_offset = rng.integers(7, 731, size=n)  # days before today, inclusive range [7, 730]
    signup_date = [today - timedelta(days=int(d)) for d in signup_offset]

    base_daily_rate = rng.gamma(shape=2.0, scale=MEAN_DAILY_RATE / 2.0, size=n)

    typical_amount = np.clip(0.12 * income * np.exp(0.4 * rng.standard_normal(n)), 20, 5000)
    amount_mu = np.log(typical_amount)

    log_s = (
        -0.35 * _z(np.log(income))
        - 0.25 * _z(amount_mu)
        + 0.6 * (competitiveness - 0.6)
        - 0.2 * _z(base_daily_rate)
        + 0.35 * rng.standard_normal(n)
    )

    # --- Names and addresses: Faker per send-country locale, seeded from the same rng. ---
    fakers: dict[str, Faker] = {}
    for country, locale in FAKER_LOCALE.items():
        f = Faker(locale)
        f.seed_instance(int(rng.integers(2**31)))
        fakers[country] = f

    customer_id = np.arange(1, n + 1)
    full_name: list[str] = []
    address: list[str] = []
    for country, g in zip(send_country, gender):
        f = fakers[country]
        # First name matching gender, no titles or degrees (Faker's name() adds "Dr.", "B.Sc." etc.).
        first = f.first_name_male() if g == "M" else f.first_name_female() if g == "F" else f.first_name()
        full_name.append(f"{first} {f.last_name()}")
        address.append(f.address().replace("\n", ", "))
    email = [_email(name, int(cid)) for name, cid in zip(full_name, customer_id)]

    return pd.DataFrame(
        {
            "customer_id": customer_id,
            "full_name": full_name,
            "email": email,
            "address": address,
            "gender": gender,
            "age": age,
            "nationality": nationality,
            "monthly_income_eur": income,
            "send_country": send_country,
            "corridor_id": [c.id for c in corridors],
            "signup_date": signup_date,
            "base_daily_rate": base_daily_rate,
            "amount_mu": amount_mu,
            "amount_sigma": np.full(n, AMOUNT_SIGMA),
            "price_sensitivity": np.exp(log_s),
        },
        columns=COLUMNS,
    )
