"""Market-model parameters: how customers respond to price. Edited on the Market model page (Task 21)."""

from pydantic import BaseModel, ConfigDict, Field


class MarketParams(BaseModel):
    model_config = ConfigDict(frozen=True)

    history_weight: float = Field(0.8, ge=0, le=1, description="Weight of a customer's own send rate vs their corridor's mean")
    price_weight: float = Field(1.0, ge=0, description="How strongly a price change moves the daily send probability")
    churn_weight: float = Field(4.0, ge=0, description="How strongly a price change moves the daily churn hazard")
    baseline_churn_daily: float = Field(0.0015, ge=0, le=1, description="Daily churn hazard at today's prices")
    loss_aversion: float = Field(0.5, ge=0, le=1, description="Response to a price cut, as a share of the response to an equal increase")
    noise_sd: float = Field(0.25, ge=0, description="SD of the per-customer log-normal noise on the send rate")
    weekday_factors: tuple[float, float, float, float, float, float, float] = Field(
        (1.0, 1.0, 1.0, 1.05, 1.25, 0.85, 0.7), description="Send-rate multipliers, Monday to Sunday"
    )
    payday_factor: float = Field(1.3, ge=0, description="Multiplier on day 25 onwards and on the 1st")
    december_factor: float = Field(1.25, ge=0, description="Multiplier for every day in December")


# --- Versioned store. Every saved set of parameters gets a new version; experiments record the one they ran with.


def get_market_params(conn) -> tuple[int, MarketParams]:
    """The latest version and its parameters."""
    row = conn.execute("select version, params from market_params order by version desc limit 1").fetchone()
    if row is None:
        raise LookupError("market_params is empty: seed the database first")
    return row[0], MarketParams.model_validate_json(row[1])


def save_market_params(conn, p: MarketParams) -> int:
    """Store `p` as a new version and return its number."""
    version = conn.execute("select coalesce(max(version), 0) + 1 from market_params").fetchone()[0]
    conn.execute("insert into market_params (version, params) values (?, ?)", [version, p.model_dump_json()])
    return version
