"""Run an experiment on the behaviour engine: snapshot, assign, simulate, and simulate the counterfactual.

The counterfactual is the same customers, same seed, at the old price (rel_change = 0). Because the engine
uses common random numbers, a control customer's simulated transfers equal their counterfactual exactly,
and a variant customer's difference from their counterfactual is the price effect alone (ground truth).
"""

from dataclasses import dataclass
from datetime import date, timedelta

import duckdb
import numpy as np
import pandas as pd

from app.customers.features import customer_features
from app.experiments.assignment import assign_arms
from app.experiments.models import CONTROL, ExperimentSpec
from app.experiments.power import PowerSuggestion, suggest_duration
from app.experiments.projection import season_factor
from app.experiments.validation import base_prices, resolve_prices
from app.market.engine import Population, simulate_days, simulate_totals
from app.market.params import MarketParams, get_market_params
from app.pricing.economics import gross_profit, total_cost_pct
from app.segments import store as segment_store
from app.segments.rules import Rule, member_ids

SIM_COLUMNS = ["customer_id", "arm", "date", "amount", "fee_eur", "fx_margin_bps", "gp_eur"]


@dataclass
class RunData:
    assignment: pd.DataFrame  # customer_id, arm, corridor_id, is_new
    sim: pd.DataFrame  # SIM_COLUMNS, at each arm's price
    counterfactual: pd.DataFrame  # SIM_COLUMNS, everyone at the control price
    churn: pd.DataFrame  # customer_id, churn_date: customers who churned during the run
    pre: pd.DataFrame  # customer_id, date, amount, revenue, gp_eur: history over the D days up to today
    sensitivity: pd.Series  # latent price sensitivity by customer_id (ground truth only)
    params: MarketParams
    params_version: int
    segment_member_total: int
    segments: dict[int, tuple[str, np.ndarray]]  # segment_id -> (name, member ids at launch)
    power: PowerSuggestion | None  # Task 14's suggestion for the assigned customers; None without an MDE
    active_days: pd.Series  # by customer_id: days active during the run (before churn; 0 if churned before it)
    annual_truth: dict[str, float]  # variant -> true 365-day GP effect per customer (decision 26)
    season_factor: float  # GP per active day in the test's dates last year vs the whole year (decision 31)
    rel_change: pd.Series  # by customer_id: relative change in total price at the median amount (decision 27)
    true_curve: list[tuple[float, float]]  # (x, relative GP change) with every price scaled by 1 + x (decision 28)
    true_curve_annual: list[tuple[float, float]]  # the same over TRUTH_DAYS from the test's start (decision 33)


CURVE_GRID = tuple(round(x / 100, 2) for x in range(-30, 31, 5))


TRUTH_DAYS = 365


def _customers(conn: duckdb.DuckDBPyConnection, ids: np.ndarray) -> pd.DataFrame:
    """Engine inputs for `ids`; corridor_rate is the mean over the whole corridor, as in the seed."""
    return conn.execute(
        """with c as (
               select *, avg(base_daily_rate) over (partition by corridor_id) as corridor_rate from customers
           )
           select customer_id, corridor_id, base_daily_rate, corridor_rate, amount_mu, amount_sigma,
                  price_sensitivity, signup_date, churned_on is not null as churned
           from c where customer_id in (select unnest($ids)) order by customer_id""",
        {"ids": ids.tolist()},
    ).df()


def _price_table(conn: duckdb.DuckDBPyConnection, spec: ExperimentSpec, corridors: set[str]) -> pd.DataFrame:
    """One row per (arm, corridor_id): fee_eur, fx_margin_bps, cost_fixed_eur, cost_bps."""
    base = base_prices(conn)
    costs = conn.execute("select corridor_id, cost_fixed_eur, cost_bps from prices").df()
    rows = [{"arm": CONTROL, **c.model_dump()} for c in base]
    for v in spec.variants:
        rows += [{"arm": v.name, **c.model_dump()} for c in resolve_prices(v, base, corridors)]
    return pd.DataFrame(rows).merge(costs, on="corridor_id")


def _priced(transfers: pd.DataFrame, cust: pd.DataFrame, prices: pd.DataFrame) -> pd.DataFrame:
    """Engine transfers with the arm, the price charged and GP. `cust` has customer_id, arm, price_arm."""
    t = transfers.merge(cust, on="customer_id", how="left")
    t = t.merge(prices, left_on=["price_arm", "corridor_id"], right_on=["arm", "corridor_id"], suffixes=("", "_p"))
    t["gp_eur"] = gross_profit(t["amount"], t["fee_eur"], t["fx_margin_bps"], t["cost_fixed_eur"], t["cost_bps"])
    t["date"] = t["date"].astype("datetime64[s]")
    return t.sort_values(["date", "customer_id"], kind="stable")[SIM_COLUMNS].reset_index(drop=True)


def run_experiment(conn: duckdb.DuckDBPyConnection, spec: ExperimentSpec) -> RunData:
    today: date = conn.execute("select today from meta").fetchone()[0]
    version, params = get_market_params(conn)

    # 1. Snapshot each segment's members and their de-duplicated union (decisions 12 and 15).
    segments: dict[int, tuple[str, np.ndarray]] = {}
    for sid in spec.segment_ids:
        seg = segment_store.get_segment(conn, sid, with_count=False)
        segments[sid] = (seg["name"], member_ids(conn, [Rule(**r) for r in seg["rules"]]))
    union = np.unique(np.concatenate([ids for _, ids in segments.values()]))

    # 2. Assign arms, stratified by corridor and new vs repeat.
    feats = customer_features(conn, today)
    feats = feats[feats.customer_id.isin(union)][["customer_id", "corridor_id", "is_new"]]
    arms = assign_arms(feats, spec.arm_shares(), spec.eligible_share, spec.seed)
    assignment = arms.merge(feats, on="customer_id")[["customer_id", "arm", "corridor_id", "is_new"]]

    # 3. Population from today's state; customers already churned stay churned.
    c = _customers(conn, assignment["customer_id"].to_numpy())
    c = c.merge(assignment[["customer_id", "arm"]], on="customer_id")
    pop = Population(
        customer_id=c["customer_id"].to_numpy(),
        base_daily_rate=c["base_daily_rate"].to_numpy(),
        corridor_rate=c["corridor_rate"].to_numpy(),
        amount_mu=c["amount_mu"].to_numpy(),
        amount_sigma=c["amount_sigma"].to_numpy(),
        sensitivity=c["price_sensitivity"].to_numpy(),
        active_from=pd.to_datetime(c["signup_date"]).to_numpy().astype("datetime64[D]"),
        churned=c["churned"].to_numpy(dtype=bool),
    )

    # 4. Relative change in each customer's all-in cost at their median amount.
    prices = _price_table(conn, spec, set(c["corridor_id"]))
    by_key = prices.set_index(["arm", "corridor_id"])
    new = by_key.loc[list(zip(c["arm"], c["corridor_id"]))]
    old = by_key.loc[list(zip([CONTROL] * len(c), c["corridor_id"]))]
    median_amount = np.exp(c["amount_mu"].to_numpy())
    new_pct = total_cost_pct(median_amount, new["fee_eur"].to_numpy(), new["fx_margin_bps"].to_numpy())
    old_pct = total_cost_pct(median_amount, old["fee_eur"].to_numpy(), old["fx_margin_bps"].to_numpy())
    rel_change = np.where(old_pct > 0, new_pct / np.where(old_pct > 0, old_pct, 1) - 1, 0.0)

    # 5–6. Simulate the run and its counterfactual with the same seed.
    start = today + timedelta(days=1)
    sim = simulate_days(pop, start, spec.duration_days, rel_change, params, np.random.default_rng(spec.seed))
    cf = simulate_days(pop, start, spec.duration_days, np.zeros(len(c)), params, np.random.default_rng(spec.seed))

    cust = c[["customer_id", "arm", "corridor_id"]]
    sim_df = _priced(sim.transfers, cust.assign(price_arm=cust["arm"]), prices)
    cf_df = _priced(cf.transfers, cust.assign(price_arm=CONTROL), prices)

    churned = ~np.isnat(sim.churn_date)
    churn = pd.DataFrame({"customer_id": pop.customer_id[churned], "churn_date": sim.churn_date[churned].astype("datetime64[s]")})

    # Days each customer was active in the run: from start (or signup) until churn, 0 if already churned.
    end = np.datetime64(start, "D") + np.timedelta64(spec.duration_days, "D")
    stop = np.where(np.isnat(sim.churn_date), end, sim.churn_date)
    begin = np.maximum(np.datetime64(start, "D"), pop.active_from)
    active = np.clip((stop - begin).astype(np.int64), 0, spec.duration_days)
    active = np.where(pop.churned, 0, active)

    annual_truth = _annual_truth(pop, rel_change, c["arm"].to_numpy(), new, old, params, start, spec)

    pre = conn.execute(
        """select customer_id, date, amount_eur as amount, revenue_eur as revenue, gp_eur from transfers
           where customer_id in (select unnest($ids)) and date > $today - $days::integer and date <= $today
           order by date, customer_id, transfer_id""",
        {"ids": pop.customer_id.tolist(), "today": today, "days": spec.duration_days},
    ).df()

    mde = spec.prereg.decision_rule.mde_rel
    power = (
        suggest_duration(conn, pop.customer_id, 1 + len(spec.variants), mde, spec.control_share) if mde else None
    )

    return RunData(
        assignment=assignment,
        sim=sim_df,
        counterfactual=cf_df,
        churn=churn,
        pre=pre,
        sensitivity=pd.Series(c["price_sensitivity"].to_numpy(), index=c["customer_id"].to_numpy(), name="price_sensitivity"),
        params=params,
        params_version=version,
        segment_member_total=len(union),
        segments={sid: (name, np.intersect1d(ids, pop.customer_id)) for sid, (name, ids) in segments.items()},
        power=power,
        active_days=pd.Series(active, index=pop.customer_id, name="active_days"),
        annual_truth=annual_truth,
        season_factor=season_factor(conn, pop.customer_id, start, spec.duration_days),
        rel_change=pd.Series(rel_change, index=pop.customer_id, name="rel_change"),
        true_curve=_true_curve(pop, old, params, start, spec, spec.duration_days),
        true_curve_annual=_true_curve(pop, old, params, start, spec, TRUTH_DAYS),
    )


def _true_curve(
    pop: Population, old: pd.DataFrame, params: MarketParams, start: date, spec: ExperimentSpec, days: int
) -> list[tuple[float, float]]:
    """GP of every customer in the experiment over `days` from the test's start with fee and FX margin both scaled
    by 1 + x, relative to x = 0, same seed: the test's days (decision 28) or a year (decision 33). Scaling both
    scales the total price by exactly 1 + x."""
    gp = {}
    for x in CURVE_GRID:
        t = simulate_totals(pop, start, days, np.full(len(pop.customer_id), x), params, np.random.default_rng(spec.seed))
        scaled = old.assign(fee_eur=old["fee_eur"] * (1 + x), fx_margin_bps=old["fx_margin_bps"] * (1 + x))
        gp[x] = float(_gp_totals(t, scaled).sum())
    base = gp[0.0]
    return [(x, gp[x] / base - 1 if base else 0.0) for x in CURVE_GRID]


def _gp_totals(t, price: pd.DataFrame) -> np.ndarray:
    """GP per customer from totals: each customer pays one price, so GP is linear in transfers and amount."""
    fixed = price["fee_eur"].to_numpy() - price["cost_fixed_eur"].to_numpy()
    bps = (price["fx_margin_bps"].to_numpy() - price["cost_bps"].to_numpy()) / 10_000
    return t.transfers * fixed + t.amount * bps


def _annual_truth(
    pop: Population,
    rel_change: np.ndarray,
    arms: np.ndarray,
    new: pd.DataFrame,
    old: pd.DataFrame,
    params: MarketParams,
    start: date,
    spec: ExperimentSpec,
) -> dict[str, float]:
    """Each variant's true 365-day GP effect per customer: its customers at its price minus at the old price,
    same seed, from totals only so memory stays O(customers) (decision 26)."""
    sim = simulate_totals(pop, start, TRUTH_DAYS, rel_change, params, np.random.default_rng(spec.seed))
    cf = simulate_totals(pop, start, TRUTH_DAYS, np.zeros(len(rel_change)), params, np.random.default_rng(spec.seed))
    diff = _gp_totals(sim, new) - _gp_totals(cf, old)
    return {v.name: float(diff[arms == v.name].mean()) if (arms == v.name).any() else 0.0 for v in spec.variants}
