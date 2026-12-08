"""Monte Carlo validation of the analysis against the simulator's ground truth.

Runs the same experiment many times with different seeds (assignment and simulation noise both vary, the
customer base stays fixed) and scores the readout's GP estimate against the true effect from the
counterfactual: false positives in A/A, CI coverage, bias, detection rate vs the power calculator, and how
much CUPED narrows the CI.

CLI: uv run python -m app.experiments.calibration   (writes Docs/engine-validation.md and .json)
"""

import argparse
import json
import subprocess
import tempfile
import time
from pathlib import Path

import duckdb
import numpy as np
from pydantic import BaseModel

from app.db import connect
from app.experiments.analysis import Verdict, bootstrap_diff, cuped, per_customer_metrics, verdict, winsorize
from app.experiments.models import CONTROL, DecisionRule, ExperimentSpec, PriceChange, Variant
from app.experiments.power import cuped_rho, power_at
from app.experiments.projection import project_annual
from app.experiments.runner import run_experiment
from app.market.params import get_market_params
from app.segments.rules import Rule
from app.segments.store import create_segment
from app.seed.pipeline import seed_database

REPO = Path(__file__).resolve().parents[3]
DEFAULT_MD = REPO / "Docs" / "engine-validation.md"
DEFAULT_JSON = REPO / "Docs" / "engine-validation.json"
N_CUSTOMERS = 5_000
DB_SEED = 42
FIRST_SEED = 1000


class Scenario(BaseModel):
    name: str
    variant: Variant
    duration_days: int
    mde_rel: float
    runs: int = 200


SCENARIOS = [
    Scenario(name="A/A", variant=Variant(name="B", share=0.5), duration_days=28, mde_rel=0.03, runs=200),
    Scenario(
        name="Increase",
        variant=Variant(name="B", share=0.5, changes=[PriceChange(field="fx", method="add", value=15)]),
        duration_days=28,
        mde_rel=0.03,
        runs=200,
    ),
    Scenario(
        name="Cut",
        variant=Variant(name="B", share=0.5, changes=[PriceChange(field="fx", method="add", value=-15)]),
        duration_days=28,
        mde_rel=0.03,
        runs=100,
    ),
]


class RunRow(BaseModel):
    seed: int
    estimate: float  # CUPED GP per customer (as the readout), variant − control
    ci_low: float
    ci_high: float
    true_effect: float  # variant sim − counterfactual GP per customer, same customers
    true_transfer_effect: float  # the same, in transfers per customer
    verdict: Verdict
    ci_width_cuped: float
    ci_width_raw: float  # the same GP without CUPED
    estimate_winsorised: float  # CUPED on GP winsorised at 99.5% (the method D69 dropped), for comparison
    n_per_arm: int  # the smaller arm
    sd_control: float  # sd of control GP per customer (no CUPED)
    annual_estimate: float  # 12-month projection, churn change lasting, variant − control per customer (decision 25)
    annual_ci_low: float
    annual_ci_high: float
    annual_fading_estimate: float  # the same with the churn difference fading over 3 months (decision 31)
    annual_fading_ci_low: float
    annual_fading_ci_high: float
    annual_truth: float  # the same customers simulated for 365 days, variant − old price (decision 26)


class Summary(BaseModel):
    runs: int
    false_positive_rate: float | None  # A/A only: CI excludes 0
    coverage: float
    detection_rate: float | None  # not A/A: CI excludes 0 in the true direction
    predicted_power: float | None  # with the CUPED sd, sd × √(1 − ρ²) (decision 24)
    predicted_power_plain: float | None  # with the plain sd, for comparison
    rho: float  # cuped_rho of the scenario's customers over its duration, from history
    annual_coverage: float  # share of runs whose lasting-churn 12-month CI contains the true 12-month effect
    annual_range_coverage: float  # the same for the range spanned by both scenarios' CIs (decision 31)
    annual_between: float  # share of runs whose truth lies between the two scenarios' point estimates
    mean_annual_fading: float
    mean_annual_estimate: float
    mean_annual_truth: float
    mean_true_effect: float
    mean_true_transfer_effect: float
    bias: float
    bias_in_se: float
    bias_winsorised: float
    bias_winsorised_in_se: float
    cuped_width_reduction: float
    verdict_mix: dict[str, int]


class ScenarioResult(BaseModel):
    scenario: Scenario
    first_seed: int
    n_boot: int
    n_customers: int
    params_version: int
    rows: list[RunRow]
    summary: Summary


def calibration_db(conn: duckdb.DuckDBPyConnection, n_customers: int = N_CUSTOMERS, seed: int = DB_SEED) -> int:
    """Seed the database and add one segment matching every customer. Returns the segment id."""
    seed_database(conn, n_customers=n_customers, seed=seed)
    return create_segment(conn, "Everyone", [Rule(attribute="age", op="gte", value=0)])["segment_id"]


def _is_aa(s: Scenario) -> bool:
    return not s.variant.changes


def _one_run(conn: duckdb.DuckDBPyConnection, s: Scenario, segment_id: int, seed: int, n_boot: int) -> RunRow:
    spec = ExperimentSpec(
        name=s.name,
        segment_ids=[segment_id],
        control_share=1 - s.variant.share,
        variants=[s.variant],
        duration_days=s.duration_days,
        seed=seed,
    )
    run = run_experiment(conn, spec)
    m = per_customer_metrics(run.assignment, run.sim, run.churn, run.pre, s.duration_days)
    m = m.merge(run.active_days.rename_axis("customer_id").reset_index(), on="customer_id", how="left")
    pair = m[m["arm"].isin([CONTROL, s.variant.name])]
    projection = project_annual(pair, s.variant.name, s.duration_days, n_boot=n_boot, seed=seed + 4, season=run.season_factor)
    annual, fading = projection.per_customer, projection.per_customer_fading
    t = (pair["arm"] == s.variant.name).to_numpy()

    gp = pair["gp"].to_numpy(dtype=float)
    adj = cuped(gp, pair["gp_pre"].to_numpy(dtype=float))
    est = bootstrap_diff(adj[t], adj[~t], n_boot=n_boot, seed=seed)
    raw = bootstrap_diff(gp[t], gp[~t], n_boot=n_boot, seed=seed + 1)
    wins = cuped(winsorize(gp), winsorize(pair["gp_pre"].to_numpy()))
    send_y = winsorize(pair["send_rate"].to_numpy())
    send = bootstrap_diff(send_y[t], send_y[~t], n_boot=n_boot, seed=seed + 2)
    churn_y = pair["churned"].to_numpy(dtype=float)
    churn = bootstrap_diff(churn_y[t], churn_y[~t], n_boot=n_boot, seed=seed + 3)
    baseline = float(pair.loc[~t, "gp"].mean())

    ids = pair.loc[t, "customer_id"]
    sim_v = run.sim[run.sim["customer_id"].isin(ids)]
    cf_v = run.counterfactual[run.counterfactual["customer_id"].isin(ids)]
    n_t = len(ids)

    return RunRow(
        seed=seed,
        estimate=est.diff,
        ci_low=est.ci_low,
        ci_high=est.ci_high,
        true_effect=float((sim_v["gp_eur"].sum() - cf_v["gp_eur"].sum()) / n_t),
        true_transfer_effect=float((len(sim_v) - len(cf_v)) / n_t),
        verdict=verdict(est, churn, send, DecisionRule(mde_rel=s.mde_rel), baseline),
        ci_width_cuped=est.ci_high - est.ci_low,
        ci_width_raw=raw.ci_high - raw.ci_low,
        estimate_winsorised=float(np.mean(wins[t]) - np.mean(wins[~t])),
        n_per_arm=int(min(t.sum(), (~t).sum())),
        sd_control=float(gp[~t].std(ddof=1)),
        annual_estimate=annual.diff,
        annual_ci_low=annual.ci_low,
        annual_ci_high=annual.ci_high,
        annual_fading_estimate=fading.diff,
        annual_fading_ci_low=fading.ci_low,
        annual_fading_ci_high=fading.ci_high,
        annual_truth=run.annual_truth[s.variant.name],
    )


def _summary(s: Scenario, rows: list[RunRow], rho: float) -> Summary:
    est = np.array([r.estimate for r in rows])
    truth = np.array([r.true_effect for r in rows])
    lo = np.array([r.ci_low for r in rows])
    hi = np.array([r.ci_high for r in rows])
    def bias_and_se(e: np.ndarray) -> tuple[float, float]:
        se = e.std(ddof=1) / np.sqrt(len(e)) if len(e) > 1 else 0.0
        return float(e.mean()), float(e.mean() / se) if se > 0 else 0.0

    bias, bias_se = bias_and_se(est - truth)
    bias_w, bias_w_se = bias_and_se(np.array([r.estimate_winsorised for r in rows]) - truth)
    mean_truth = float(truth.mean())
    aa = _is_aa(s)
    if aa:
        detection, predicted, predicted_plain = None, None, None
    else:
        detection = float(np.mean(lo > 0) if mean_truth > 0 else np.mean(hi < 0))
        n = int(np.mean([r.n_per_arm for r in rows]))
        sd = float(np.mean([r.sd_control for r in rows]))
        predicted = power_at(n, sd * float(np.sqrt(max(0.0, 1 - rho**2))), mean_truth)
        predicted_plain = power_at(n, sd, mean_truth)
    ratio = [r.ci_width_cuped / r.ci_width_raw for r in rows if r.ci_width_raw > 0]
    mix = {v: 0 for v in ("scale", "hold", "stop", "unclear")}
    for r in rows:
        mix[r.verdict] += 1
    return Summary(
        runs=len(rows),
        false_positive_rate=float(np.mean((lo > 0) | (hi < 0))) if aa else None,
        coverage=float(np.mean((lo <= truth) & (truth <= hi))),
        detection_rate=detection,
        predicted_power=predicted,
        predicted_power_plain=predicted_plain,
        rho=rho,
        annual_coverage=float(np.mean([r.annual_ci_low <= r.annual_truth <= r.annual_ci_high for r in rows])),
        annual_range_coverage=float(
            np.mean([min(r.annual_ci_low, r.annual_fading_ci_low) <= r.annual_truth <= max(r.annual_ci_high, r.annual_fading_ci_high) for r in rows])
        ),
        annual_between=float(
            np.mean([min(r.annual_estimate, r.annual_fading_estimate) <= r.annual_truth <= max(r.annual_estimate, r.annual_fading_estimate) for r in rows])
        ),
        mean_annual_fading=float(np.mean([r.annual_fading_estimate for r in rows])),
        mean_annual_estimate=float(np.mean([r.annual_estimate for r in rows])),
        mean_annual_truth=float(np.mean([r.annual_truth for r in rows])),
        mean_true_effect=mean_truth,
        mean_true_transfer_effect=float(np.mean([r.true_transfer_effect for r in rows])),
        bias=bias,
        bias_in_se=bias_se,
        bias_winsorised=bias_w,
        bias_winsorised_in_se=bias_w_se,
        cuped_width_reduction=float(1 - np.median(ratio)) if ratio else 0.0,
        verdict_mix=mix,
    )


def run_scenario(
    conn: duckdb.DuckDBPyConnection, scenario: Scenario, runs: int, first_seed: int = FIRST_SEED, n_boot: int = 1000
) -> ScenarioResult:
    segment_id = conn.execute("select min(segment_id) from segments").fetchone()[0]
    rows = [_one_run(conn, scenario, segment_id, first_seed + i, n_boot) for i in range(runs)]
    ids = np.array([r[0] for r in conn.execute("select customer_id from customers order by 1").fetchall()])
    rho = cuped_rho(conn, ids, scenario.duration_days)
    return ScenarioResult(
        scenario=scenario,
        first_seed=first_seed,
        n_boot=n_boot,
        n_customers=conn.execute("select n_customers from meta").fetchone()[0],
        params_version=get_market_params(conn)[0],
        rows=rows,
        summary=_summary(scenario, rows, rho),
    )


# --- Pass bands (plan, Task 16b). Each returns failure messages; empty means the scenario passed. ---


def band_failures(results: list[ScenarioResult]) -> list[str]:
    by_name = {r.scenario.name: r.summary for r in results}
    out: list[str] = []
    aa, up, cut = by_name.get("A/A"), by_name.get("Increase"), by_name.get("Cut")
    if aa:
        if not 0.02 <= aa.false_positive_rate <= 0.09:
            out.append(f"A/A: false positives {aa.false_positive_rate:.1%}, band 2–9%")
        if aa.verdict_mix["scale"] > 0.05 * aa.runs:
            out.append(f"A/A: 'scale' in {aa.verdict_mix['scale']} of {aa.runs} runs, band ≤ 5%")
    for name, s in (("Increase", up), ("Cut", cut)):
        if s and not 0.91 <= s.coverage <= 0.985:
            out.append(f"{name}: coverage {s.coverage:.1%}, band 91–98.5%")
        if s and s.annual_range_coverage < 0.85:
            out.append(f"{name}: 12-month range covers the truth in {s.annual_range_coverage:.1%} of runs, band ≥ 85%")
    if up:
        if abs(up.bias_in_se) >= 3:
            out.append(f"Increase: bias {up.bias_in_se:+.1f} SE, band |bias| < 3 SE")
        if abs(up.detection_rate - up.predicted_power) > 0.10:
            out.append(f"Increase: detection {up.detection_rate:.1%} vs predicted power {up.predicted_power:.1%}, band ±10 pp")
        if up.cuped_width_reduction < 0.15:
            out.append(f"Increase: CUPED narrows the CI by {up.cuped_width_reduction:.1%}, band ≥ 15%")
    if up and cut and abs(cut.mean_true_transfer_effect) >= abs(up.mean_true_transfer_effect):
        out.append(
            f"Cut: true effect on transfers {cut.mean_true_transfer_effect:+.3f} is not smaller than Increase's "
            f"{up.mean_true_transfer_effect:+.3f} (loss aversion)"
        )
    return out


# --- Report ---


def _git_sha() -> str:
    try:
        return subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=REPO, capture_output=True, text=True, check=True).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return "unknown"


def _pct(x: float | None) -> str:
    return "–" if x is None else f"{x:.1%}"


def write_report(results: list[ScenarioResult], path_md: Path, path_json: Path) -> None:
    sha = _git_sha()
    first = results[0]
    failures = band_failures(results)
    lines = [
        "# Engine validation",
        "",
        "Generated by `make validate` (`app/experiments/calibration.py`). Do not edit by hand.",
        "",
        f"- Git SHA `{sha}`; {first.n_customers:,} customers seeded with seed {DB_SEED}; market params version {first.params_version}.",
        "- One segment with every customer, eligible share 100%, 50/50 split. Each run uses experiment seed "
        f"`first_seed + i` from {first.first_seed}; bootstrap {first.n_boot} resamples.",
        "- Truth is each run's variant simulation minus its counterfactual (same customers, same luck, old price).",
        "- GP is estimated as the readout does: CUPED on raw GP, not winsorised (build decision D69). The 'Bias if GP "
        "were winsorised' column keeps the dropped method for comparison: clipping the largest transfers biased "
        "price effects toward zero.",
        "- Predicted power plans with the CUPED sd, sd × √(1 − ρ²), where ρ is how well a window of history predicts "
        "the next one (decision 24): "
        + "; ".join(f"{r.scenario.name} ρ = {r.summary.rho:.2f}" for r in results)
        + ". The plain prediction is shown for comparison.",
        "",
        "| Scenario | Runs | Days | False positives | Coverage | Detection | Predicted power (with CUPED) | Predicted power (plain) | Bias (SE) | Bias if GP were winsorised (SE) | CUPED CI narrower | True GP effect / customer | True transfer effect / customer | 12-month range covers truth | Truth between the two scenarios | 12-month effect / customer: lasting, fading, true | Verdicts (scale/hold/stop/unclear) |",
        "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|",
    ]
    for r in results:
        s = r.summary
        mix = "/".join(str(s.verdict_mix[k]) for k in ("scale", "hold", "stop", "unclear"))
        lines.append(
            f"| {r.scenario.name} | {s.runs} | {r.scenario.duration_days} | {_pct(s.false_positive_rate)} | {_pct(s.coverage)} | "
            f"{_pct(s.detection_rate)} | {_pct(s.predicted_power)} | {_pct(s.predicted_power_plain)} | {s.bias:+.3f} ({s.bias_in_se:+.1f}) | {s.bias_winsorised:+.3f} ({s.bias_winsorised_in_se:+.1f}) | "
            f"{_pct(s.cuped_width_reduction)} | €{s.mean_true_effect:+.3f} | {s.mean_true_transfer_effect:+.3f} | {_pct(s.annual_range_coverage)} | {_pct(s.annual_between)} | €{s.mean_annual_estimate:+.2f}, €{s.mean_annual_fading:+.2f}, €{s.mean_annual_truth:+.2f} | {mix} |"
        )
    lines += [
        "",
        "## Pass bands",
        "",
        "- A/A: false positives 2–9%; 'scale' in no more than 5% of runs.",
        "- Increase (+15 bps): coverage 91–98.5%; |bias| < 3 SE; detection within ±10 pp of the power predicted with CUPED (ρ from history, decision 24); CUPED CI at least 15% narrower.",
        "- Cut (−15 bps): coverage 91–98.5%; smaller true effect on transfers than Increase (loss aversion).",
        "- Increase and Cut: the 12-month range (both churn scenarios' CIs) covers the true 12-month effect in at least "
        "85% of runs (decisions 29 and 31). A single constant-churn projection covered it in only 56% of Increase runs: "
        "price-sensitive customers leave first, so survivors churn less than the test shows (build decision D98).",
        "",
        "**Result:** "
        + ("all scenarios within their bands." if not failures else "outside the band (each is explained below unless marked *unexplained*):"),
        *[f"- {f}" + ("" if f not in unexplained_failures(failures) else " (*unexplained*)") for f in failures],
        "",
        "## Known deviations",
        "",
        *([f"- {KNOWN_DEVIATIONS[k]}" for k in KNOWN_DEVIATIONS if any(f.startswith(k) for f in failures)] or ["None."]),
        "",
    ]
    Path(path_md).write_text("\n".join(lines))
    payload = {
        "git_sha": sha,
        "db_seed": DB_SEED,
        "n_customers": first.n_customers,
        "params_version": first.params_version,
        "band_failures": failures,
        "unexplained_failures": unexplained_failures(failures),
        "scenarios": [r.model_dump(mode="json") for r in results],
    }
    Path(path_json).write_text(json.dumps(payload, indent=1) + "\n")


# A band miss whose cause is a deliberate method or model choice (not a bug), keyed by the start of its
# band_failures message. `make validate` passes when every miss is listed here.
KNOWN_DEVIATIONS: dict[str, str] = {}


def unexplained_failures(failures: list[str]) -> list[str]:
    """Band misses that have no entry in KNOWN_DEVIATIONS."""
    return [f for f in failures if not any(f.startswith(k) for k in KNOWN_DEVIATIONS)]


def main() -> None:
    parser = argparse.ArgumentParser(description="Monte Carlo validation of the experiment analysis.")
    parser.add_argument("--customers", type=int, default=N_CUSTOMERS)
    parser.add_argument("--n-boot", type=int, default=1000)
    parser.add_argument("--md", default=str(DEFAULT_MD))
    parser.add_argument("--json", default=str(DEFAULT_JSON))
    args = parser.parse_args()

    started = time.perf_counter()
    with tempfile.TemporaryDirectory() as tmp:
        conn = connect(str(Path(tmp) / "calibration.duckdb"))
        calibration_db(conn, n_customers=args.customers)
        results = []
        for s in SCENARIOS:
            t = time.perf_counter()
            results.append(run_scenario(conn, s, runs=s.runs, n_boot=args.n_boot))
            print(f"{s.name}: {s.runs} runs in {time.perf_counter() - t:.0f} s")
        conn.close()
    write_report(results, Path(args.md), Path(args.json))
    failures = band_failures(results)
    unexplained = unexplained_failures(failures)
    print(f"Wrote {args.md} and {args.json} in {time.perf_counter() - started:.0f} s.")
    print("All scenarios within their bands." if not failures else "Outside the band:\n  " + "\n  ".join(failures))
    if unexplained:
        raise SystemExit(f"{len(unexplained)} band miss(es) without a known deviation.")


if __name__ == "__main__":
    main()
