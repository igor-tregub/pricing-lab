"""Per-customer behaviour features as of a date: what segment rules and clustering can see.

Windows end on `as_of` (included) and exclude their start day: "last 365 days" is (as_of − 365, as_of].
Latent and engine-only columns (price_sensitivity, base_daily_rate, amount_*) are never selected.
"""

from datetime import date

import duckdb
import pandas as pd

NEVER = 9999  # days_since_last for a customer who has never sent
NEW_DAYS = 90  # is_new: tenure below this
ACTIVE_DAYS = 60  # is_active: last transfer at most this many days ago

# One query, parameter $as_of (DATE). Used directly by the rules engine (Task 9) as a subquery.
FEATURE_SQL = f"""
with tx as (
    select customer_id, date, amount_eur, gp_eur
    from transfers
    where date <= $as_of
),
agg as (
    select
        customer_id,
        count(*) filter (where date > $as_of - interval 365 day) as transfers_12m,
        avg(amount_eur) filter (where date > $as_of - interval 365 day) as avg_amount_eur,
        max(date) as last_date,
        sum(gp_eur) filter (where date > $as_of - interval 90 day) as gp_90d_eur
    from tx
    group by customer_id
)
select
    c.customer_id,
    c.full_name,
    c.gender,
    c.age,
    c.nationality,
    c.monthly_income_eur,
    c.send_country,
    c.corridor_id,
    date_diff('day', c.signup_date, $as_of::date) as tenure_days,
    coalesce(a.transfers_12m, 0) as transfers_12m,
    coalesce(a.avg_amount_eur, 0.0) as avg_amount_eur,
    -- tenure in months, at least 1 and at most 12, so a week-old customer's rate isn't inflated
    coalesce(a.transfers_12m, 0)
        / least(12.0, greatest(1.0, date_diff('day', c.signup_date, $as_of::date) / (365.0 / 12)))
        as freq_per_month,
    coalesce(date_diff('day', a.last_date, $as_of::date), {NEVER}) as days_since_last,
    coalesce(a.gp_90d_eur, 0.0) as gp_90d_eur,
    date_diff('day', c.signup_date, $as_of::date) < {NEW_DAYS} as is_new,
    coalesce(date_diff('day', a.last_date, $as_of::date), {NEVER}) <= {ACTIVE_DAYS} as is_active
from customers c
left join agg a using (customer_id)
where c.signup_date <= $as_of
order by c.customer_id
"""


def customer_features(conn: duckdb.DuckDBPyConnection, as_of: date | None = None) -> pd.DataFrame:
    """Feature table as of `as_of` (default: meta.today), one row per customer signed up by then."""
    if as_of is None:
        as_of = conn.execute("select today from meta").fetchone()[0]
    return conn.execute(FEATURE_SQL, {"as_of": as_of}).df()
