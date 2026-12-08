# Progress log

One entry per task, newest last. See the team workflow at the top of `Docs/superpowers/plans/2026-12-03-pricing-prototype.md`.

## Task 0: Local tools and accounts (2026-12-03)

- **Branch / PR:** none. Task 0 pushes the first commit straight to `main`.
- **Installed:**
  - uv 0.13.12 (`~/.local/bin`);
  - Python 3.12.16 through uv (the system Python 3.9.6 is untouched);
  - Node v26.14.0 and npm 11.21.3, already present;
  - git 2.50.1 (Apple Git-155);
  - GitHub CLI 2.106.0 through Homebrew (`/opt/homebrew/bin`), signed in as `igor-tregub` over HTTPS;
  - git identity set to the GitHub noreply email.
- **Deviation:** the plan said to install `gh` from the `.pkg`; Homebrew was installed and used instead. Its PATH line is in `~/.zprofile`.
- **DuckDB CLI** (optional step 8): 2.0.1, in `~/.duckdb/cli`, linked from `~/.local/bin/duckdb`.
- **Part B** (Docker Desktop, Render, making the repo public, branch protection) waits until Task 22.
- **Open issues:** none.
- **Next:** Task 1, Repository scaffold. First step: `git switch -c task-01-scaffold` from an up-to-date `main`.

## Task 1: Repository scaffold (2026-12-03)

- **Branch / PR:** `task-01-scaffold`, https://github.com/igor-tregub/pricing-prototype/pull/1
- **Built:**
  - FastAPI backend: `create_app(db_path)`, `/api/health`, `db.connect`, an empty `SCHEMA_DDL` and a `get_conn` dependency; uv project with every slice-1–4 Python dependency.
  - Vite + React + TypeScript frontend with Tailwind 4, react-router, react-query, Recharts, @upsetjs/react, lucide-react, @fontsource, and Vitest + Testing Library. Vite proxies `/api` to :8000.
  - `Makefile` (`install`, `dev`, `test`, `seed`), a `CI` workflow with `backend` and `frontend` jobs, and `CLAUDE.md`.
- **Tests:** backend 1/1 passed (`uv run pytest -q`); frontend: no tests yet (`vitest --passWithNoTests`), `npm run build` passes. `make dev` served `/api/health` through the Vite proxy.
- **Deviations:**
  - Current package majors need Node ≥ 22.22, so CI uses Node 24 instead of Node 20. React 19 and react-router v8 instead of React 18 and v6. The plan's Tech Stack and Task 1 step 5a were updated to match.
  - `.gitignore` now ignores `*.duckdb` anywhere (the root-anchored `data/*.duckdb` missed `backend/data/`), plus `__pycache__/` and `.pytest_cache/`.
  - `make seed` is wired to `python -m app.seed`, which only exists from Task 5.
- **Open issues:** pytest shows one deprecation warning: Starlette asks for `httpx2` instead of `httpx` in its test client. I kept `httpx`; switching to a package I couldn't verify needs your call.
- **Next:** Task 1b, Design system foundations. First step: `git switch -c task-01b-design-system` from an up-to-date `main`.

## Task 1b: Design system foundations (2026-12-03)

- **Branch / PR:** `task-01b-design-system`, https://github.com/igor-tregub/pricing-prototype/pull/2
- **Built:**
  - Tailwind 4 `@theme` tokens (colours, type scale, radii) in `src/index.css`; self-hosted Inter and JetBrains Mono; tabular numbers everywhere.
  - `lib/tokens.ts` (`ARM_COLORS`, `SEGMENT_COLORS`, `VERDICT_STYLES` with lucide icons) and `lib/format.ts` (bps, money, effect, interval, pct, pp, count, compactMoney; U+2212 minus; no sign on values that round to zero).
  - `components/ui`: Button, Field, Select, Badge, Alert, Card, PageHeader, Tabs. `pages/StyleGuide.tsx` shows every token and state; `App.tsx` renders it until Task 8 adds `/ui`.
- **Tests:** frontend 17/17 passed (11 format, 6 UI); `npm run build` passes; backend 1/1. StyleGuide checked by eye against canvas boards 1–3, no console errors.
- **Deviations:**
  - Extra tokens the canvas uses but the token table didn't list: `line-strong` (#CBD5E1 control borders), `muted` (#F1F5F9), `danger`/`danger-hover` (#B91C1C/#991B1B buttons and invalid fields), alert border and text colours, and a 13 px `text-control` size for labels and small buttons.
  - The barrel file is `components/ui/index.ts` (no JSX), not `index.tsx`.
- **Open issues:** none.
- **Next:** Task 2, Corridors, economics and price validation. First step: `git switch -c task-02-pricing-economics` from an up-to-date `main`.

## Task 2: Corridors, economics and price validation (2026-12-03)

- **Branch / PR:** `task-02-pricing-economics`, https://github.com/igor-tregub/pricing-prototype/pull/3
- **Built:**
  - `app/pricing/corridors.py`: the 12 corridors from the plan (`Corridor`, `CORRIDORS`, `CORRIDORS_BY_ID`).
  - `app/pricing/economics.py`: `gross_profit` and `total_cost_pct`, both working on scalars or numpy arrays.
  - `app/pricing/validation.py`: `PriceCell`, `ValidationIssue`, `REFERENCE_AMOUNTS`, and `validate_prices`, which checks bounds, unknown and duplicate corridors, and negative margin at €50/200/1,000/5,000.
- **Tests:** backend 11/11 passed (10 pricing + health): `uv run pytest -q`.
- **Deviations:**
  - The negative-margin issue uses `field="margin"`, because fee and FX together cause it. It names the smallest losing amount (e.g. "negative margin at €50").
  - Margin isn't checked when a bound already failed, which keeps the plan's `{"fee_eur"}` test exact.
  - Three extra tests: vectorised GP, corridor ids, upper bounds and a margin loss that appears only at large amounts.
- **Open issues:** none.
- **Next:** Task 3, Market params and behaviour engine. First step: `git switch -c task-03-market-engine` from an up-to-date `main`.

## Task 3: Market params and behaviour engine (2026-12-03)

- **Branch / PR:** `task-03-market-engine`, https://github.com/igor-tregub/pricing-prototype/pull/4
- **Built:**
  - `app/market/params.py`: `MarketParams` (frozen, with bounds and a description per field).
  - `app/market/engine.py`: `Population`, `SimResult`, `seasonality`, `effective_change` and `simulate_days`, with the exact model in the module docstring.
  - Behaviour: churn is checked before sending and is absorbing; nobody acts before signup; customers who start churned never act.
  - Random draws come in a fixed order that doesn't depend on price, so runs share common random numbers.
- **Tests:** backend 20/20 passed (9 engine); the engine tests take about 0.7 s.
- **Deviations:**
  - The plan's churn test counted churned customers with `np.isfinite(churn_date.astype(float))`, which counts NaT as finite. The tests use `~np.isnat(...)` instead.
  - The engine loops over days and is vectorised over customers, rather than building one customers × days matrix. That keeps memory flat for 50k × 365 history, and the per-day draw order keeps common random numbers intact.
  - `churn_date` only records churn that happens during the run; customers who start churned keep NaT.
  - Extra tests: seasonality factors, loss-averse `effective_change`, rounding and clipping of amounts, and common random numbers (a price rise only removes transfers, never adds or changes them). The expected-rate test accounts for churn survival, with a 2% tolerance instead of 3%.
- **Open issues:** none.
- **Next:** Task 4, Customer generator. First step: `git switch -c task-04-customers` from an up-to-date `main`.

## Task 4: Customer generator (2026-12-03)

- **Branch / PR:** `task-04-customers`, https://github.com/igor-tregub/pricing-prototype/pull/5
- **Built:**
  - `app/seed/customers.py`: `generate_customers(n, today, rng)` produces the plan's 15 columns.
  - Names and addresses come from Faker in the send country's locale. Emails are ASCII, made from the name plus the id.
  - Each customer gets a hidden price sensitivity from income, typical amount, corridor competitiveness and send frequency, plus noise.
  - 50k customers take about 2 s.
- **Tests:** backend 30/30 passed (10 customer tests).
- **Deviations:**
  - Names are a gender-matched first name plus a last name. Faker's `name()` adds titles and degrees ("Univ.Prof. … B.Sc.", "Mr …") and ignores gender.
  - British nationality is `GB` (ISO 3166), while corridor ids and `send_country` keep `UK`.
  - Faker is seeded per locale instance from the rng (`seed_instance`) rather than with the global `Faker.seed`, so nothing leaks between runs.
  - `signup_date` holds Python `date` objects.
  - Extra tests: column order, signup window, nationality split, income medians, amount and rate ranges, no titles and ASCII emails, different seeds.
- **Open issues:** none.
- **Next:** Task 5, Seed pipeline and database schema. First step: `git switch -c task-05-seed-pipeline` from an up-to-date `main`.

## Task 5: Seed pipeline and database schema (2026-12-03)

- **Branch / PR:** `task-05-seed-pipeline`, https://github.com/igor-tregub/pricing-prototype/pull/6
- **Built:**
  - Full schema in `app/db.py`: `customers` (+ `churned_on`), `transfers`, `prices`, `market_params`, `meta`, `segments`, `experiments`.
  - `get_market_params` / `save_market_params`, a versioned store.
  - `seed_database` generates customers, runs 365 days of history through the behaviour engine at default prices, and writes everything in one transaction.
  - Reseeding keeps segments and deletes experiments.
  - CLI: `uv run python -m app.seed` (`make seed`).
- **Tests:** backend 37/37 passed (7 pipeline tests).
- **`make seed` (50k, seed 42):**
  - 886,793 transfers in 3.6 s, a 107 MB DuckDB file;
  - GP €2.65m, volume €361m, average amount €407;
  - 33% churned during the year; active customers send 2.43 transfers a month.
- **Deviations:**
  - At first the history had only 524k transfers against the plan's "about 900k". The model was right (1.44 sends per active month), but the estimate assumed every customer was active all year. In fact half sign up during the year and a third churn, so the average customer is active 219 of 365 days.
  - On the user's decision, the mean base send rate went from 1.3 to 2.2 transfers a month (`MEAN_DAILY_RATE` in `app/seed/customers.py`, and in the Task 4 text of the plan). The history now has 886,793 transfers.
  - `segments` and `experiments` are created with their final columns from Tasks 10 and 12, so later tasks don't alter the schema.
  - DuckDB 2.0 removed `.fetchone()` on `conn.sql(...)`. Tests use `conn.execute(...)`; later plan snippets need the same change.
  - Money columns are stored unrounded and rounded only for display (Global Constraints), so `revenue − cost = gp` exactly.
  - `corridor_rate` for the engine is the mean `base_daily_rate` of the corridor's customers.
- **Open issues:** none.
- **Next:** Task 6, Customer features. First step: `git switch -c task-06-features` from an up-to-date `main`.

## Task 6: Customer features (2026-12-03)

- **Branch / PR:** `task-06-features`, https://github.com/igor-tregub/pricing-prototype/pull/7
- **Built:** `app/customers/features.py` with `FEATURE_SQL` (one DuckDB query, parameter `$as_of`) and `customer_features(conn, as_of=None)`.
  - Columns: the profile fields plus tenure, transfers in 12 months, average amount, frequency per month, days since last transfer, GP in 90 days, and the `is_new` / `is_active` flags.
  - It never selects `price_sensitivity`, `base_daily_rate` or `amount_*`.
  - The full 50k database takes 0.03 s.
- **Tests:** backend 43/43 passed (6 feature tests with hand-computed values, including window boundaries and `as_of`).
- **Deviations (details the brief left open):**
  - Windows include `as_of` and exclude their start day: "last 365 days" is (as_of − 365, as_of], and the same goes for 90 days.
  - `avg_amount_eur` is over the last 365 days, like `transfers_12m`.
  - The tenure divisor in `freq_per_month` has a floor of 1 month as well as a cap of 12.
  - Customers who sign up after `as_of` are left out.
- **Open issues:** none.
- **Next:** Task 7, Base APIs (customers, transfers, prices, summary). First step: `git switch -c task-07-base-apis` from an up-to-date `main`.

## Task 7: Base APIs (customers, transfers, prices, summary) (2026-12-03)

- **Branch / PR:** `task-07-base-apis`, https://github.com/igor-tregub/pricing-prototype/pull/8
- **Built:**
  - `app/customers/api.py`: `GET /api/customers` (paging, `q` on name or email, corridor filter, sort with `-` for descending), `GET /api/customers/{id}` (features, email, address, signup and churn dates, latest 200 transfers), `GET /api/transfers` (filters) and `GET /api/summary`.
  - `app/pricing/api.py`: `GET /api/prices`, which includes GP at €50/200/1,000/5,000, and `PUT /api/prices`, which is all-or-nothing and returns 422 `{issues}`.
  - `app/deps.py`: `get_conn`, `rows` and paging helpers.
- **Tests:** backend 59/59 passed (16 API tests). On the 50k database every endpoint answers in 11–63 ms.
- **Deviations:**
  - `get_conn` moved from `app/main.py` to `app/deps.py` to avoid a circular import; `main` still re-exports it.
  - `PUT /api/prices` updates only the listed corridors.
  - Sorting by an unknown or latent column returns 422 (whitelist).
  - `page_size` above 200 is capped silently, not rejected.
  - The customer detail also returns `address`, `signup_date` and `churned_on`.
- **Open issues:** none.
- **Next:** Task 8, Frontend shell and base screens. First step: `git switch -c task-08-frontend-shell` from an up-to-date `main`.

## Task 8: Frontend shell and base screens (2026-12-03)

- **Branch / PR:** `task-08-frontend-shell`, https://github.com/igor-tregub/pricing-prototype/pull/9
- **Built:**
  - `api/client.ts` (`api.get/put/post`, which throw `ApiError{status, body}`) and `api/types.ts`.
  - `components/DataTable.tsx`: sticky header, 40 px rows, server sort and paging, changed-cell tint, scrolls in its own box.
  - App shell: the "Pricing Lab" left nav (wraps above the content on narrow screens), routes for all seven sections (placeholders for later slices), and `/ui` for the style guide.
  - **Customers:** KPI cards, search, corridor filter, sort, paging.
  - **Customer detail:** profile, a monthly volume chart, transfers.
  - **Transfers:** corridor, customer and date filters.
  - **Pricing:** editable fee and FX, live GP at 4 amounts with negatives in red, a delta vs the saved price, and 422 issues shown under the corridor name.
- **Tests:** frontend 21/21 passed (Pricing 422 test, plus `corridor`, `day` and `grossProfit`); `npm run build` passes; backend unchanged.
- **Checked by hand** in the browser against the seeded database: all four screens. A real UK→NG €0 / 10 bps save was rejected with the inline message, and the server prices stayed unchanged.
- **Deviations:**
  - New `NumberCell` UI component (compact table input), added to the style guide first per the CLAUDE.md rule. It's a text input with a decimal keypad, because browser number inputs reformat to the browser locale ("0,99").
  - `lib/economics.ts` duplicates the GP formula for live previews; the server stays authoritative.
  - New formatters `corridor()` ("UK→PL") and `day()`.
  - The Customers page shows `/api/summary` as KPI cards.
  - Vite `optimizeDeps.include` stops a one-off "Invalid hook call" on the first dev load after new dependencies.
  - Pricing saves only the changed rows.
- **Open issues:** none.
- **Next:** Task 9, Segment rules engine. First step: `git switch -c task-09-segment-rules` from an up-to-date `main`.

## Task 9: Segment rules engine (2026-12-03)

- **Branch / PR:** `task-09-segment-rules`, https://github.com/igor-tregub/pricing-prototype/pull/10
- **Built:**
  - `app/segments/rules.py`: `Rule`, `ATTRIBUTES` (14 feature attributes with type and label), `compile_rules` (a WHERE fragment plus named parameters), `member_ids`, `count_members` and `RuleError`.
  - Attribute names come only from `ATTRIBUTES`; every value is bound.
- **Tests:** backend 89/89 passed (30 rule tests): each operator with exact id sets, AND, empty rules, 12 invalid-rule cases and injection. On the 50k database a 3-rule segment counts in 11 ms.
- **Deviations:**
  - A third attribute type, `boolean`, for `is_new` and `is_active`, with `eq`/`ne` only. It accepts `true`/`false` or the strings "true"/"false".
  - `compile_rules` returns a dict of named parameters (`$r0`, `$r1`, …) instead of a list, because `FEATURE_SQL` uses the named `$as_of` and DuckDB can't mix named and positional parameters.
  - `member_ids` and `count_members` take an optional `as_of` (default `meta.today`).
  - `in` also works on number attributes.
- **Open issues:** none.
- **Next:** Task 10, Segment store, overlap and API. First step: `git switch -c task-10-segments-api` from an up-to-date `main`.

## Task 10: Segment store, overlap and API (2026-12-03)

- **Branch / PR:** `task-10-segments-api`, https://github.com/igor-tregub/pricing-prototype/pull/11
- **Built:**
  - `app/segments/store.py`: list/get/create/update/delete. Membership is never stored and is always evaluated from the rules.
  - `overlap`: a per-customer bitmask, then a group-by, giving exclusive regions for Venn/UpSet.
  - `app/segments/api.py`: `GET/POST /api/segments`, `GET/PUT/DELETE /api/segments/{id}`, `POST /api/segments/preview`, `POST /api/segments/overlap`.
  - Errors: a `RuleError` returns 422 `{detail}`; a duplicate name returns 409; deleting a segment that a non-draft experiment uses returns 409, naming the experiments; an unknown id returns 404.
- **Tests:** backend 102/102 passed (13 segment API tests, each on its own copy of a 400-customer database). A 4-segment overlap on 50k customers takes 32 ms.
- **Deviations:**
  - Overlap also returns `customers` (the total base), so the UI can show "in none".
  - Duplicate names are checked case-insensitively.
  - Overlap rejects repeated ids (422) and unknown ids (404).
  - The delete check reads `spec.segment_ids`, the field Task 12 defines.
  - The `segments` table already existed from Task 5, so `db.py` is unchanged.
- **Open issues:** none.
- **Next:** Task 11, Segments dashboard and editor UI. First step: `git switch -c task-11-segments-ui` from an up-to-date `main`.

## Task 11: Segments dashboard and editor UI (2026-12-03)

- **Branch / PR:** `task-11-segments-ui`, https://github.com/igor-tregub/pricing-prototype/pull/12
- **Built:**
  - `GET /api/segments/attributes`: type, label and allowed values for category attributes.
  - `components/RuleEditor.tsx`: operators filtered by type; two inputs for `between`; checkboxes for `in` on categories; yes/no for booleans.
  - `components/VennOrUpset.tsx`: an equal-circle Venn for 2–3 segments and an UpSet chart for 4–8 (exact combinations, "N of M" non-empty, at most 20 columns, By size / By number of segments), plus in-any and in-none counts and a selected region with its share and plain-language rule.
  - `lib/rules.ts`: operators per type and plain-language rule text.
  - Pages: Segments dashboard (stats, segment list with compare checkboxes, confirm-before-delete, overlap card, by-corridor table) and the segment editor (name, rules, a live member count debounced 300 ms, Save).
  - New design-system pieces `InlineSelect` and `Stat`, added to the style guide.
- **Tests:** frontend 31/31 passed (RuleEditor 4, VennOrUpset 4, rules helpers 2, plus the earlier ones); backend 103/103 passed; build passes.
- **Checked by hand** against the 50k database:
  - "UK high value" (UK and average amount > €500) live count is 7,373 (14.7%).
  - Venn with "All UK": 0 / 7,373 / 21,006, in any 28,379, in none 21,621.
  - UpSet with 4 segments: 11 of 15 combinations.
  - The test segments were deleted afterwards.
- **Deviations:**
  - **`@upsetjs/react` removed.** It is AGPL-3.0 or commercially licensed, which would bind the public, hosted showcase. Both charts are drawn in-house to the canvas geometry instead. The plan's Tech Stack and Task 11 text were updated.
  - The attributes endpoint also returns `options` for categories, which the `in` multi-select needs. Gender, corridor and send country use fixed lists; nationality comes from the data.
  - Region and column text uses the segment names ("In A and B only"); the selected-region panel shows the AND / AND NOT rule.
- **Open issues:** none.
- **Next:** Task 12, Experiment model, store and validation. First step: `git switch -c task-12-experiment-model` from an up-to-date `main`.

## Task 12: Experiment model, store and validation (2026-12-03)

- **Branch / PR:** `task-12-experiment-model`, https://github.com/igor-tregub/pricing-prototype/pull/13
- **Built:**
  - `app/experiments/models.py`: `PriceOverride` (absolute or delta per field, bulk when `corridor_id=None`), `Variant`, `DecisionRule`, `PreRegistration`, `ExperimentSpec` (1–3 distinct variants, "control" reserved, `arm_shares()`).
  - `app/experiments/validation.py`: `resolve_prices` (overrides applied in order, targeted corridors only), `eligible_union` and `validate_experiment`.
    - Errors: shares not summing to 1, duration outside whole weeks 7–84, a missing pre-registration field, prefixed variant price issues, fewer than 100 per arm (Review Focus 1), an unknown segment.
    - Warnings: a variant identical to control, an override on a corridor with no eligible customers.
  - `app/experiments/store.py`: create, get, list, update (drafts only), delete, and `complete_experiment`, which freezes the readout and the market params.
  - `ValidationIssue.severity` (default "error"), mirrored in the frontend type.
- **Tests:** backend 124/124 passed (21 new: resolve_prices 3, validation 14, store 2, model limits 2).
- **Deviations:**
  - Pre-registration fields default to empty so drafts can be saved half-filled; `validate_experiment` reports what's missing (hypothesis under 20 characters, no guardrail, MDE missing or ≤ 0). The plan's `min 20 chars` is a validation issue rather than a model constraint.
  - Non-corridor issues use `corridor_id=""` and a spec path in `field` (e.g. `prereg.hypothesis`).
  - Extra warning for overrides on corridors outside the eligible customers.
  - The store isn't in the plan's interface list; Task 17's API needs it.
- **Open issues:** none.
- **Next:** Task 13, Stratified assignment. First step: `git switch -c task-13-assignment` from an up-to-date `main`.

## Task 13: Stratified assignment (2026-12-03)

- **Branch / PR:** `task-13-assignment`, https://github.com/igor-tregub/pricing-prototype/pull/14
- **Built:** `app/experiments/assignment.py` `assign_arms(customers, arm_shares, eligible_share, seed)`. It sorts by id, samples the eligible share with `rng(seed)`, then shuffles each (corridor, new/repeat) stratum and cuts it by the arm shares with largest-remainder rounding. It returns `customer_id, arm`, ordered by id.
- **Tests:** backend 130/130 passed (6 new):
  - every stratum within ±1 customer of target on 10k rows;
  - each customer exactly once;
  - `eligible_share=0.5` gives 5,000;
  - same seed gives the same frame, a different seed a different one;
  - input order doesn't matter;
  - a tiny stratum still gets assigned.
- **Deviations:** two tests beyond the plan (input order, tiny stratum). Remainder ties go to the earlier arm, so control gets the odd customer in a tied stratum. Across 24 strata that's at most about 24 customers of imbalance.
- **Open issues:** none.
- **Next:** Task 14, Power calculator. First step: `git switch -c task-14-power` from an up-to-date `main`.

## Task 14: Power calculator (2026-12-03)

- **Branch / PR:** `task-14-power`, https://github.com/igor-tregub/pricing-prototype/pull/15
- **Built:** `app/experiments/power.py`:
  - `n_per_arm` (two-sided, `scipy.stats.norm.ppf`);
  - `PowerSuggestion`;
  - `suggest_duration(conn, customer_ids, arms, mde_rel, control_share, durations=7…84)`. For each D it computes per-customer GP over the last D days of history (0 for customers who didn't send) and returns the first D where the smallest arm fits; otherwise `None` and underpowered, with the 84-day numbers.
- **Tests:** backend 136/136 passed (6 power tests: 1570 and 6280, whole weeks, first-sufficient D, smallest arm with 3 arms, underpowered with 50 customers).
- **On the 50k database (all UK senders, 28,379 customers, 50/50):**
  - a 5% MDE needs 77 days (14,048 needed per arm, 14,189 available);
  - 2–3% isn't reachable within 84 days.

  GP per customer is noisy (sd about €21 against a mean of about €14 over 84 days). This is the plain-sd calculation; CUPED in Task 16 should do better.
- **Deviations:**
  - Optional `durations` argument, used by the tests.
  - Variants split the non-control share equally.
  - `required_per_arm` is never below 1, and is effectively infinite when the mean or sd is 0.
- **Open issues:** none.
- **Next:** Task 15, Experiment runner (simulation). First step: `git switch -c task-15-runner` from an up-to-date `main`.

## Task 15: Experiment runner (simulation) (2026-12-04)

- **Branch / PR:** `task-15-runner`, https://github.com/igor-tregub/pricing-prototype/pull/17
- **Built:** `app/experiments/runner.py`: `run_experiment(conn, spec) -> RunData`. It snapshots the de-duplicated segment union, assigns arms (stratified), builds the engine `Population` from today's state (churned customers stay churned), works out each customer's relative change in all-in cost at their median amount, then simulates D days from tomorrow twice with the same seed: at the arm's price (`sim`) and at the control price (`counterfactual`). It also returns the churn during the run, the D-day pre-period history (for CUPED), latent sensitivity, the market params and their version.
- **Tests:** backend 143/143 passed (7 runner tests: control sim equals its counterfactual, the variant sends less than its counterfactual, same spec gives same sim, dates inside (today, today+D], fees and GP at the arm's resolved price, snapshot bookkeeping, pre-period window); frontend 31/31.
- **Timing:** 50k customers, 84 days, 50/50 with +30 bps: 0.37 s (target < 10 s).
- **Deviations:** two tests beyond the plan (bookkeeping, pre-period). `corridor_rate` is the mean over the whole corridor, as in the seed. The counterfactual keeps each customer's arm label and charges control prices.
- **Open issues:** with the default market params, +30 bps on every corridor cuts the variant's sends by about a third against its counterfactual (190k vs 228k transfers across both arms). That is the market model's calibration (Task 4), not the runner; Task 16b's validation and the Market model page (Task 21) are where to check whether it's too strong.
- **Next:** Task 16, Analysis and verdict. First step: `git switch -c task-16-analysis` from an up-to-date `main`.

## Task 16: Analysis and verdict (2026-12-04)

- **Branch / PR:** `task-16-analysis`, https://github.com/igor-tregub/pricing-prototype/pull/18
- **Built:**
  - `app/experiments/analysis.py`: `per_customer_metrics` (no activity → 0), `winsorize`, `cuped` (pooled θ, θ=0 when var=0), `bootstrap_diff` (vectorised, chunks of 200; constant inputs → zero-width CI), `verdict` (stop → scale → hold → unclear).
  - `app/experiments/readout.py`: `Readout` (Pydantic) and `build_readout(run, spec)`: five metrics per variant with 95% CIs, verdict, annualised GP impact, daily series, per-corridor and per-segment breakdowns (exploratory), before/after, ground truth (true effect from the counterfactual, and whether the CI covers it), `n_by_arm`, `params_version`, power.
  - The runner now also records each segment's members at launch, the power suggestion and pre-period revenue.
- **Tests:** backend 168/168 passed (17 analysis, 7 readout, 1 new runner test); frontend 31/31.
- **On the 50k database (all customers, 50/50, 84 days):** simulation 0.4 s, readout 1.7 s.
  - +30 bps: GP +€0.35 per customer (CI +0.09 to +0.62; truth +0.43, covered); verdict **stop**, because send rate falls 32% and churn rises 18 pp.
  - +5 bps: GP +€0.36 (truth +0.26, covered); still **stop**, on send rate −4.9% (CI excludes 0) and churn +1.4 pp.
- **Deviations:** see D61–D66 in `Docs/build-decisions.md`. In short: send rate is transfers per customer per 30 days; churn isn't winsorised; winsorising is pooled over the two arms; only pre-registered guardrails can stop a test; `RunData` gained the segment snapshot, power and pre-period revenue.
- **Open issues:** the market model's response is strong. +30 bps on every corridor raises 84-day churn by 18 pp, and even +5 bps trips the churn guardrail. This is the Task 4 calibration (`churn_weight` 4, `price_weight` 1). It's for Task 16b's validation and the Market model page (Task 21), not the analysis.
- **Next:** Task 16b, Engine validation against ground truth. First step: `git switch -c task-16b-validation` from an up-to-date `main`.

## Task 16b: Engine validation against ground truth (2026-12-04)

- **Branch / PR:** `task-16b-engine-validation`, https://github.com/igor-tregub/pricing-prototype/pull/19
- **Built:**
  - `app/experiments/calibration.py`: scenarios, `run_scenario` (Monte Carlo over experiment seeds), `band_failures`, `KNOWN_DEVIATIONS` (now empty), `write_report`, and the CLI `python -m app.experiments.calibration`.
  - `power_at` in `power.py`, a `slow` pytest marker (skipped by default), and `make validate`.
  - The report: `Docs/engine-validation.md` and `.json`.
- **Finding and fix:** the first validation run showed that winsorising GP biased the +15 bps estimate toward zero by about 20% (−5.8 SE). The owner chose to drop winsorising for GP (D69). The readout now uses CUPED on raw GP, and the spec (decision 16) and plan were updated to match.
- **Tests:** backend 179 passed (11 new calibration tests and 1 new readout test; 1 slow test skipped); frontend 31/31. `make validate` passes in about 1 min 40 s, with every scenario within its band.
- **Headline numbers** (5,000 customers, 28 days, 50/50):
  - A/A: false positives 3.5% (band 2–9%); "scale" in 3 of 200 runs.
  - Coverage: 98.0% on +15 bps and 97.0% on −15 bps (band 91–98.5%). Slightly conservative, close to the band's top.
  - Bias: −0.4 SE (+15 bps) and −1.1 SE (−15 bps).
  - Detection on +15 bps: 34.5% against 26.3% predicted. CUPED beats the plain-sd prediction, as the plan expects.
  - CUPED narrows the CI by about 23%.
  - Loss aversion holds: the cut moves transfers less (+0.15 per customer) than the rise (−0.26).
- **Other observations:**
  - In A/A, 14 of 200 runs (7%) are stopped by a guardrail with no real effect. That's what two guardrails each tested at 95% give.
  - Every +15 bps run is "stop", because of the market model's churn response (Task 15 and 16 open issue).
- **Next:** Task 17, Experiments API. First step: `git switch -c task-17-experiments-api` from an up-to-date `main`.

## Task 17: Experiments API (2026-12-04)

- **Branch / PR:** `task-17-experiments-api`, https://github.com/igor-tregub/pricing-prototype/pull/20
- **Built:** `app/experiments/api.py`, mounted at `/api/experiments`:
  - list (summary rows with segment names, variant names and verdicts);
  - create (201, draft), get, put (drafts only, 409 otherwise), delete (204);
  - `POST /validate` → `{issues}`;
  - `POST /power` → `PowerSuggestion`;
  - `POST /{id}/run` validates (422 with `{message, issues}` on errors), runs, stores the readout with a copy of the market params, and returns the stored readout;
  - `GET /{id}/readout` serves the stored JSON verbatim, never recomputed.
- **Tests:** backend 186 passed (7 new API tests: round trip, invalid run → 422, frozen after run → 409, draft put/delete and 404s, readout byte-identical after a `price_weight=3` params change with the old `params_version`, validate, power with eligible share and unknown segment); frontend 31/31.
- **Deviations:** see D70–D72 in `Docs/build-decisions.md`.
- **Open issues:** runs are synchronous (about 2 s at 50k customers, 84 days); fine for the prototype.
- **Next:** Task 18, Experiments UI (list, setup, readout). First step: `git switch -c task-18-experiments-ui` from an up-to-date `main`.

## Task 18: Experiments UI (list, setup, readout) (2026-12-04) · Milestone: demoable

- **Branch / PR:** `task-18-experiments-ui`, https://github.com/igor-tregub/pricing-prototype/pull/21
- **Built:**
  - Pages: `Experiments` (list with status and verdicts), `ExperimentEdit` (the six-section setup form with live validation, power suggestion and "Underpowered" warning; Save draft and Run), `ExperimentReadout` (pre-registration, a verdict card per variant with annualised GP impact and `MetricCI` rows, daily per-customer charts with control dashed, exploratory by-corridor and by-segment tables, the before/after panel, and the "Reveal ground truth" toggle).
  - Components: `MetricCI`, `VerdictBadge`, `PriceOverrideTable` (bulk row plus per-corridor values, Δ in € and bps); `TextArea` in `components/ui`; all added to the style guide.
  - `lib/experiments.ts` (price resolution mirroring the backend) and formatters `signedNumber`, `signedPct`, `ppInterval`, `numInterval`, `decimal`.
  - Routes: `/experiments`, `/experiments/new`, `/experiments/:id` (readout), `/experiments/:id/edit` (draft).
- **Tests:** frontend 39/39 (MetricCI "includes 0" and colouring; setup form: Underpowered below the suggestion, Run disabled on an error, Run enabled with only warnings; new formatters); backend 186/186. `npm run build` and `npm run lint` clean (lint: 2 existing-pattern warnings).
- **Hero check** (copy of the 50k database, segment "UK all", bulk +15 bps, 28 days): click Run → readout on screen in **1.4 s** (target 15 s). Verdict Stop (churn +2.5 pp, transfers −14%), GP +€0.24 per customer [+€0.05, +€0.42]; ground truth +€0.35, inside the CI. At a 3% MDE the form correctly warns that no duration up to 84 days is enough.
- **Deviations:** see D73–D76 in `Docs/build-decisions.md`.
- **Open issues:** the market model's churn response (Tasks 15–16b) makes almost every price rise a Stop; this is the first place a PM will see it.
- **Next:** Task 19, Clustering engine. First step: `git switch -c task-19-clustering` from an up-to-date `main`.

## Task 19: Clustering engine (2026-12-04)

- **Branch / PR:** `task-19-clustering`, https://github.com/igor-tregub/pricing-prototype/pull/22
- **Built:**
  - `app/clustering/kproto.py`: `NUMERIC`, `CATEGORICAL`, `elbow`, `fit_clusters` (k-prototypes on a seeded sample, then `predict` for every customer; centroids in original units), `profiles`, `project_2d` (PCA on scaled numerics plus one-hot categoricals).
  - `app/clustering/describe.py`: `propose_rules`. A one-vs-rest decision tree; the leaf with the best F1 becomes an AND list (2 significant figures, one bound per attribute and direction), scored by precision, recall and member count.
- **Tests:** backend 197 passed (11 new, on three planted groups: ARI > 0.8, same seed same labels, non-increasing elbow, negative GP, profiles, projection, an `avg_amount_eur gt` rule with precision > 0.9, every rule compiles, merged bounds, 2 significant figures); frontend 39/39.
- **On the 50k database:** `fit_clusters` k=5 in 8.7 s (target < 60 s); elbow k=2–8 in 30 s. Clusters: lapsed (no transfer in 38+ days), frequent senders (> 3.6 a month), lower income, never sent, higher income. Proposed rules reach precision 0.76–1.00 and recall 0.89–1.00.
- **Deviations:** see D77–D79 in `Docs/build-decisions.md`.
- **Open issues:** the elbow takes about 30 s at 50k (seven fits on a 5,000 sample); Task 20 should show a spinner, or cache it.
- **Next:** Task 20, Clustering API and screen. First step: `git switch -c task-20-clustering-ui` from an up-to-date `main`.

## Task 20: Clustering API and screen (2026-12-04)

- **Branch / PR:** `task-20-clustering-ui`, https://github.com/igor-tregub/pricing-prototype/pull/23
- **Built:**
  - `app/clustering/api.py`: `POST /api/clustering/elbow`, `POST /api/clustering/run` (profiles, a 3,000-point map, proposed rules per cluster) and `POST /api/clustering/{run_id}/save` (a rule-based segment with `source="cluster"` and `source_meta` holding run, k, cluster, precision and recall). Elbow and runs are cached in memory per app, keyed by k, seed and the database's identity.
  - `pages/Clustering.tsx`: the elbow chart with the chosen k marked, a k picker and Run, a PCA scatter coloured by cluster, and a profile card per cluster with its proposed rules, precision and recall, and "Save as segment".
  - `SEGMENT_COLORS` now has 8 colours (k goes up to 8); `Card` names its section after its title; new formatter `wholePct`.
- **Tests:** backend 202 passed (5 new API tests: elbow, run then save with `source == "cluster"` and rules equal to the proposal, cached run, 404/409 on save, k bounds); frontend 41 passed (the card shows "precision 92%" and Save posts the cluster id; `wholePct`).
- **Browser check** (your running `make dev`, 50k database, nothing saved): elbow in about 30 s, k=4 run in about 10 s, map and four profile cards render, no console errors. Fixed: the elbow's y-axis now zooms to the data so the bend is visible.
- **Deviations:** see D80–D82 in `Docs/build-decisions.md`.
- **Open issues:** the "never sent" cluster's rule reads "Days since last transfer > 5200", because never-sent customers carry the 9999 sentinel. It's correct but odd to read; a Task 22 polish could label it.
- **Next:** Task 21, Market model settings and regeneration. First step: `git switch -c task-21-market-model` from an up-to-date `main`.

## Task 21: Market model settings and regeneration (2026-12-04)

- **Branch / PR:** `task-21-market-model`, https://github.com/igor-tregub/pricing-prototype/pull/24
- **Built:**
  - `app/market/api.py`: `GET /api/market-params` (current version, params, defaults, history), `PUT /api/market-params` (a new version; bounds: weights ≥ 0, loss aversion 0–1, noise 0–1, baseline churn 0–0.02, weekday factors ≥ 0), `POST /api/admin/regenerate {seed, n_customers}` (rebuilds the data, deletes experiments, keeps segments, clears the clustering cache).
  - `pages/MarketModel.tsx`: every parameter with its default, "Reset to defaults" and "Save as new version"; the formula explainer plus a live table of what a 10% rise, a 10% cut and +15 bps on UK→PL do to the chance to send and the churn hazard; version history; the Regenerate panel behind a confirm dialog.
  - `ConfirmDialog` in `components/ui` and the style guide.
- **Tests:** backend 211 passed (9 new: version 1 defaults, PUT → version 2, five out-of-bounds 422s, regenerate changes the customers checksum, keeps segments, empties experiments and resets params, regenerate bounds); frontend 44 passed (save posts the edited params, the dialog asks before regenerating, cancel does nothing).
- **Browser check** (your running `make dev`; nothing saved or regenerated): the form, explainer, versions and dialog render; Cancel closes the dialog.
- **Calibration, now visible on the page:** with the defaults, +15 bps on a €400 UK→PL transfer is a +21.5% price change; at sensitivity 1 that cuts the chance to send by 19% and raises the churn hazard by **136%**. `churn_weight` 4 is what makes almost every rise a Stop. You can now tune it here (for example 1–2) and rerun an experiment.
- **Deviations:** see D83–D85 in `Docs/build-decisions.md`.
- **Open issues:** regenerating resets tuned settings to the defaults (by design, D83).
- **Next:** Task 22, Packaging, deploy and showcase docs. First step: `git switch -c task-22-showcase` from an up-to-date `main`.

## Task 22: Packaging, deploy and showcase docs (2026-12-04)

- **Branch / PR:** `task-22-showcase`, https://github.com/igor-tregub/pricing-prototype/pull/25
- **Built:**
  - `backend/app/main.py`: serves the built React app for every non-`/api` path (client routes get `index.html`), and seeds the database on first start (`PRICING_SEED_ON_START`, `PRICING_N_CUSTOMERS`, `PRICING_SEED`).
  - `Dockerfile` (Node build stage, then Python with uv) and `.dockerignore`; `render.yaml` (Docker web service, free tier, health check `/api/health`).
  - Playwright: `frontend/playwright.config.ts`, `e2e/hero.spec.ts` (segment → +15 bps experiment → readout with verdict and ground truth), `e2e/screenshots.spec.ts` (opt-in, `SCREENSHOTS=1`).
  - `README.md` (problem, screenshots, model, methodology, validation, how it was built, run, deploy), `Docs/architecture.md`, `Docs/screenshots/` (7 screens at 2×); `make docker` and `make e2e`; `CLAUDE.md` commands.
- **Tests:** backend 215 passed (4 new: SPA serving, API-only without a build, seed on start, no reseed); frontend 44 passed; build clean; lint 2 existing warnings. **Docker:** image builds in 47 s; the container seeds 50k customers in 5.5 s and is ready in about 8 s. **Playwright hero test passes against the container** (3.6 s).
- **Memory on Render's free tier (512 MB cap in Docker):** 147 MB at rest; peak **398 MB** through an 84-day three-arm experiment on all 50k customers, clustering k=5 and the elbow; no out-of-memory kill. 50k kept; the README notes slower cold starts on the free tier's CPU and the `PRICING_N_CUSTOMERS=20000` option.
- **Deviations:** see D86–D88 in `Docs/build-decisions.md`.
- **Open issues (owner):**
  - Render account and deploy (Task 0 Part B step 2): New → Blueprint → this repository, after merge; then add the live link to the README.
  - Personal context removed from the files before going public (D89); earlier commits still contain it.
  - Branch protection (Part B step 4) once public.
- **Next:** none in the plan. Deploy, review the public-content question, then make the repo public on your word.

## Fix: verdict guardrails and the variant correction (2026-12-04)

- **Branch / PR:** `fix-verdict-guardrails`, PR to follow
- **Built:** `verdict()` scales only when each pre-registered guardrail is shown within its limit (D90); each variant's intervals and the power calculator are corrected for the number of variants (D91); `Estimate.level` is stored and shown on the readout (D92). Verdict text and the README methodology are updated.
- **Tests:** backend 223 passed (8 new); frontend 46 passed (2 new); build clean. `make validate`: all scenarios within their bands; A/A "scale" 1 of 200 (was 3).
- **Deviations:** decision 16's "95% CI" now holds only for one variant (D91).
- **Open issues:** not checked in the browser; experiments already run keep their stored readouts and verdicts.
- **Next:** the other quick items in `Docs/Pricing Experiments - Best Practice Assessment.md` (protected-attribute guard, payday duration warning, sample ratio check, CUPED-aware power), on the owner's word.


## Plan extended: Tasks 23–26 (2026-12-04)

- **Branch / PR:** `docs-plan-tasks-23-26`, PR to follow
- **Built:** Tasks 23–26 in the plan (trust checks, CUPED-aware power, churn-aware annualised impact, price elasticity and GP curve), from recommendations 5, 6, 8 and 10 of the best-practice assessment; decisions 23–30 in the decision log.
- **Tests:** docs only.
- **Next:** Task 23, Trust checks on the readout. First step: `git switch -c task-23-trust-checks` from an up-to-date `main`.

## Task 23: Trust checks on the readout (2026-12-04)

- **Branch / PR:** `task-23-trust-checks`, https://github.com/igor-tregub/pricing-lab/pull/5
- **Built:**
  - `app/experiments/trust.py`: `srm_check` (chi-squared of customers per arm against the planned split, fails below p = 0.001) and `balance_check` (pre-period GP and send rate, variant vs control, 95% bootstrap); `Readout.trust`, optional so stored readouts still load.
  - Readout page: a "Trust checks" card (planned vs observed split with the p-value; pre-period balance, information only); a danger banner and an "Untrusted" mark on the verdict when the split check fails. `pValue` formatter; the untrusted badge in the style guide.
- **Tests:** backend 229 passed (6 new); frontend 50 passed (4 new: three page tests, `pValue`); build clean; lint has the 2 existing warnings.
- **Browser check** (a copy of the 50k database, so nothing was saved to yours): segment "UK all", +15 bps, 28 days; the card shows the split matching the plan (p = 0.98; 14,192 vs 14,187 against 14,190 each) and both pre-period differences with CIs containing 0.
- **Deviations:** none; see D93–D94.
- **Open issues:** assignment is deterministic, so the split check can't fail in this app today; its failure path is covered by unit and page tests.
- **Next:** Task 24, CUPED-aware power. First step: `git switch -c task-24-cuped-power` from an up-to-date `main`.

## Task 24: CUPED-aware power (2026-12-04)

- **Branch / PR:** `task-24-cuped-power`, https://github.com/igor-tregub/pricing-lab/pull/6
- **Built:**
  - `app/experiments/power.py`: `cuped_rho` (correlation of GP per customer between two back-to-back windows of history); `suggest_duration` plans with `sd × √(1 − ρ²)` and also returns `rho`, `variance_reduction`, `sd_cuped`, `duration_days_plain`, `required_per_arm_plain`.
  - Experiment form: "Suggested: N days with CUPED (variance −X%) … Without CUPED: M days."
  - `calibration.py`: predicted power uses the CUPED sd; the Increase band is now ±10 pp; the report shows both predictions and ρ.
- **Tests:** backend 234 passed (5 new); frontend 51 passed (1 new); build clean. `make validate`: all scenarios within their bands; ρ = 0.63; Increase detection 34.5% vs 40.2% predicted with CUPED (26.3% plain); Cut 100% vs 98.3%.
- **On your database ("UK all", 50/50):** MDE 5%: 21 days with CUPED (variance −35%) vs 77 without; MDE 10%: 7 days either way; MDE 3%: not reachable within 84 days either way (18,084 per arm needed with CUPED, 14,189 available).
- **Deviations:** see D95–D97.
- **Open issues:** none.
- **Next:** Task 25, Churn-aware annualised impact. First step: `git switch -c task-25-annual-impact` from an up-to-date `main`.

## Task 25: Churn-aware annualised impact (2026-12-04)

- **Branch / PR:** `task-25-annual-impact`, https://github.com/igor-tregub/pricing-lab/pull/7
- **Built:**
  - `app/market/engine.py`: `simulate_totals`, the same draws as `simulate_days` but only per-customer totals (memory O(customers)).
  - `app/experiments/projection.py`: `project_annual` (two churn scenarios, each with a bootstrap CI), `season_factor` from history; `runner.py` adds each customer's active days, the season factor and the true 365-day effect; the readout adds `annual_impact` scaled to the whole segment and `true_annual_effect_per_customer`.
  - Readout page: "12-month GP impact" as a range with both scenarios' CIs and the assumptions; the ground truth adds estimated and true 12-month effects. `compactInterval` formatter.
  - `make validate`: scores the 12-month range against the truth.
- **Tests:** backend 248 passed (17 new); frontend 55 passed (5 new); build clean. `make validate`: all within bands; the 12-month range covers the truth in 99.5% (+15 bps) and 98% (−15 bps) of runs; validation takes about 100 s.
- **Time and memory** (copy of the 50k database, everyone, 84 days, three variants): 5.2 s to run and read out; peak 402 MB for the process (limit 450 MB).
- **Deviations:** decision 31 (scenario range, season removal) replaced the single projection after validation showed it overstated price-rise losses about 3×; see D98–D101.
- **Browser check** (a copy of the 50k database): "UK all", +15 bps, 28 days shows "−€207k to −€35.9k" with both scenarios' CIs and the assumptions; a line break after the minus sign was fixed.
- **Open issues:** the true effect can fall outside the two point estimates (it did for +30 bps on 50k customers), though inside their CIs.
- **Next:** Task 26, Price elasticity and the GP curve. First step: `git switch -c task-26-price-response` from an up-to-date `main`.

## Task 26: Price elasticity and the GP curve (2026-12-04)

- **Branch / PR:** `task-26-price-response`, https://github.com/igor-tregub/pricing-lab/pull/8
- **Built:**
  - `app/experiments/elasticity.py`: `elasticity` (relative change in send rate ÷ price change, CI ends divided and swapped for cuts; none below 0.5%) and `gp_curve` (y = b·x + c·x² through control, best price −b/2c with a bootstrap CI, only inside the tested range).
  - `runner.py`: each customer's price change and the true curve (13 totals-only simulations); `readout.py`: `price_response`, `true_curve`, `true_best_x`.
  - Readout page: a "Price response" card, marked exploratory: price change and elasticity per variant, the GP chart (arms, fitted curve, best price; the true curve when revealed) and the best price, or "beyond the tested range". `pctInterval` formatter.
- **Tests:** backend 257 passed (9 new); frontend 61 passed (6 new); build clean.
- **On your database** ("UK all", −15/+15/+30 bps, 28 days): price changes −13.2%, +13.1%, +26.3%; elasticities −0.67, −1.14, −0.98 (the cut is weaker: loss aversion); GP peaks at +21.7% [+14.7%, +45.3%]; the true curve is still rising at +30%. On 50k customers, 84 days: estimated best +16.1%, true best +15%.
- **Time and memory** (50k customers, 84 days, three variants): 6.2 s; peak 406 MB (limit 450 MB).
- **Browser check** (a copy of the 50k database): the card, chart, true curve and best prices render; the CI column now names its level (98.3% with three variants).
- **Deviations:** none; see D102–D105. The readout screenshot in the README was not retaken.
- **Open issues:** none.
- **Next:** Task 27, clustering attributes (added after the plan was complete).

## Task 27: Clustering attribute selector and on-demand elbow (2026-12-04)

- **Branch / PR:** `task-27-cluster-attributes`, https://github.com/igor-tregub/pricing-lab/pull/10
- **Built:**
  - `app/clustering/kproto.py`: `GROUPS` (behaviour, demographics), `algorithm` and one model wrapper over k-means, k-modes and k-prototypes; `elbow`, `fit_clusters`, `project_2d` and `describe.propose_rules` take the selected attributes.
  - `app/clustering/api.py`: `GET /api/clustering/attributes`; `attributes` on elbow and run (422 when empty, unknown or repeated); the elbow is no longer cached; runs return `algorithm` and `attributes`, and a saved segment's `source_meta` records them.
  - Clustering page: step 1 "Attributes" with a new `CheckboxGroup` (in `components/ui` and the style guide), "All" and "Behaviour only" presets; a "Show elbow chart" button; changing the selection clears the chart and results; the map card names the algorithm and attributes.
- **Tests:** backend 267 passed (10 new); frontend 65 passed (4 new); build clean.
- **Timing** (50k customers): elbow / run at k = 4: k-prototypes (all 11) 28.7 s / 10.9 s, k-means (behaviour) 0.1 s / 0.2 s, k-modes (four categories) 0.6 s / 0.4 s.
- **Browser check** (your database): no elbow request on load; "Behaviour only" → k-means, elbow chart, 4 clusters whose rules use behaviour attributes only; ticking Age cleared the chart and results.
- **Deviations:** none; see D106–D110. The README clustering screenshot was retaken afterwards (`SCREENS=clustering` in the screenshot script).
- **Open issues:** none.
- **Next:** none in the plan.

## Task 28: 12-month true GP curve (2026-12-07)

- **Branch / PR:** `task-28-annual-true-curve`, https://github.com/igor-tregub/pricing-lab/pull/12
- **Built:**
  - `runner.py`: `_true_curve` takes a number of days; `RunData.true_curve_annual` is the same curve over 365 days from the test's start. `readout.py`: `GroundTruth.true_curve_annual` and `true_best_x_annual`, empty in older readouts.
  - Readout page: with the ground truth revealed, the GP chart adds the 12-month true curve, and one sentence compares the true best price over the test with the one over 12 months.
- **Tests:** backend 272 passed (5 new); frontend 67 passed (2 new); build clean.
- **Time and memory** (a copy of the 50k database, everyone, 84 days, three variants): 9.9 s to run and read out, of which 3.2 s is the new curve; peak 428 MB (limit 450 MB).
- **On a copy of your database** (everyone, −15/+15/+30 bps, 28 days): estimated best +18.4% [+14.6%, +24.9%]; true best +30% or more over the 28 days, 0% over 12 months. In the unit test's default market: +10% over 28 days, 0% over a year.
- **Browser check:** both true curves and the comparison sentence render when the ground truth is revealed.
- **Deviations:** the churn test uses the default market instead of a stronger churn response: the gap already shows there. See D111–D113.
- **Open issues:** peak memory is 22 MB above Task 26's on the same load, nearer the 450 MB limit.
- **Next:** none in the plan.

## Task 29: CUPED in the 12-month projection (2026-12-07)

- **Branch / PR:** `task-29-cuped-projection`, https://github.com/igor-tregub/pricing-lab/pull/14
- **Built:** `app/experiments/projection.py`: `project_annual` adjusts each customer's test GP with CUPED on their pre-test GP (θ pooled over both arms) before computing GP per active customer-day; churn is unchanged. The assumptions shown on the readout name the adjustment.
- **Tests:** backend 277 passed (5 new); frontend 67 passed; build clean.
- **Validation** (`make validate`, all within bands), against a clean run of `main`: the 12-month range covers the truth in 96.5% / 100% / 98% of A/A, +15 bps and −15 bps runs (was 96.5% / 99.5% / 98%); its CIs are 12–21% narrower and its error spread 9–25% smaller; mean error unchanged.
- **Low Germany Experiment 3** (its spec re-run on a copy of your database): 12-month range per customer +€0.28 / −€2.25 → −€1.00 / −€3.52, truth −€5.53; the fading scenario's CI is now [−€6.75, −€0.38], all below zero. The stored readout on your database keeps the old projection (readouts are frozen).
- **Browser check** (a copy of the database): the copy's readout shows −€28.4k to −€8,115.41 for the segment and the new assumption.
- **Deviations:** the first baseline validation run picked up the edit partway through; the comparison uses a clean checkout of `main` (D115).
- **Open issues:** the truth can still fall outside the range when churn differs between arms by chance, as in Experiment 3: CUPED can't adjust churn. Money in the 12-month range mixes formats ("−€28.4k to −€8,115.41"); decision 35 (Task 30, in progress) covers it. Task 30's branch also adds a plan section and build decisions after Task 28, so whichever PR merges second needs a small conflict fix and D-number check.
- **Next:** Task 30 (in progress in its own worktree).

## Task 30: Readout summary, form fixes and missing UI components (2026-12-07)

- **Branch / PR:** `task-30-ux-fixes`, https://github.com/igor-tregub/pricing-lab/pull/15
- **Built:**
  - `analysis.py`: `verdict_reasons()` beside `verdict()`, from one shared function, so the reasons always match the verdict; `VariantResult.reasons` (empty in older readouts).
  - Readout: a "Result" card first, per variant the verdict, the specific reason, GP change and 12-month range; trust checks and "What was planned" fold beneath it (open when the split check fails); the 12-month tile shows one range format and its explanation moved below.
  - New experiment: no errors on a blank form; errors show when a field is left, or all of them on Run with "N to fix"; the Scale wording includes the guardrail condition.
  - UI kit and style guide: `Checkbox`, `IconButton`, `EmptyState`, `Disclosure`, `Table`/`TableHead`/`Th`/`Tr`/`Td`; `line-strong` is `#94A3B8`; `compactRange`. Every checkbox, the Segments icons and the readout, Market model and price tables use them.
- **Tests:** after rebasing on Task 29: backend 287 passed (10 new); frontend 84 passed (19 new or rewritten); build clean; `make e2e`'s hero test passes against the branch's app (two selectors updated for the summary and the hidden Compare labels).
- **Browser check** (a fresh database on port 8001, ±15 bps on UK senders): the summary reads "Churn rose by +2.7 pp, past the +0.5 pp limit. Transfers per customer fell by 14.6%, past the 5.0% limit." for A and "GP per customer is clearly down …" for B; pressing Run on a blank form shows "2 to fix" and the Name error; no checkbox or button on Segments is under 24 px.
- **Deviations:** a `Disclosure` component was added (D116); the readout and setup screenshots were retaken after rebasing on Task 29 (D123). See D116–D123.
- **Open issues:** none.
- **Next:** none in the plan.

## Task 31: Readout story, section helpers and the experiment guide (2026-12-07)

- **Branch / PR:** `task-31-readout-story`, https://github.com/igor-tregub/pricing-lab/pull/16
- **Built:**
  - `content/experimentHelp.ts`: the glossary (24 terms), each of the 11 readout sections' title, description and help (what it shows, key ideas, how to read it), the six chapters and the guide's four steps; one source for the readout and the guide.
  - UI kit and style guide: `Card` and `Disclosure` take `description` and `help` (a "How to read this" button opens the help panel; closed by default, each on its own, also on folded sections); `ChapterLabel`.
  - Readout: six numbered chapters (The answer; What we tested; The evidence; What it means; Digging deeper (exploratory); Check against reality); the 12-month impact is one section with a row per variant, each churn scenario in its own tile (D129), and the assumptions once; the evidence cards hold the metric rows only; every helper links to its part of the guide.
  - Side panel in two groups, Experiment then Data, and the app opens on Experiments (D130); all README screenshots retaken.
  - Experiment guide (`/guide`, in the menu after Experiments): the steps linked to their screens, every concept with an anchor, how to read each section with live examples (verdicts, intervals, a 12-month range), and a link to the latest completed readout.
- **Tests:** frontend 119 passed (25 new or rewritten); backend unchanged; build clean; no new lint warnings; `make e2e` hero test passes against the branch's app.
- **Browser check** (a fresh database on port 8001): the readout at 1440 and 800 px shows the chapters, descriptions and 11 helpers; a helper's guide link lands on its section; the guide links to the latest readout.
- **Deviations:** the help is built into `Card` and `Disclosure` (D124); the guide links key ideas to its glossary instead of repeating them (D125). See D124–D130. The readout screenshot was retaken (`SCREENS=experiment-readout`).
- **Open issues:** the wording of every text awaits the owner's review in the PR.
- **Next:** none in the plan.

## Task 32: UX review fixes: menu, actions, price table and readable rules (2026-12-07)

- **Branch / PR:** `task-32-ux-review-fixes`, https://github.com/igor-tregub/pricing-lab/pull/18
- **Built:**
  - Menu grouped by job (Test, Configure, Data; guides in the footer), each item with an icon and the group headers in grey (D138, after review); Regenerate data on its own page.
  - Market model: "Save as new version" disabled until something changes (it compared JSON whose key order differed from the server's).
  - New experiment: sticky header with Save draft and Run; no Validate button; only the chosen segments' corridors are priced; empty price cells with "New fee" and "New FX" columns; the union size is now correct for two or more segments.
  - `POST /api/segments/corridors`; cluster rules say "Transfers, 12 months = 0" instead of a 9999-sentinel threshold; old readouts label their general verdict sentence.
- **Tests:** backend 293 passed (8 new); frontend 128 passed (10 new or rewritten); build clean; no new lint warnings; `make e2e` hero test passes against a fresh app.
- **Browser check** (the dev app at 1440 px): Save disabled on load; menu groups and Regenerate page; UK + Low Germany shows "36,459 customers in the union" (28,379 + 8,080), UK alone shows 6 corridors and "6 corridors … are not shown"; a +€0.10 bulk change shows "€1.09 (+€0.10)"; the header stays at the top while scrolling; Experiment 4 reads "Saved before reasons were recorded. The rule for Stop: …"; a k = 4 clustering proposes "Transfers, 12 months = 0". All README screenshots retaken from a fresh app on port 8001.
- **Deviations:** not a plan task; added as Task 32. The union-size bug was found while building the corridor filter (D134). See D131–D138.
- **Open issues:** the minor findings of the critique (breadcrumbs with ids, duplicate Edit link, cluster names, help panels that push content down, repeated "How to read this" names) are not in this task.
- **Next:** none in the plan.

## Task 33: Venn diagram to scale (2026-12-08)

- **Branch / PR:** `task-33-venn-to-scale`, https://github.com/igor-tregub/pricing-lab/pull/19
- **Built:** `lib/venn.ts` lays out 2–3 circles with areas in proportion to segment sizes and overlaps placed by solving the lens area (exact for two; pairs exact for three, the rest approximate). A count sits inside its region when the whole number fits, otherwise outside the circles with a leader line (after review); empty regions are listed below as buttons. The caption says what is to scale.
- **Tests:** frontend 146 passed (19 new or rewritten); backend unchanged; build clean; no new lint warnings; `make e2e` hero test passes against a fresh app.
- **Browser check** (the dev app at 1440 px): UK (28,379) and TOP (6,247) show "To scale" with 3,560 in the overlap; adding Low Germany draws it apart from UK, overlapping TOP, and lists the two empty regions under "No customers:"; TOP-only (305) and TOP and Low Germany (2,382) don't fit and sit outside, with separate leaders. The segments screenshot was retaken.
- **Deviations:** not a plan task; added as Task 33 (D139).
- **Open issues:** with three segments the drawn triple and single regions are approximate.
- **Next:** none in the plan.

## Task 34: Relative intervals and guardrail checks on the evidence rows (2026-12-08)

- **Branch / PR:** `task-34-relative-ci`, https://github.com/igor-tregub/pricing-lab/pull/20
- **Built:** `MetricCI` shows each interval in % beside the absolute one, and for a pre-registered guardrail a line with the limit, where the interval's worst end falls and whether that is within or past the limit. The readout passes each guardrail; the style guide has an example.
- **Tests:** frontend 151 passed (5 new); backend unchanged; build clean; no new lint warnings; `make e2e` hero test passes against a fresh app.
- **Browser check:** experiment 5 (High-margin corridors, FX +3%) shows "95% CI [−0.10, +0.03] · [−5.8%, +2.1%]" on transfers with "Guardrail: no worse than −5.0% · CI reaches −5.8%, past the limit", and churn "within the limit" at +1.0 pp. The readout screenshot was retaken.
- **Deviations:** not a plan task; added as Task 34 (D140). The readout test was written after the component change, so it confirms the wiring rather than failing first.
- **Open issues:** none.
- **Next:** none in the plan.

## Task 35: Duplicate an experiment (2026-12-08)

- **Branch / PR:** `task-35-duplicate-experiment`, https://github.com/igor-tregub/pricing-lab/pull/21
- **Built:** `POST /api/experiments/{id}/duplicate` creates a draft with the same spec and seed, named "Copy of <name>". A "Duplicate" button on the readout and a copy icon on each Experiments row create it and open it in the editor to change and run.
- **Fix after review:** running a copy (or any saved draft opened in the editor) landed back on the draft instead of its readout: the page cache still held the experiment as a draft for 30 s, and the readout sends drafts to the editor. Run now stores the completed experiment in the cache before navigating.
- **Tests:** backend 296 passed (3 new); frontend 154 passed (3 new); build clean; no new lint warnings; `make e2e` hero test passes against a fresh app.
- **Browser check** (a copy of the database on port 8001): duplicating experiment 5 opened "Copy of High-margin corridors, FX +3%" with the segment, split, four FX margins, 56 days and both guardrails filled in; after renaming it and setting UK→NG to 185 bps it ran and completed; experiment 5 was unchanged. After the fix, duplicating, renaming and running a copy opened its readout ("Fix check copy · Completed"). The readout screenshot was retaken.
- **Deviations:** not a plan task; added as Task 35 (D141). The first e2e and screenshot run failed because the previous scratch server was still shutting down on the same port; both passed on a clean restart.
- **Open issues:** none.
- **Next:** none in the plan.

## Task 36: Clustering attributes start unselected (2026-12-08)

- **Branch / PR:** `task-36-clustering-unselected`, https://github.com/igor-tregub/pricing-lab/pull/22
- **Built:** the Clustering page starts with no attribute ticked; "Show elbow chart" and "Run clustering" stay disabled with "Select at least one attribute." until one is picked. The "All" button and the preset shortcuts ("Behaviour only") are gone from `CheckboxGroup`, its only user being Clustering; the style guide example follows.
- **Tests:** backend 296 passed; frontend 155 passed (1 new, 3 updated); build clean; hero e2e test passes against the branch on port 8001.
- **Browser check** (a copy of the database on port 8001): the page opens with all 11 attributes unticked and both buttons disabled. The screenshot script now ticks every attribute first; the clustering screenshot was retaken.
- **Deviations:** not part of the original plan; added as Tasks 36 and 37 after a design session with the owner (D142).
- **Open issues:** none.
- **Next:** Task 37 (bulk price change as an amount or a percentage). First step: from an up-to-date `main`, create the branch `task-37-percent-price-change`.

## Task 37: Bulk price change as an amount or a percentage (2026-12-08)

- **Branch / PR:** `task-37-percent-price-change`, https://github.com/igor-tregub/pricing-lab/pull/23
- **Built:** `PriceOverride` gains `fee_delta_pct` and `fx_delta_pct` (percent units), one form per field; `resolve_prices` and the UI preview apply them with the same half-up rounding (fee to the cent, FX to a whole bps). The bulk row of each variant's price table has a € | % and a bps | % switch (new `UnitToggle` in `components/ui` and the style guide); switching clears that field, and a saved % reopens on %. The readout states "all corridors: fee +10.0%, FX +3.0%".
- **Tests:** backend 312 passed (16 new); frontend 171 passed (16 new); build clean; lint shows only the two existing warnings; hero e2e test passes against the branch on port 8001.
- **Browser check** (a copy of the database on port 8001): on a copy of experiment 8, fee +10% previewed €0.99 → €1.09, €1.49 → €1.64, €1.99 → €2.19; FX +3% previewed UK→PL 45 → 46 bps once its own FX was cleared, while corridors with their own FX kept it. It ran; the readout said "all corridors: fee +10.0%, FX +3.0%; …"; duplicating it reopened both switches on % with 10 and 3. The setup screenshot was retaken.
- **Deviations:** the editor test does not check the spec sent to `/api/experiments/validate`, because validation only runs once the whole form is valid; the % fields are covered by the `setBulk` unit tests and the backend round trip instead. `NumberCell` suffixes no longer wrap ("± €" broke onto two lines in a narrow window).
- **Open issues:** none.
- **Next:** none in the plan.

## Task 38: Variant prices as a list of change rules (2026-12-08)

- **Branch / PR:** `task-38-price-change-rules`, https://github.com/igor-tregub/pricing-lab/pull/24
- **Built:** a variant's prices are now an ordered list of rules (`PriceChange`: corridors or all, fee or FX, new price / ± amount / ± %, value), applied top to bottom. Specs saved with the old `overrides` are read as rules everywhere they leave the store, so old readouts and duplicates keep working with no migration. Rules that change nothing get a warning. The editor's price table is replaced by `PriceChangeList`: rule rows with move up/down and remove, and a read-only result table showing "€0.99 → €1.29 (+€0.30, +30.3%) · rule 3". The readout lists the rules. `PriceOverrideTable` and Task 37's `UnitToggle` are gone.
- **Tests:** backend 328 passed (stored readouts and calibration unchanged); frontend 183 passed; build clean; lint shows only the two existing warnings; hero e2e test passes against the branch on port 8001.
- **Browser check** (a copy of the real database on port 8001):
  - the experiment list and experiment 8's readout read from old-shape specs;
  - duplicating experiment 8 opened its six per-corridor FX prices as six rules;
  - after replacing them with all FX +3%, UK→PL FX +5 bps and UK→PL, UK→RO fee €1.29, UK→PL showed €1.29 (rule 3) and 45 → 51 bps (rules 1, 2), and moving rule 2 up gave 52 bps;
  - a zero rule showed "A: rule 4 changes nothing.";
  - the experiment ran and the readout listed the rules in order.
  - The setup screenshot was retaken.
- **Deviations:** a new rule starts blank instead of 0, and the editor reports "A rule n needs a value." or "… needs at least one corridor." The corridor choice is a scope select (All / Chosen corridors) plus a checkbox list instead of a popover (D147).
- **Open issues:** a just-added blank rule shows "needs a value" at once, because any price edit marks the variants section as touched.
- **Next:** none in the plan.
