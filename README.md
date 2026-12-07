# Pricing Lab

A working prototype of the tools a pricing team at a money-transfer company uses to decide prices: a synthetic customer base, segmentation (rules and clustering), and **pre-registered, simulated pricing experiments with an honest statistical readout**, including a ground truth the analysis can be checked against.

**Live demo:** https://pricing-prototype-z9i1.onrender.com (free hosting: the first visit after a quiet spell takes about a minute while it wakes up and rebuilds the data) · **Run it locally:** `make dev` (below)

![Experiment readout](Docs/screenshots/experiment-readout.jpg)

## The problem

Pricing a cross-border transfer means trading margin (fee plus FX margin) against how often customers send and whether they leave. Real price tests are slow, noisy and easy to misread: tests are underpowered, metrics are chosen after the fact, sub-group "wins" are noise, and before/after comparisons confuse seasonality with price. This prototype puts the whole loop in one place:

1. **See the base:** 50,000 customers on 12 corridors with a year of transfers.
2. **Find who to test:** rule-based segments, or clusters turned into rules.
3. **Design the test before running it:** hypothesis, primary metric, guardrails, minimum detectable effect, and a power calculation that suggests the duration.
4. **Run it** on a behaviour model that knows each customer's hidden price sensitivity.
5. **Read it honestly:** confidence intervals, a verdict from the pre-registered rule, exploratory cuts labelled as such, and the ground truth to check the estimate against.

New to experiments? The app's **Experiment guide** walks through these steps, explains every concept, and shows how to read each part of a result; every section of a readout has a "How to read this" button with the same explanations.

Background: [how money moves in a remittance business](Docs/Remittance%20Business%20-%20Money%20Flow%20and%20Economics.md), what each step costs and how the business earns; and [how the prototype compares with production practice](Docs/Pricing%20Experiments%20-%20Best%20Practice%20Assessment.md) for pricing experiments.

## Screens

| | |
|---|---|
| ![Customers](Docs/screenshots/customers.jpg) **Customers:** the base, filterable, with a detail page per customer. | ![Pricing](Docs/screenshots/pricing.jpg) **Pricing:** the default fee and FX margin per corridor, with gross profit at reference amounts; negative margins are blocked. |
| ![Segments](Docs/screenshots/segments.jpg) **Segments:** rule-based segments with live counts and an overlap view. | ![Clustering](Docs/screenshots/clustering.jpg) **Clustering:** pick the attributes (k-means, k-modes or k-prototypes to match), an elbow chart on request, a 2D map and each cluster proposed as rules. |
| ![Experiment setup](Docs/screenshots/experiment-setup.jpg) **Experiment setup:** segments, split, variant prices, pre-registration and a power-based duration. | ![Market model](Docs/screenshots/market-model.jpg) **Market model:** the behaviour model's settings, versioned, with what they imply. |

## How the behaviour model works

One model generates the 12-month history and simulates every experiment (`backend/app/market/engine.py`). For customer *i* on day *d*, with Δ the relative change in their all-in price (fee + FX margin) at their usual amount and *s* their hidden price sensitivity:

```
Δ'        = Δ                    if Δ > 0
          = loss_aversion × Δ    otherwise            (cuts move people less than rises)
rate      = history_weight × own send rate + (1 − history_weight) × corridor send rate
P(send)   = rate × noise × seasonality(d) × exp(−price_weight × s × Δ')
P(churn)  = baseline_churn_daily × exp(churn_weight × s × Δ')
amount    ~ LogNormal(the customer's own parameters)
seasonality(d) = weekday factor × payday factor (25th–1st) × December factor
```

Every random draw is taken in a fixed order that doesn't depend on price (common random numbers). Re-running the same customers with the same seed at the old price therefore replays the same luck. The difference between the two runs is the price effect alone: the **ground truth** of every experiment.

## Experiment methodology

- **Who:** the union of the chosen segments, each customer counted once and frozen at launch; optionally only a share of it is eligible.
- **Assignment:** customer-level randomisation, stratified by corridor and new vs repeat customers, one control plus 1–3 variants.
- **Power:** the duration (whole weeks, 7–84 days) is the shortest at which the smallest arm can detect the MDE at 80% power and α = 0.05 (split across the variants, 0.05/k), from the segment's own history. It plans with CUPED: the variance shrinks by ρ², where ρ is how well one window of a customer's history predicts the next, and the form shows the duration without CUPED next to it. Picking less shows an "Underpowered" warning.
- **Primary metric:** gross profit per eligible customer, estimated with **CUPED** (pre-period GP as the covariate). It is *not* winsorised: the validation below showed that clipping the largest transfers biases price effects toward zero.
- **Secondary metrics:** transfers per customer per 30 days, churn rate, volume and revenue per customer; winsorised at the 99.5th percentile (churn is 0/1 and isn't).
- **Intervals:** percentile bootstrap, each arm resampled independently; 95% with one variant, 1 − 0.05/k with k variants (Bonferroni), so the chance of any false verdict stays at 5%. Exploratory breakdowns stay at 95%.
- **Verdict**, from the pre-registered rule, in order:
  - **Stop:** GP is clearly down, or a pre-registered guardrail is clearly breached.
  - **Scale:** GP is clearly up by at least the MDE, and every pre-registered guardrail is shown to stay within its limit (non-inferiority: the harmful end of its interval is inside the limit).
  - **Hold:** the effect is clearly smaller than the MDE either way.
  - **Unclear:** anything else.
  
  The readout opens with each variant's verdict and the test that decided it, e.g. "Churn rose by +2.7 pp, past the +0.5 pp limit", next to its GP change and 12-month range; the trust checks and the planning record fold beneath it.
- **Trust checks:** every readout opens with a sample ratio check (customers per arm against the planned split, chi-squared, failing below p = 0.001) and a pre-period balance check. A failed split check shows a warning and marks the verdict untrusted.
- **12-month GP impact:** projected from the test data only and scaled to every customer in the segments, as a range between two churn scenarios: the test's churn rates last all year, or the variant's difference fades over three months. GP per day is adjusted for each customer's GP before the test (CUPED), so a chance head start in one arm isn't multiplied over the year, and has December's boost removed using last year's history. The range is wide on purpose: a short test can't see that price-sensitive customers leave first, so survivors churn less than the test shows.
- **Price response** (exploratory): each variant's price change (the average change in its customers' total price) and elasticity of transfers with a CI; with two or more variants, a quadratic GP curve through control and the variants with the best price and a bootstrap CI, shown only inside the tested range. The ground truth adds the true curve over the test's days and a second one over 12 months, each with its true best price: customers a price rise drives away keep costing GP after the test, so the 12-month best is often lower.
- **Also on the readout:** daily charts; per-corridor and per-segment breakdowns, marked **exploratory**; a before/after panel, marked **secondary**; and the ground truth behind a toggle.

## Engine validation

Unit tests check single runs; `make validate` checks the analysis **across hundreds of runs** against the simulator's ground truth (5,000 customers, 28 days, 50/50). Full report: [Docs/engine-validation.md](Docs/engine-validation.md).

| Check | Result | Pass band |
|---|---|---|
| A/A false positives (CI excludes 0 with no real effect) | 3.5% | 2–9% |
| Coverage of the 95% CI, +15 bps / −15 bps | 98.0% / 97.0% | 91–98.5% |
| Detection of a +15 bps change vs power predicted with CUPED | 34.5% vs 40.2% | within ±10 pp |
| Bias of the GP estimate, +15 bps | −0.4 SE | below 3 SE |
| CI narrowing from CUPED | about 23% | at least 15% |
| 12-month range covers the true 12-month effect, +15 bps / −15 bps | 100% / 98.0% | at least 85% |

The first validation run caught a real problem: winsorising GP understated price effects by about 20% (−5.8 SE). The method was changed; the report keeps the comparison. A later run caught another: a single constant-churn 12-month projection covered the truth in only 56% of +15 bps runs, overstating the loss about 3×, because price-sensitive customers leave first. The readout now shows a range between two churn scenarios. Later still, a chance head start in one arm (Low Germany Experiment 3) showed that the projection should use CUPED too: its intervals are now 12–21% narrower at the same coverage.

## How it was built with AI

The product was specified by a human and built with Claude Code in 26 reviewed pull requests, almost all one per task. Every decision is written down:

- [PRD](Docs/Pricing%20Prototype%20-%20PRD.md) and the [decision log](Docs/Pricing%20Prototype%20-%20Decision%20Log.md): what to build and why (the spec).
- [Implementation plan](Docs/superpowers/plans/2026-12-03-pricing-prototype.md): every task, with its tests, interfaces and review focus.
- [Build decisions](Docs/build-decisions.md): every choice made while building that the spec and plan didn't settle, with who made it and what it costs if wrong.
- [Progress log](Docs/PROGRESS.md): what each task built, its test results and its deviations.
- [CLAUDE.md](CLAUDE.md): the working rules for the AI (commands, conventions, one branch and one PR per task).
- [Architecture](Docs/architecture.md): how the pieces fit.

## Run it locally

Needs [uv](https://docs.astral.sh/uv/) (Python 3.12) and Node 22.22 or later.

```bash
make install   # backend and frontend dependencies
make dev       # backend on :8000, frontend on :5173 → http://localhost:5173
```

The first start builds the database (50,000 customers, seed 42, a few seconds). Other commands:

| Command | What it does |
|---|---|
| `make test` | Backend (pytest) and frontend (Vitest) tests |
| `make validate` | Monte Carlo engine validation (about 2 minutes); rewrites `Docs/engine-validation.*` |
| `make seed` | Rebuild the database |
| `make docker` | Build the image and run it on http://localhost:8000 |
| `make e2e` | Playwright hero test against http://localhost:8000 |

## Deploy

The [Dockerfile](Dockerfile) builds one image: the React app, served by the FastAPI backend. [render.yaml](render.yaml) deploys it to Render's free tier (Dashboard → New → Blueprint → this repository). The database is built on start-up from `PRICING_SEED` (default 42) with `PRICING_N_CUSTOMERS` customers (default 50,000, which peaks at about 400 MB of the free tier's 512 MB). Free instances sleep when idle and rebuild the data when they wake, so the first visit after a while takes about a minute; set `PRICING_N_CUSTOMERS=20000` to make that faster.

## Stack

FastAPI, DuckDB, pandas, NumPy, SciPy, scikit-learn and kmodes on the backend; React 19, TypeScript, Vite, TanStack Query, Recharts and Tailwind on the frontend; pytest, Vitest and Playwright for tests; Docker and Render to ship.
