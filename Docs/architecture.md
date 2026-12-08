# Architecture

One process serves everything: a FastAPI backend under `/api`, and the built React app for every other path. Data lives in one DuckDB file.

```
Browser (React SPA)
   │  fetch /api/...
   ▼
FastAPI (backend/app/main.py)
   ├── customers/    list, detail, summary          ┐
   ├── pricing/      default price table, validation │  read and write
   ├── segments/     rules → SQL, overlap            │  DuckDB
   ├── clustering/   k-means/modes/prototypes, rules │  (customers, transfers,
   ├── experiments/  spec, power, runner, readout    │   prices, segments,
   ├── market/       behaviour engine, params        │   experiments,
   └── seed/         synthetic customers + history   ┘   market_params, meta)
```

## Data

- **Seed** (`app/seed`): Faker customers with a latent `price_sensitivity`, then 365 days of transfers from the behaviour engine at default prices. The same seed gives byte-identical data. The app seeds on first start if the database is empty.
- **Features** (`app/customers/features.py`): one SQL query turns customers and transfers into per-customer behaviour (frequency, recency, average amount, 90-day GP, tenure) as of any date. Segment rules and clustering read only these; the latent sensitivity is never exposed.

## Segments and clustering

- **Rules** (`app/segments/rules.py`): a flat AND list of (attribute, operator, value), compiled to SQL over the feature query with bound parameters only. Membership is always live.
- **Clustering** (`app/clustering`): on the attributes the user picks, k-means (numbers only), k-modes (categories only) or k-prototypes (both), on log-scaled numerics and categoricals, fitted on a sample and applied to everyone. Each cluster is described by a shallow decision tree, whose best leaf becomes a rule set; saving a cluster saves those rules, never a member list.

## Experiments

1. **Spec and validation** (`models.py`, `validation.py`): arms, variant price changes (an ordered list of rules: new price, ± amount or ± %, for all or chosen corridors; specs saved with the older `overrides` are read as rules), pre-registration; errors block launch, warnings don't.
2. **Power** (`power.py`): per-customer GP variance from history gives the shortest whole-week duration that detects the MDE.
3. **Runner** (`runner.py`): snapshot the segment union, stratified assignment, then simulate D days twice with the same seed: at each arm's price, and at the old price (the counterfactual).
4. **Readout** (`analysis.py`, `readout.py`): per-customer metrics, CUPED, winsorising for secondary metrics, bootstrap CIs, the verdict rule with the reasons that decided it, breakdowns and the ground truth. Stored as JSON with the market-params version; never recomputed.
5. **Validation** (`calibration.py`, `make validate`): hundreds of seeded runs per scenario, scored against the ground truth.

## Frontend

React 19 + TypeScript + Vite. Data fetching with TanStack Query (`src/api`), charts with Recharts, styling with Tailwind theme tokens. Pages use only `components/ui`, `lib/format.ts` (every number format) and the tokens in `index.css` and `lib/tokens.ts`; the style guide at `/ui` shows them all.

## Packaging

- `Dockerfile`: Node stage builds `frontend/dist`; the Python stage installs the backend with uv and serves both with uvicorn on `$PORT`.
- `render.yaml`: one Docker web service on Render's free tier.
- On start-up with no data, the app seeds `PRICING_N_CUSTOMERS` (default 50,000) customers from `PRICING_SEED` (default 42).

## Tests

- Backend: pytest, one test module per backend module (`backend/tests`), plus a slow Monte Carlo validation run by `make validate`.
- Frontend: Vitest and Testing Library next to the components and pages.
- End to end: Playwright (`frontend/e2e/hero.spec.ts`) drives segment → experiment → readout against a running app or the Docker image.
- CI runs the backend and frontend suites on every pull request.
