# Build decisions

Every decision taken while building the prototype that the spec and the plan didn't already settle: gaps filled, plan steps changed, or choices between options. They're grouped by task, in build order.

- **Spec:** `Docs/Pricing Prototype - Decision Log.md`. It holds the product decisions made before the build and is not edited here.
- **Plan:** [`Docs/superpowers/plans/2026-12-03-pricing-prototype.md`](superpowers/plans/2026-12-03-pricing-prototype.md).
- **Decided by:** **Owner** is the product owner; **Claude** is the coding agent, which decides within the spec and the plan and records the decision here.
- Each entry gives the decision, **why**, and **if wrong**: what it would cost to revisit.
- **Keeping it current:** every task's PR adds its decisions here, in the same PR (see the team workflow in the plan and in `CLAUDE.md`).

---

## Before Task 0: Planning

Choices made while shaping the plan and the design system, before any code.

**D1. The design system is a canvas plus a written spec.** The visual reference is a Claude design canvas (colour, type, components, readout, Venn and UpSet boards). Its source files are copied to `Docs/design-system/`, and Task 1b turns it into a written spec that the code follows.
- Why: the coding agent can't open the private canvas, so the plan must say everything the code needs.
- If wrong: none; the canvas stays a reference.
- Decided by: Claude, approved by Owner.

**D2. All money in the design is in euros.** The canvas switched from £ to €, pence to cents, and "GBP-equivalent" to "EUR".
- Why: the plan's Global Constraints say all money is EUR.
- If wrong: none.
- Decided by: Owner.

**D3. Add Task 16b, Monte Carlo validation of the experiment engine.** It covers A/A false positives, CI coverage against the simulator's ground truth, detection rate against predicted power, bias, and how much CUPED narrows the CI.
- Why: it shows the readout's verdicts can be trusted across many runs, not just one, which is a strong point when presenting the prototype.
- If wrong: about a day of work.
- Decided by: Owner, proposed by Claude.

**D4. A product-team workflow on GitHub.** One branch and one PR per task; the owner squash-merges; the repo is private until the showcase (Task 22); progress lives in `Docs/PROGRESS.md`.
- Why: it simulates how a product team ships, and lets work survive a cleared context.
- If wrong: slower, but each step is reviewable.
- Decided by: Owner.

**D5. The agent builds inline, one task at a time, and reviews its own work.** No separate reviewer agent per task.
- Why: the owner hasn't asked for subagents. Each PR's tests, plus the owner's review, are the gate.
- If wrong: a self-review can miss what a fresh reviewer would catch.
- Decided by: Claude.

---

## [Task 0: Local tools and accounts](superpowers/plans/2026-12-03-pricing-prototype.md#task-0-local-tools-and-accounts)

Installed uv, Python 3.12, the GitHub CLI and the DuckDB CLI; created the private repo. (No PR: pushed straight to `main`.)

**D6. Install the GitHub CLI through Homebrew** instead of the `.pkg` installer the plan named.
- Why: GitHub's instructions suggested Homebrew.
- If wrong: none; its PATH line is in `~/.zprofile`.
- Decided by: Owner.

**D7. Install the optional DuckDB CLI**, for querying the database by hand.
- Why: useful for checking data.
- If wrong: none.
- Decided by: Owner.

---

## [Task 1: Repository scaffold](superpowers/plans/2026-12-03-pricing-prototype.md#task-1-repository-scaffold) · [PR #1](https://github.com/igor-tregub/pricing-prototype/pull/1)

FastAPI backend with `/api/health`, a Vite + React + TypeScript frontend, Makefile, CI and `CLAUDE.md`.

**D8. Use current package versions: React 19, react-router 8, Vite 8, Vitest 5, Tailwind 4; CI on Node 24.** The plan said React 18, router v6 and Node 20.
- Why: the current packages need Node ≥ 22.22, and the spec doesn't pin versions.
- If wrong: the plan's router v6 snippets need small changes.
- Decided by: Claude.

**D9. Keep `httpx` for the test client** despite Starlette's deprecation warning suggesting `httpx2`.
- Why: switching to a package that couldn't be verified was blocked.
- If wrong: one warning line per test run.
- Decided by: Claude.

**D10. Ignore `*.duckdb` files anywhere**, not only `data/*.duckdb` at the root.
- Why: the database lives in `backend/data/`, which the root-only pattern missed.
- If wrong: none.
- Decided by: Claude.

**D11. Wire `make seed` before the seed CLI exists.**
- Why: the Makefile is complete from the start; the command works from Task 5.
- If wrong: none.
- Decided by: Claude.

---

## [Task 1b: Design system foundations](superpowers/plans/2026-12-03-pricing-prototype.md#task-1b-design-system-foundations) · [PR #2](https://github.com/igor-tregub/pricing-prototype/pull/2)

Tailwind tokens, number formatters, eight base components and a style guide page.

**D12. Add tokens the canvas uses but the token table didn't list:**
- `line-strong` (control borders) and `muted`;
- `danger` and `danger-hover`;
- the alert border and text colours;
- a 13 px `text-control` size.
- Why: so no component needs a raw hex colour.
- If wrong: a few unused theme values.
- Decided by: Claude.

**D13. Tabs follow the WAI-ARIA keyboard pattern** (arrow keys, Home, End), found in self-review.
- Why: inactive tabs were otherwise unreachable by keyboard.
- If wrong: none.
- Decided by: Claude.

**D14. A disabled field gets a grey fill, and the barrel file is `index.ts`, not `.tsx`.**
- Why: disabled fields didn't look disabled; the barrel has no JSX.
- If wrong: none.
- Decided by: Claude.

---

## [Task 2: Corridors, economics and price validation](superpowers/plans/2026-12-03-pricing-prototype.md#task-2-corridors-economics-and-price-validation) · [PR #3](https://github.com/igor-tregub/pricing-prototype/pull/3)

The 12 corridors, gross-profit maths, and validation of a price table.

**D15. A loss-making price is reported against `field="margin"` and names the smallest losing amount**, e.g. "negative margin at €50".
- Why: the fee and the FX margin cause it together; the plan named no field.
- If wrong: the UI highlights the row rather than one input.
- Decided by: Claude.

**D16. Don't check margin when a fee or FX bound already failed.**
- Why: one clear message per cell; the plan's own test expects only the bound error.
- If wrong: none.
- Decided by: Claude.

---

## [Task 3: Market params and behaviour engine](superpowers/plans/2026-12-03-pricing-prototype.md#task-3-market-params-and-behaviour-engine) · [PR #4](https://github.com/igor-tregub/pricing-prototype/pull/4)

The behaviour engine that generates the history and simulates every experiment, with common random numbers.

**D17. Fix the plan's churn-count test**: count with `~np.isnat(...)`, not `np.isfinite(churn_date.astype(float))`.
- Why: a missing date casts to a finite number, so the plan's check was always true.
- If wrong: none.
- Decided by: Claude.

**D18. Simulate day by day, vectorised over customers**, instead of one customers × days matrix.
- Why: the matrix would need about 440 MB for 50k × 365; drawing each day's numbers in a fixed order keeps common random numbers.
- If wrong: slightly slower seeding.
- Decided by: Claude.

**D19. `churn_date` records only churn during the run**; customers who start churned keep an empty date.
- Why: a run can't know when they left.
- If wrong: history churn dates must come from the history run, which is how Task 5 does it.
- Decided by: Claude.

---

## [Task 4: Customer generator](superpowers/plans/2026-12-03-pricing-prototype.md#task-4-customer-generator) · [PR #5](https://github.com/igor-tregub/pricing-prototype/pull/5)

Synthetic customers with PRD attributes and a hidden price sensitivity.

**D20. Names are a gender-matched first name plus a last name.**
- Why: Faker's `name()` added titles and degrees ("Univ.Prof. … B.Sc.", "Mr …") and ignored gender.
- If wrong: none.
- Decided by: Claude.

**D21. British nationality is `GB`** (ISO 3166), while corridor ids keep `UK`.
- Why: the spec says ISO 2-letter codes.
- If wrong: nationality rules use "GB", not "UK".
- Decided by: Claude.

**D22. Seed Faker per locale with `seed_instance`**, from the same random generator, not the global `Faker.seed`.
- Why: no hidden global state between runs.
- If wrong: none.
- Decided by: Claude.

---

## [Task 5: Seed pipeline and database schema](superpowers/plans/2026-12-03-pricing-prototype.md#task-5-seed-pipeline-and-database-schema) · [PR #6](https://github.com/igor-tregub/pricing-prototype/pull/6)

The schema, a versioned market-params store, and a seeded 12-month history from the engine.

**D23. Raise the base send rate from 1.3 to 2.2 transfers a month**, giving 886,793 history transfers instead of 524,290.
- Why: the plan expected about 900k. The engine matched its inputs, but the estimate ignored that half the customers sign up during the year and a third churn. The Task 4 text in the plan was updated.
- If wrong: one constant (`MEAN_DAILY_RATE`).
- Decided by: Owner, after Claude found the gap.

**D24. Create the `segments` and `experiments` tables now**, with their final columns from Tasks 10 and 12.
- Why: the reseed test needs rows in them, and later tasks avoid schema changes.
- If wrong: none.
- Decided by: Claude.

**D25. Store money unrounded; round only for display.**
- Why: the Global Constraints say "rounded for display", and `revenue − cost = gp` stays exact.
- If wrong: none.
- Decided by: Claude.

**D26. A corridor's rate for the engine is the mean base send rate of its customers.**
- Why: the plan didn't define `corridor_rate`.
- If wrong: a small change to how much behaviour regresses to the corridor mean.
- Decided by: Claude.

**D27. Use `conn.execute(...)` for queries**, not `conn.sql(...).fetchone()`.
- Why: DuckDB 2.0 removed `.fetchone()` from `conn.sql` results, which later plan snippets still use.
- If wrong: none.
- Decided by: Claude.

---

## [Task 6: Customer features](superpowers/plans/2026-12-03-pricing-prototype.md#task-6-customer-features) · [PR #7](https://github.com/igor-tregub/pricing-prototype/pull/7)

One SQL query that turns transfers into per-customer behaviour features as of any date.

**D28. Windows include `as_of` and exclude their start day**: "last 365 days" is (as_of − 365, as_of].
- Why: the plan didn't say; this avoids counting a day twice.
- If wrong: counts shift by a day at the edges.
- Decided by: Claude.

**D29. `avg_amount_eur` is over the last 365 days**, like `transfers_12m`.
- Why: consistent windows.
- If wrong: none.
- Decided by: Claude.

**D30. Tenure counts as at least 1 month when computing frequency** (and at most 12).
- Why: a week-old customer who sent once shouldn't count as "4 a month".
- If wrong: new customers' frequency reads lower.
- Decided by: Claude.

**D31. Customers who sign up after `as_of` are left out.**
- Why: no future data leaks into a point-in-time snapshot.
- If wrong: none.
- Decided by: Claude.

---

## [Task 7: Base APIs](superpowers/plans/2026-12-03-pricing-prototype.md#task-7-base-apis-customers-transfers-prices-summary) · [PR #8](https://github.com/igor-tregub/pricing-prototype/pull/8)

Customers, transfers, prices and summary endpoints.

**D32. `get_conn` moves to `app/deps.py`**; `app/main.py` re-exports it.
- Why: route modules importing `main` would be a circular import.
- If wrong: none.
- Decided by: Claude.

**D33. `PUT /api/prices` updates only the corridors listed**, all-or-nothing.
- Why: the UI sends only what changed; nothing is saved if any cell is invalid.
- If wrong: none.
- Decided by: Claude.

**D34. Sorting only on an allowed list of columns; anything else returns 422.**
- Why: latent fields can't be sorted on or probed, and no user text reaches SQL.
- If wrong: none.
- Decided by: Claude.

**D35. A `page_size` above 200 is capped silently**, not rejected.
- Why: friendlier for API users.
- If wrong: none.
- Decided by: Claude.

**D36. Customer detail also returns address, signup date and churn date.**
- Why: the detail screen shows them.
- If wrong: none.
- Decided by: Claude.

---

## [Task 8: Frontend shell and base screens](superpowers/plans/2026-12-03-pricing-prototype.md#task-8-frontend-shell-and-base-screens) · [PR #9](https://github.com/igor-tregub/pricing-prototype/pull/9)

App shell with navigation, plus the Customers, Customer detail, Transfers and Pricing screens.

**D37. New `NumberCell` component: a text input with a decimal keypad**, added to the design system first.
- Why: browser number inputs showed "0,99" in a comma locale.
- If wrong: none.
- Decided by: Claude.

**D38. Price errors appear under the corridor name**, not in a trailing column.
- Why: the trailing column was off-screen on narrower windows.
- If wrong: none.
- Decided by: Claude.

**D39. The frontend has its own copy of the GP formula** (`lib/economics.ts`) for live previews; server validation stays the gate.
- Why: instant feedback while typing.
- If wrong: the preview could drift if the backend formula changes.
- Decided by: Claude.

**D40. Pricing saves only the changed rows.**
- Why: smaller requests and clearer errors.
- If wrong: none.
- Decided by: Claude.

**D41. Vite pre-bundles the main libraries** (`optimizeDeps.include`).
- Why: it stops a one-off "Invalid hook call" on the first dev load.
- If wrong: none.
- Decided by: Claude.

**D42. The Customers page shows the summary as headline cards.**
- Why: `/api/summary` existed and the canvas shows KPIs.
- If wrong: none.
- Decided by: Claude.

---

## [Task 9: Segment rules engine](superpowers/plans/2026-12-03-pricing-prototype.md#task-9-segment-rules-engine) · [PR #10](https://github.com/igor-tregub/pricing-prototype/pull/10)

Rules (attribute, operator, value) compiled to safe SQL over customer features.

**D43. A third attribute type, `boolean`, for "new customer" and "active"**, with `=` and `≠` only.
- Why: true/false fits neither "number" nor "category".
- If wrong: the editor needs a yes/no input, which it has.
- Decided by: Claude.

**D44. Compiled rules use named parameters (`$r0`, `$r1`, …) in a dict**, not a list.
- Why: the features query uses a named `$as_of`, and DuckDB can't mix named and positional parameters.
- If wrong: none.
- Decided by: Claude.

**D45. Membership functions take an optional `as_of` date.**
- Why: experiments need a point-in-time snapshot.
- If wrong: none.
- Decided by: Claude.

---

## [Task 10: Segment store, overlap and API](superpowers/plans/2026-12-03-pricing-prototype.md#task-10-segment-store-overlap-and-api) · [PR #11](https://github.com/igor-tregub/pricing-prototype/pull/11)

Saving segments, a live count preview, and exclusive overlap counts.

**D46. Overlap also returns the total number of customers.**
- Why: the charts show "in none".
- If wrong: none.
- Decided by: Claude.

**D47. Segment names are unique regardless of capitals**, and overlap ids must be distinct.
- Why: "UK" and "uk" would confuse; a repeated id is a mistake.
- If wrong: none.
- Decided by: Claude.

**D48. Only a non-draft experiment blocks deleting a segment**, checked through the experiment's `spec.segment_ids`.
- Why: a draft can be fixed; a completed readout would lose its meaning.
- If wrong: none.
- Decided by: Claude.

---

## [Task 11: Segments dashboard and editor UI](superpowers/plans/2026-12-03-pricing-prototype.md#task-11-segments-dashboard-and-editor-ui) · [PR #12](https://github.com/igor-tregub/pricing-prototype/pull/12)

Segments dashboard, rule editor with live count, and Venn and UpSet overlap charts.

**D49. Drop `@upsetjs/react` and draw the Venn and UpSet charts in-house**, to the canvas geometry.
- Why: UpSet.js is licensed AGPL-3.0, or a paid commercial licence. That would bind the public, hosted showcase. The plan's Tech Stack and Task 11 text were updated.
- If wrong: about 250 lines of chart code to maintain.
- Decided by: Claude.

**D50. The attributes endpoint also returns the allowed values for category attributes.** Gender, corridor and send country use fixed lists; nationality comes from the data.
- Why: the "in" multi-select needs them, and a small database could miss a rare value.
- If wrong: none.
- Decided by: Claude.

**D51. New design-system components `InlineSelect` and `Stat`**, added to the style guide first.
- Why: rule rows and KPI cards are shared patterns (the CLAUDE.md rule).
- If wrong: none.
- Decided by: Claude.

---

## [Task 12: Experiment model, store and validation](superpowers/plans/2026-12-03-pricing-prototype.md#task-12-experiment-model-store-and-validation) · [PR #13](https://github.com/igor-tregub/pricing-prototype/pull/13)

Experiment spec, variant price resolution, pre-launch checks, and storage that freezes completed experiments.

**D52. Pre-registration fields default to empty; launch validation reports what's missing**, rather than the model rejecting it.
- Why: drafts must be savable half-filled, and the plan lists "a missing pre-reg field" as an issue.
- If wrong: none.
- Decided by: Claude.

**D53. Issues not about one corridor use `corridor_id=""` and a spec path in `field`** (e.g. `prereg.hypothesis`).
- Why: the UI can place each message by field.
- If wrong: none.
- Decided by: Claude.

**D54. Warn when a variant overrides a corridor where no eligible customer sends.**
- Why: such an override silently does nothing.
- If wrong: none.
- Decided by: Claude.

---

## [Task 13: Stratified assignment](superpowers/plans/2026-12-03-pricing-prototype.md#task-13-stratified-assignment) · [PR #14](https://github.com/igor-tregub/pricing-prototype/pull/14)

Seeded assignment of customers to arms, stratified by corridor and new vs repeat.

**D55. When a stratum can't be split exactly, the leftover customer goes to the earlier arm** (control first).
- Why: simple and deterministic.
- If wrong: at most one customer per stratum of imbalance; ties could be randomised instead.
- Decided by: Claude.

---

## [Task 14: Power calculator](superpowers/plans/2026-12-03-pricing-prototype.md#task-14-power-calculator) · [PR #15](https://github.com/igor-tregub/pricing-prototype/pull/15)

Sample size per arm and the shortest test duration that can detect the MDE, from real history.

**D56. Variants split the non-control share equally** when working out the smallest arm.
- Why: the plan didn't say how variant shares are given to the calculator.
- If wrong: Task 17 can pass explicit shares.
- Decided by: Claude.

**D57. An optional `durations` argument** (default 7, 14, …, 84 days).
- Why: lets tests check one duration.
- If wrong: none.
- Decided by: Claude.

---

## [Task 15: Experiment runner (simulation)](superpowers/plans/2026-12-03-pricing-prototype.md#task-15-experiment-runner-simulation) · [PR #17](https://github.com/igor-tregub/pricing-prototype/pull/17)

Runs an experiment on the behaviour engine: the same customers simulated at their arm's price and at the old price, with the same luck.

**D58. The corridor send rate is the mean over every customer in the corridor**, not only those in the experiment.
- Why: it's how the seed built the history, so a customer's rate doesn't change because of who else is in the test.
- If wrong: a small shift in send rates for customers whose corridor is only partly in the test.
- Decided by: Claude.

**D59. The counterfactual keeps each customer's arm label and charges the control price.**
- Why: the readout compares each arm with the same customers at the old price, so it needs to group the counterfactual by arm.
- If wrong: Task 16 regroups it; no data is lost.
- Decided by: Claude.

**D60. `churn` lists only customers who churned during the run**; customers already churned at the start are in the population but never send.
- Why: the churn guardrail is about churn caused while the test runs.
- If wrong: Task 16 can add pre-churned customers from the database.
- Decided by: Claude.

---

## [Task 16: Analysis and verdict](superpowers/plans/2026-12-03-pricing-prototype.md#task-16-analysis-and-verdict) · [PR #18](https://github.com/igor-tregub/pricing-prototype/pull/18)

Turns a run into the readout: CUPED, winsorising and bootstrap CIs per metric, the pre-registered verdict, breakdowns and the ground-truth check.

**D61. Send rate = transfers per customer per 30 days.**
- Why: the plan names the metric but doesn't define it. Frequency is what a price change moves first; "share who sent at least once" barely moves in a long test.
- If wrong: switch the readout to the `sent_any` column, which is already computed.
- Decided by: Claude.

**D62. Churn is not winsorised** (the other secondary metrics are).
- Why: churn is 0 or 1 per customer. When fewer than 0.5% churn, the 99.5th percentile is 0 and winsorising would erase every churner.
- If wrong: none in practice; winsorising a 0/1 metric does nothing or does harm.
- Decided by: Claude.

**D63. Winsorising cut-offs are taken over the two compared arms together**, and the CUPED covariate (pre-period GP) is winsorised too.
- Why: the same cut-off in both arms keeps the comparison fair, and an extreme pre-period value shouldn't drive θ.
- If wrong: slightly different CI widths; no bias either way.
- Decided by: Claude.

**D64. Only the pre-registered guardrails can stop a test**; if none are selected, both count.
- Why: pre-registration is the point. A guardrail the PM didn't commit to shouldn't decide the verdict after the fact.
- If wrong: one argument to `verdict`.
- Decided by: Claude.

**D65. The runner records each segment's members at launch, the power suggestion and pre-period revenue.**
- Why: `build_readout` has no database connection, but needs segment names and members for the per-segment breakdown, the power suggestion at run time, and revenue for the pre-period metrics.
- If wrong: Task 17 could look these up when it stores the readout instead.
- Decided by: Claude.

**D66. "CUPED leaves the mean unchanged" is tested as the pooled mean**, with a second test that the difference between arms stays unbiased.
- Why: CUPED shifts each arm's mean slightly (that's how it removes noise), so the arm difference isn't exactly unchanged; the pooled mean is.
- If wrong: none.
- Decided by: Claude.

---

## [Task 16b: Engine validation against ground truth](superpowers/plans/2026-12-03-pricing-prototype.md#task-16b-engine-validation-against-ground-truth) · [PR #19](https://github.com/igor-tregub/pricing-prototype/pull/19)

Runs each experiment hundreds of times and scores the readout against the simulator's true effect: false positives, coverage, bias, power and CUPED.

**D67. Predicted power uses the averages across runs**: mean arm size, mean control sd (winsorised GP, no CUPED) and mean true effect.
- Why: the plan says "the run's n, the control arm's sd and the mean true effect"; these barely vary between runs, so one prediction per scenario is clearer.
- If wrong: a predicted power slightly off; the detection band is ±10 pp.
- Decided by: Claude.

**D68. `make validate` passes when every band miss has a recorded explanation** in `KNOWN_DEVIATIONS`; an unexplained miss fails it.
- Why: the plan says a miss is a finding to explain, not a failure to hide. This keeps the check strict for anything new.
- If wrong: none; an entry can be removed once its cause is fixed.
- Decided by: Claude.

**D69. GP is not winsorised; the readout estimates it with CUPED on raw GP.** Volume, revenue and send rate are still winsorised.
- Why: the Monte Carlo validation showed winsorising GP biased price effects toward zero by about 20% (−5.8 SE on +15 bps): a price change moves GP most on the largest transfers, and clipping them removed part of the gain. Without it the bias is within noise (−0.4 SE) and every scenario is within its band. CUPED already provides the variance reduction (CI about 23% narrower).
- If wrong: CIs are about 11% wider than with winsorising, and one extreme customer can move a small test more. The report keeps a "Bias if GP were winsorised" column, so the trade-off stays visible.
- Decided by: Owner, on Claude's recommendation (spec decision 16 updated to match).

---

## [Task 17: Experiments API](superpowers/plans/2026-12-03-pricing-prototype.md#task-17-experiments-api) · [PR #20](https://github.com/igor-tregub/pricing-prototype/pull/20)

The HTTP API for experiments: drafts, validation, power, running, and the frozen readout.

**D70. The list shows variant names and a `{arm: verdict}` map** (null for drafts); a deleted segment shows as "Deleted segment N".
- Why: the plan lists the fields but not their shape; this is what a list page needs without loading every readout.
- If wrong: Task 18 asks for a different shape; it's one function.
- Decided by: Claude.

**D71. The readout is served as the stored JSON, byte for byte**, from both `run` and `GET readout`; running a completed experiment is a 409, and asking for a draft's readout is a 404.
- Why: Review Focus 5. Passing it back through the model could change it if the model changes later.
- If wrong: none.
- Decided by: Claude.

**D72. The power endpoint applies the eligible share with a fixed sample** (seed 0) of the segment union.
- Why: the real sample is drawn with the experiment's seed at run time, which doesn't exist yet when the PM is designing; a fixed sample keeps the suggestion stable while they edit.
- If wrong: a slightly different sd than the run's own sample; negligible at the sizes that matter.
- Decided by: Claude.

---

## [Task 18: Experiments UI (list, setup, readout)](superpowers/plans/2026-12-03-pricing-prototype.md#task-18-experiments-ui-list-setup-readout) · [PR #21](https://github.com/igor-tregub/pricing-prototype/pull/21)

The experiment screens: the list, the six-step setup form, and the one-page readout. Milestone: demoable.

**D73. The variant price table lists all 12 corridors**, not only those the chosen segments send on.
- Why: no endpoint says which corridors a segment covers; the backend validation already warns when an override hits a corridor with no eligible customers.
- If wrong: a longer table; a small endpoint could filter it later.
- Decided by: Claude.

**D74. Checks run as you type, and Run is disabled until they settle with no errors.** Simple problems (no name, no segment, shares that aren't percentages) are caught in the browser before calling the server; the Validate button re-checks on demand.
- Why: the plan lists Validate and Run buttons; live checks mean the PM never runs into a 422 on Run.
- If wrong: one extra request per pause in typing; none in practice.
- Decided by: Claude.

**D75. `/experiments/:id` is the readout and `/experiments/:id/edit` is the draft form**; each redirects to the other by status.
- Why: a completed experiment is frozen, so its natural home is the readout; drafts have nothing to read out.
- If wrong: a route rename.
- Decided by: Claude.

**D76. Daily charts plot per customer in each arm**, not totals.
- Why: arms can have different sizes (e.g. 70/30), and totals would make the bigger arm look better.
- If wrong: none; the totals are still in the readout data.
- Decided by: Claude.

---

## [Task 19: Clustering engine](superpowers/plans/2026-12-03-pricing-prototype.md#task-19-clustering-engine) · [PR #22](https://github.com/igor-tregub/pricing-prototype/pull/22)

k-prototypes over customer features, cluster profiles, a 2D map, and rules that turn a cluster into a live segment.

**D77. Heavy-tailed numerics use a signed log**, sign(x) · log1p(|x|), before scaling.
- Why: the plan says log1p, but 90-day GP can be negative and plain log1p fails below −1.
- If wrong: none; for positive columns it is the same as log1p.
- Decided by: Claude.

**D78. Precision, recall and member count describe the rounded rules**, applied to the features, not the tree leaf they came from.
- Why: the rules are what gets saved as the segment, so their own accuracy is what the PM needs to see.
- If wrong: none.
- Decided by: Claude.

**D79. Rule clean-up:** an `eq` on a category drops any `ne` on the same attribute; repeated bounds keep the tightest; if no leaf predicts the cluster, the best-F1 leaf is used anyway.
- Why: shorter rules that say the same thing; a tiny cluster still gets a proposal.
- If wrong: none.
- Decided by: Claude.

---

## [Task 20: Clustering API and screen](superpowers/plans/2026-12-03-pricing-prototype.md#task-20-clustering-api-and-screen) · [PR #23](https://github.com/igor-tregub/pricing-prototype/pull/23)

The clustering screen: elbow, map, profile cards, and saving a cluster as a live rule-based segment.

**D80. The elbow and each run are cached in memory per app**, keyed by k, seed and the database's identity (meta seed, size and today); a run's id is a hash of that key.
- Why: the elbow takes about 30 s at 50k; re-opening the page shouldn't refit. A regenerated database gets fresh results automatically.
- If wrong: a restart loses the cache and the PM waits once more; saving needs the run again (404 explains).
- Decided by: Claude.

**D81. Up to 8 cluster colours, and clusters are numbered from 1 on screen.**
- Why: the k picker goes to 8 and the palette had 5, so colours would repeat. "Cluster 0" reads oddly to a PM.
- If wrong: none; the API still uses 0-based ids.
- Decided by: Claude.

**D82. Cards name their section after their title** (`aria-labelledby`).
- Why: screen readers can jump between named regions, and tests can find a card by its name.
- If wrong: none.
- Decided by: Claude.

---

## [Task 21: Market model settings and regeneration](superpowers/plans/2026-12-03-pricing-prototype.md#task-21-market-model-settings-and-regeneration) · [PR #24](https://github.com/igor-tregub/pricing-prototype/pull/24)

The Market model page: versioned settings for how customers respond to price, and regenerating the data from a seed.

**D83. Regenerating the data resets the market model to the defaults** (version 1), and the confirm dialog says so.
- Why: the history is always generated with the default model, so the same seed gives the same data; the seed pipeline rebuilds the settings table with it.
- If wrong: tuned settings must be entered again after a regenerate; history could instead be generated with the current settings, at the cost of "same seed, same data".
- Decided by: Claude.

**D84. The page's tighter bounds** (noise ≤ 1, baseline churn ≤ 0.02 a day, weekday factors ≥ 0) are checked by the API, and GET also returns the defaults for "Reset to defaults".
- Why: the plan's bounds; the defaults come from the backend so the page can't drift from the model.
- If wrong: none.
- Decided by: Claude.

**D85. The explainer shows live what a 10% rise, a 10% cut and +15 bps on UK→PL do** to the chance to send and the churn hazard.
- Why: the formulas alone don't say whether a setting is reasonable; the open question since Task 15 is exactly how strong the churn response should be.
- If wrong: none.
- Decided by: Claude.

---

## [Task 22: Packaging, deploy and showcase docs](superpowers/plans/2026-12-03-pricing-prototype.md#task-22-packaging-deploy-and-showcase-docs) · [PR #25](https://github.com/igor-tregub/pricing-prototype/pull/25)

One Docker image that serves the whole app, a Render blueprint, an end-to-end test, and the README for the showcase.

**D86. The app seeds its own database on first start**, controlled by environment variables; it's on for the real app and off in tests.
- Why: Render's free tier has no persistent disk, so every start must be able to build the data; locally, a fresh checkout works with `make dev` alone.
- If wrong: none; an existing database is never reseeded.
- Decided by: Claude.

**D87. The demo keeps 50,000 customers on Render's free tier.**
- Why: under a 512 MB cap the heaviest paths peak at 398 MB, so memory (the plan's test) fits.
- If wrong: the free tier's small CPU makes cold starts and the elbow chart slow; `PRICING_N_CUSTOMERS=20000` in Render speeds them up.
- Decided by: Claude.

**D88. The README is neutral about who the prototype was built for**, and the screenshots come from a fresh container via an opt-in Playwright script.
- Why: who the prototype was built for is the owner's to say publicly (see D89); reproducible screenshots can be retaken after UI changes.
- If wrong: the owner adds a line of context.
- Decided by: Claude.

**D89. Personal context stays out of the public repo**: the PRD's opening is neutral, the private background notes are kept locally only (not in the repo), and the local folder path is gone from the docs.
- Why: the repo is about to become public; it should read as a general pricing prototype.
- If wrong: the notes can be added back; they are unchanged on the owner's disk. Earlier commits still contain them until the history is rewritten.
- Decided by: Owner.

## Fix: verdict guardrails and the variant correction (after the plan) · PR to follow

Two fixes from the [best-practice assessment](Pricing%20Experiments%20-%20Best%20Practice%20Assessment.md#step-4-assessing-results): a variant could be scaled without evidence its guardrails were safe, and several variants were each tested at 5%. Decision 16 says "95% CI"; with more than one variant the intervals are now wider.

**D90. To scale, every pre-registered guardrail must be shown within its limit (non-inferiority)**: the upper end of the churn interval at most the churn limit, and the lower end of the relative send-rate interval at least minus the send-rate limit. Otherwise a GP win is "unclear". Stop is unchanged: it still needs harm past the limit with an interval clear of 0.
- Why: before, a variant reached "scale" while its churn interval still reached past the limit; production guardrails ask "can we rule out harm?", not "is harm proven?". On 28,000 UK customers over 28 days the churn interval is about ±0.45 points, so the default 0.5-point limit can still be met.
- If wrong: small tests rarely reach "scale"; widen the limit or the test, or go back to the old rule in `verdict()`.
- Decided by: Owner (asked for the fix), Claude (the rule).

**D91. Each variant's intervals are at 1 − 0.05/k for k variants (Bonferroni), and the power calculator uses α = 0.05/k.** Corridor and segment breakdowns stay at 95%; the engine validation (one variant) is unchanged except that A/A "scale" verdicts fell from 3 to 1 of 200 (D90).
- Why: with three variants at 5% each, the chance of at least one false verdict was about 14%. Bonferroni works directly on bootstrap intervals, where Holm would need p-values.
- If wrong: Bonferroni is conservative; Holm on bootstrap p-values would be slightly more powerful.
- Decided by: Claude.

**D92. `Estimate` carries its `level`, defaulting to 0.95, and the readout shows it** ("97.5% CI").
- Why: readouts are stored and never recomputed (decision 16), so readouts from before this fix have no level and were 95%; the default keeps them valid and labelled correctly.
- If wrong: none; stored verdicts from before the fix keep the old rule, by design.
- Decided by: Claude.

## [Task 23: Trust checks on the readout](superpowers/plans/2026-12-03-pricing-prototype.md#task-23-trust-checks-on-the-readout) · [PR #5](https://github.com/igor-tregub/pricing-lab/pull/5)

A "Trust checks" card on every new readout: a sample ratio check and a pre-period balance check (decision 23).

**D93. The failed-split warning reuses the existing danger `Alert`; the only new pattern is the "Untrusted" mark on `VerdictBadge`, added to the style guide.**
- Why: the banner is an alert like the readout's other warnings, so a separate component would duplicate `Alert`.
- If wrong: none; a dedicated banner can replace it later.
- Decided by: Claude.

**D94. The balance check uses the same pre-period as CUPED (the D days before the test) and the readout's bootstrap at 95%, not corrected for the number of variants.**
- Why: it is information only (decision 23); a correction would hide differences worth a look.
- If wrong: with three variants and two metrics, one of six rows may show a difference by chance; the card says so.
- Decided by: Claude.

## [Task 24: CUPED-aware power](superpowers/plans/2026-12-03-pricing-prototype.md#task-24-cuped-aware-power) · [PR #6](https://github.com/igor-tregub/pricing-lab/pull/6)

The power calculator plans with the CUPED variance and shows the plain plan next to it (decision 24).

**D95. ρ is estimated separately for each candidate duration D**, from the two D-day windows of history that end today.
- Why: the readout's CUPED covariate is the D days before the test, so the windows match what the readout will use; ρ varies with D (on "UK all": 0.36 at 7 days, 0.73 at 84).
- If wrong: a history window can be unusual (December, payday timing) and overstate ρ; the plain duration is shown for comparison.
- Decided by: Claude.

**D96. `required_per_arm_plain` is reported at the suggested duration, and `duration_days_plain` is the shortest duration that would be enough without CUPED** (None when none up to 84 days is).
- Why: the first shows the saving at the same duration; the second gives the form its "Without CUPED: M days".
- If wrong: none; both come from the same loop.
- Decided by: Claude.

**D97. The new `PowerSuggestion` fields have defaults**, so readouts stored before this task (which embed the suggestion) still load.
- Why: stored readouts are never recomputed (decision 16).
- If wrong: none.
- Decided by: Claude.

## [Task 25: Churn-aware annualised impact](superpowers/plans/2026-12-03-pricing-prototype.md#task-25-churn-aware-annualised-impact) · [PR #7](https://github.com/igor-tregub/pricing-lab/pull/7)

A 12-month GP impact projected from the test data, scaled to the whole segment, shown as a range between two churn scenarios, with the true 12-month effect in the ground truth (decisions 25, 26 and 31).

**D98. Finding: a single constant-churn projection overstated the loss from price rises about 3×.** On 200 runs of +15 bps it projected −€9.00 per customer against a true −€2.44 and covered the truth in 56% of runs (band 85–98.5%). For −15 bps it was close (−€5.97 vs −€5.51).
- Why: the effect is a small difference between two large per-arm projections (about €50 each), so a few percent of bias in one arm becomes a large error. Two causes, measured on simulated years: the test's December runs about 20% above the year (inflating both arms), and in the variant price-sensitive customers leave first, so survivors churn less (0.0030 → 0.0026 a day) and send more; mean sensitivity of survivors falls from 1.34 to 1.03 over the year. Splitting by pre-period GP didn't fix it: churners had higher GP, not lower.
- If wrong: n/a, measured.
- Decided by: Claude (diagnosis); the owner chose the fix (decision 31).

**D99. The fading scenario fades the variant's churn difference linearly to zero over 90 days after the test**, keeping it at full strength during the test itself.
- Why: the test observed the full difference; 3 months matches the owner's choice. GP per active day isn't faded; only churn.
- If wrong: the true path depends on how sensitivity is spread; the range is reported, not a point. On 50k customers, 84 days, +30 bps, the truth (−€7.24) fell just outside the two point estimates (−€15.77 and −€8.94), though inside their CIs.
- Decided by: Claude.

**D100. The season factor is GP per active customer-day in the test's dates one year earlier, divided by the same over the whole year of history**, for the experiment's customers; active means signed up and not yet churned.
- Why: observable from history, as a real team would do it. It came out at 1.21 for the 28-day December validation runs and 1.06 for an 84-day run.
- If wrong: a market change since last year would make last year's season a poor guide; the factor is shown in the readout data.
- Decided by: Claude.

**D101. Validation scores the range by its envelope (the lower of the two CI lows to the higher of the two CI highs), with a band of at least 85% and no upper bound**, and also reports how often the truth falls between the two point estimates.
- Why: a range is meant to be wide; an upper bound would penalise honesty. The between-points share (73.5% for +15 bps, 24% for −15 bps) shows where the truth sits.
- If wrong: an envelope that always covers would pass trivially; the between-points share and the per-scenario means in the report guard against that.
- Decided by: Claude.

## [Task 26: Price elasticity and the GP curve](superpowers/plans/2026-12-03-pricing-prototype.md#task-26-price-elasticity-and-the-gp-curve) · [PR #8](https://github.com/igor-tregub/pricing-lab/pull/8)

A "Price response" card: each variant's price change and elasticity of transfers, and with two or more variants a GP curve with the best price; the true curve in the ground truth (decisions 27 and 28).

**D102. The curve's points are CUPED-adjusted GP per customer, with θ pooled over all arms, relative to control's mean.**
- Why: CUPED narrows the per-arm means as in the readout, and pooling keeps every arm on the same adjustment so their differences stay unbiased.
- If wrong: none; with no pre-period signal CUPED changes nothing.
- Decided by: Claude.

**D103. The best price's CI is reported only when at least half the bootstrap draws have a peak (c < 0)**; its ends can fall outside the tested range, while the point is shown only inside it.
- Why: with a nearly straight curve most draws have no peak, and a CI over the few that do would look precise when it isn't.
- If wrong: the card says "the bootstrap couldn't pin down a range" and still shows the point.
- Decided by: Claude.

**D104. The true curve scales every experiment customer's fee and FX margin by 1 + x for x from −30% to +30% in 5% steps over the test's days; the true best is the grid point with the highest GP**, labelled "or more" or "or less" at the grid's edge.
- Why: scaling both parts scales the total price by exactly 1 + x, the same measure as an arm's price change; the grid keeps the cost to 13 totals-only simulations (6.2 s for 50k customers, 84 days, three variants, peak 406 MB).
- If wrong: a finer grid would place the true best more precisely; at 5% steps it is within 2.5 points.
- Decided by: Claude.

**D105. The card states that it covers the test's days only and that the 12-month range can point the other way.**
- Why: on "UK all" the 28-day curve peaks near +22%, while the 12-month range for +15 bps is negative; a reader should not take the short-term best price as the answer.
- If wrong: none.
- Decided by: Claude.

## [Task 27: Clustering attribute selector and on-demand elbow](superpowers/plans/2026-12-03-pricing-prototype.md#task-27-clustering-attribute-selector-and-on-demand-elbow) · [PR #10](https://github.com/igor-tregub/pricing-lab/pull/10)

The user picks the clustering attributes and asks for the elbow chart with a button (decision 32).

**D106. k-means and k-modes get the same preparation and seeds as k-prototypes:** numerics log-transformed where heavy-tailed and standard-scaled, `n_init=3`, Cao initialisation for k-modes, fitted on the same seeded sample. Elbow costs are comparable only within one selection, not across algorithms.
- Why: changing the selection should change only which columns count, not how they are treated.
- If wrong: none for the user; a different scaling would move cluster borders slightly.
- Decided by: Claude.

**D107. With all 11 attributes a run keeps its old id; other selections add the attributes, in canonical order, to the id.**
- Why: the same selection in any order is the same clustering, and existing ids stay valid.
- If wrong: none; ids are in memory only.
- Decided by: Claude.

**D108. With a single attribute the map puts every customer on one line (y = 0).**
- Why: PCA can't make two components from one column.
- If wrong: none.
- Decided by: Claude.

**D109. The waiting messages depend on the algorithm:** about 30 seconds for the elbow only with k-prototypes; "a few seconds" otherwise.
- Why: on 50k customers k-means and k-modes take under a second, k-prototypes about 30 s for the elbow and 11 s for a run.
- If wrong: none.
- Decided by: Claude.

**D110. The page uses mutations, not cached queries, for the elbow and the run; the server keeps a run in memory only so its clusters can be saved.**
- Why: the owner asked for no caching; saving a cluster needs the run's proposed rules.
- If wrong: returning to an earlier selection recomputes it.
- Decided by: owner (no caching), Claude (keeping runs for saving).

## [Task 28: 12-month true GP curve](superpowers/plans/2026-12-03-pricing-prototype.md#task-28-12-month-true-gp-curve) · [PR #12](https://github.com/igor-tregub/pricing-lab/pull/12)

The ground truth adds a true GP curve over 365 days with its own true best price, next to the curve over the test's days (decision 33).

**D111. The 12-month curve is drawn in the darkest ink as a dotted line, and the test-period curve keeps its grey dashes; the legend names them "True curve, test period" and "True curve, 12 months".**
- Why: both are ground truth, so neither takes an arm colour or the fitted curve's blue; a different dash pattern and shade tells them apart without a new token.
- If wrong: a new chart colour in `lib/tokens.ts` and `index.css`.
- Decided by: Claude.

**D112. One sentence gives both true best prices ("+30.0% or more over the test's 28 days, 0.0% over 12 months"), each with "or more" / "or less" at the grid's edge; readouts stored before Task 28 keep the old sentence.**
- Why: the gap between the two is the point of the feature, so they sit side by side; the edge labels work as before.
- If wrong: none.
- Decided by: Claude.

**D113. The 12-month curve runs its own 13 simulations instead of reusing the true 12-month effect's.**
- Why: that effect simulates each arm at its own price; the curve needs everyone at each grid price. On 50k customers, 84 days, three variants the readout takes 9.9 s (3.2 s for the new curve) with a peak of 428 MB, under the 450 MB limit.
- If wrong: one simulation pass that records totals at both the test's end and day 365 would roughly halve the cost of the two curves.
- Decided by: Claude.

## [Task 29: CUPED in the 12-month projection](superpowers/plans/2026-12-03-pricing-prototype.md#task-29-cuped-in-the-12-month-projection) · [PR #14](https://github.com/igor-tregub/pricing-lab/pull/14)

The 12-month projection adjusts each customer's test GP with CUPED on their pre-test GP before computing GP per active customer-day (decision 34).

**D114. CUPED is applied inside `project_annual` whenever the frame has `gp_pre`, with θ computed once on both arms pooled; the bootstrap resamples the adjusted values without re-estimating θ.**
- Why: the same method as the main GP result, so the two stay consistent; the readout and the validation already pass `gp_pre`, so no caller changes.
- If wrong: re-estimating θ in each bootstrap draw would widen the CIs slightly; the validation's coverage (100% and 98%) leaves room for it.
- Decided by: Claude.

**D115. The baseline for the before-and-after validation comparison is a clean checkout of `main`, not a run started on the task branch.**
- Why: a run started before the edit imported the new code partway through (the calibration step starts after the slow test), so its figures were already the new method's; the clean run matches the committed report exactly.
- If wrong: none; the comparison below uses the clean run.
- Decided by: Claude.

Validation, before → after (200/200/100 runs): 12-month range covers the truth A/A 96.5% → 96.5%, +15 bps 99.5% → 100%, −15 bps 98.0% → 98.0%; CI width, lasting scenario, −12% to −13%, fading scenario, −20% to −21%; spread of the projection's error around the truth −9% to −25%; mean error unchanged (e.g. +15 bps lasting −€5.01 → −€5.02): CUPED removes the luck of the split, not the churn scenarios' own assumptions.

## [Task 30: Readout summary, form fixes and missing UI components](superpowers/plans/2026-12-03-pricing-prototype.md#task-30-readout-summary-form-fixes-and-missing-ui-components) · [PR #15](https://github.com/igor-tregub/pricing-lab/pull/15)

From a design critique of the running app: the readout opens with the result, form errors wait for the user, control borders pass a visible contrast, and checkboxes, icon buttons, tables and empty states come from the UI kit (decision 35).

**D116. A `Disclosure` component joins the UI kit for the folded "Trust checks" and "What was planned" sections: a card whose title is a button with `aria-expanded`, and a one-line summary shown open or closed.**
- Why: the plan named the folding but no component for it; a button keeps the state in React, so it is testable and looks like the other cards, where a native `details` would not.
- If wrong: swap to `details`/`summary`; the props stay the same.
- Decided by: Claude.

**D117. Run stays enabled on a fresh form. Pressing it with problems shows every error, scrolls to "6. Checks", disables Run and shows "N to fix" beside it, linking there; Run comes back as the errors are fixed. Each field's error also shows under the field once it is left.**
- Why: the owner chose errors after leaving a field or pressing Run; a button disabled from the start can't be pressed to reveal them. Errors next to the field are found faster than in a list at the bottom. If Run is pressed while validation is still catching up with the last keystroke, the run is sent: the server checks again and any issues show in Checks.
- If wrong: none; the server still refuses an invalid run.
- Decided by: owner (when errors show), Claude (how Run behaves).

**D118. The backend returns reason codes; the page writes the sentence from them and the variant's own numbers, and adds a guardrail line when no guardrail decided the verdict ("Both guardrails were shown to stay within their limits", "Neither guardrail was breached").**
- Why: the codes come from the same tests as the verdict, so they can't disagree; numbers and wording stay a frontend concern, as for the rest of the readout.
- If wrong: none; readouts stored earlier show the general sentence.
- Decided by: Claude.

**D119. A money range or interval uses one scale for both ends: if either end is €10,000 or more, both are abbreviated, with amounts under €1,000 in whole euros ("−€18.2k to €2.28k", "[−€12.3k, +€450]").**
- Why: the critique found "−€18.2k to €2,284.41"; per-customer amounts keep cents as before.
- If wrong: none.
- Decided by: Claude.

**D120. "Edit" on the Segments list stays a link, styled with `iconButtonClass`; "Delete" is an `IconButton`.**
- Why: Edit navigates, so it must stay a link; it should still look and size like the button beside it.
- If wrong: none.
- Decided by: Claude.

**D121. Empty lists inside a `DataTable` (segments, experiments, a customer's transfers) keep their in-table message; `EmptyState` is used where a list sits outside a table (the segment picker on a new experiment).**
- Why: an empty table row already says what is missing in place; a second pattern there would add nothing.
- If wrong: `DataTable` can take an `EmptyState` as its `empty`.
- Decided by: Claude.

**D122. The summary shows each variant's GP change and 12-month range again in its card below; the card no longer repeats the verdict sentence.**
- Why: the summary answers "what happened", the card holds the detail; repeating the two headline numbers keeps the card readable on its own when reached by "Details".
- If wrong: drop the tiles from the card.
- Decided by: Claude.

**D123. The README screenshots of the readout and the setup page are retaken in this PR, after rebasing on the merged Task 29.**
- Why: Task 29 changes the 12-month figures on the readout, so the screenshots wait until both are in.
- If wrong: none.
- Decided by: Claude.

## [Task 31: Readout story, section helpers and the experiment guide](superpowers/plans/2026-12-03-pricing-prototype.md#task-31-readout-story-section-helpers-and-the-experiment-guide) · [PR #16](https://github.com/igor-tregub/pricing-lab/pull/16)

The readout is regrouped into six chapters, every section gets a plain description and a "How to read this" helper, and a new Experiment guide explains the steps, the concepts and how to read a result, from one content file (decision 36).

**D124. The help button and panel are built into `Card` and `Disclosure` (`description`, `help` props), from shared `HelpButton`, `HelpPanel` and `Description` parts, instead of a separate `Help` component wrapped around a card.**
- Why: the button sits in the card's title row and the panel under its description, so the card has to lay them out; props keep every section's markup the same.
- If wrong: none; the parts can be used on their own.
- Decided by: Claude.

**D125. In the guide, a section's key ideas are links to the glossary in part 2 rather than the full definitions; the readout's helpers keep the full definitions.**
- Why: part 2 of the same page already defines every term; repeating them under each of the 11 sections made the page about three times longer. A helper on the readout must stand on its own.
- If wrong: pass `inGuide={false}` in the guide.
- Decided by: Claude.

**D126. The guide scrolls to `#read-<section>` itself after it renders.**
- Why: the browser tries to scroll before the single-page app has drawn the guide, so "More in the experiment guide" landed at the top.
- If wrong: none.
- Decided by: Claude.

**D127. Each variant's evidence card carries the same description and helper; the technical notes under the cards and sections (CI level, CUPED, winsorising, "Not pre-registered …") moved into the helpers, and the Price response card's elasticity note into the glossary.**
- Why: a reader can land on any variant's card from "Details"; the owner asked for the technical notes to move into the helpers. Each metric row still shows its own CI level.
- If wrong: none.
- Decided by: owner (notes into helpers), Claude (helper on every variant card).

**D128. The Result card's dividers between variants are drawn by position, not by `first:`.**
- Why: the card's title row is the first child, so `first:` never matched and a line appeared under the title; the same applies to the new 12-month section.
- If wrong: none.
- Decided by: Claude.

**D129. The 12-month section shows the two churn scenarios as separate tiles per variant (label, total, CI, what it assumes) instead of one range with both scenarios in a sentence; the Result card keeps the range.**
- Why: the owner found the two scenarios hard to read in one sentence. The help now says how to read them together, and that the verdict doesn't use them.
- If wrong: none.
- Decided by: owner.

**D130. The side panel is split into two always-open groups with small labels: Experiment (Segments, Clustering, Experiments, Experiment guide, Market model) first, then Data (Customers, Transfers, Pricing); the app opens on Experiments instead of Customers. All README screenshots were retaken with it.**
- Why: the owner asked to separate the experiment workflow from the data behind it; Segments sits with the experiment work it feeds, and Transfers with the data. Eight items need no folding.
- If wrong: none; the groups are one list in `App.tsx`.
- Decided by: owner (groups, order, start page), Claude (labels, no folding).

## [Task 32: UX review fixes: menu, actions, price table and readable rules](superpowers/plans/2026-12-03-pricing-prototype.md#task-32-ux-review-fixes-menu-actions-price-table-and-readable-rules) · [PR #18](https://github.com/igor-tregub/pricing-lab/pull/18)

The critical and moderate findings of a design critique of menus, buttons and descriptions, fixed.

**D131. The side panel is grouped by job: Test (Segments, Clustering, Experiments), Configure (Pricing, Market model), Data (Customers, Transfers, Regenerate data); Experiment guide moves to the footer above Style guide. Replaces D130's groups; the app still opens on Experiments.**
- Why: Pricing sets the price every control arm is charged, so it is a setting, not data; Market model held a data-destroying action; the guide sat between working pages.
- If wrong: the groups are one list in `App.tsx`.
- Decided by: owner (fix the critique's findings), Claude (group names, footer).

**D132. Regenerate data is its own page under Data, with a danger alert above the form, instead of a card at the bottom of Market model.**
- Why: it deletes every experiment and resets the market model; it shouldn't sit beside everyday settings, and the menu now names it.
- If wrong: none; the confirmation dialog is unchanged.
- Decided by: Claude.

**D133. A proposed cluster rule that splits `days_since_last` above `NEVER / 2` becomes `transfers_12m = 0` (or `> 0`); it is the one rule that may use an attribute outside the selected ones.**
- Why: the tree splits halfway between the real maximum (≤ 365) and the never-sent value 9999, giving "Days since last transfer > 5200". With 365 days of history, no transfers in 12 months is the same set of customers.
- If wrong: if history ever goes beyond 12 months, use a "has sent" attribute instead.
- Decided by: Claude.

**D134. New `POST /api/segments/corridors` gives members per corridor for the union of the chosen segments; the experiment form prices only those corridors, says how many it hides, and takes the union size from it.**
- Why: prices on corridors with no customers in the test don't matter. It also fixes the union shown for two or more segments, which was the whole customer base (`overlap.customers`), not the union.
- If wrong: none; with no segment picked every corridor shows.
- Decided by: Claude.

**D135. Variant price cells have no placeholder; "Δ fee" and "Δ FX" become "New fee" and "New FX", showing the resulting price and its change, e.g. "€1.09 (+€0.10)".**
- Why: the grey default in an empty cell read as a value already entered; the new columns show what each corridor will charge, bulk change included.
- If wrong: none.
- Decided by: Claude.

**D136. The New experiment header is sticky (`PageHeader sticky`, in the style guide), and the Checks card loses its Validate button.**
- Why: Run experiment was only at the top of a long form; validation already runs as the form changes and again on Run.
- If wrong: none.
- Decided by: Claude.

**D137. A readout stored without reasons says "Saved before reasons were recorded. The rule for <verdict>: …"; the reasons aren't recomputed.**
- Why: readouts are frozen (Review Focus 5); without the label the general "X, or Y" sentence read as what happened.
- If wrong: re-run the experiment's spec as a new experiment to get its reasons.
- Decided by: Claude.

**D138. Every menu item has a 16 px Lucide icon (Segments, Clustering, Experiments, Pricing, Market model, Customers, Transfers, Regenerate data, Experiment guide); group headers have none and are drawn in `ink-subtle`. `ink-subtle` is now also allowed for small-caps labels.**
- Why: the owner found headers and items too alike, as both were `ink-muted` and only 16 px apart; of three options drawn (quieter headers, dividers, icons), the owner chose icons.
- If wrong: the icons are one field per item in `App.tsx`.
- Decided by: owner (icons), Claude (which icons, grey headers).

## [Task 33: Venn diagram to scale](superpowers/plans/2026-12-03-pricing-prototype.md#task-33-venn-diagram-to-scale) · [PR #19](https://github.com/igor-tregub/pricing-lab/pull/19)

The Venn circles are sized by segment, with overlaps to scale where the geometry allows.

**D139. The Venn is area-proportional: circle areas match segment sizes; two circles are placed so their overlap area matches too (exact); with three, each pair is placed the same way and the third circle by triangulation, so only circles and pairs are to scale. A count goes inside its region only when the whole number fits there; otherwise it sits outside the circles in a bordered pill, with a leader line from the region's deepest point. Leaders cross no count and keep 14 px from each other; every placement order is tried, so the result doesn't depend on the order regions arrive in. Regions with no customers are listed below the diagram. Replaces the canvas's equal circles (D49).**
- Why: the owner asked for segments at scale, and for counts that don't fit to be shown outside. Three circles can't match all seven regions in general, so the caption says the overlaps are approximate and the counts stay exact. The circles shrink to leave room when any count goes outside.
- If wrong: an optimiser over all seven regions (as in venn.js) would get closer for three segments; the layout is one function in `lib/venn.ts`.
- Decided by: owner (to scale; counts that don't fit outside), Claude (method, leader rules, captions).

## [Task 34: Relative intervals and guardrail checks on the evidence rows](superpowers/plans/2026-12-03-pricing-prototype.md#task-34-relative-intervals-and-guardrail-checks-on-the-evidence-rows) · [PR #20](https://github.com/igor-tregub/pricing-lab/pull/20)

Each evidence row shows the interval in % too, and a guardrail row says where its worst end falls against the limit.

**D140. Every evidence row gives its interval in its own units and in %; a row for a pre-registered guardrail adds one line comparing the interval's worst end with the limit, in the unit the verdict checks (send rate in %, churn in points). No limit marker is drawn on the bar.**
- Why: the verdict's sentence quoted the relative lower bound (−5.8%), which no row showed. A marker on the bar would need the relative limit turned back into transfers through the control's mean, which isn't exact; the line states the check the verdict makes.
- If wrong: none; the line is one component.
- Decided by: owner (show the % interval), Claude (guardrail line instead of a marker).

## [Task 35: Duplicate an experiment](superpowers/plans/2026-12-03-pricing-prototype.md#task-35-duplicate-an-experiment) · [PR #21](https://github.com/igor-tregub/pricing-lab/pull/21)

Any experiment can be copied as a new draft, changed and run.

**D141. Duplicate copies the whole spec, seed included, into a new draft named "Copy of <name>", and opens it in the editor. It is offered on the readout and on every row of the Experiments list.**
- Why: keeping the seed puts the same customers in the same arms, so a changed copy differs from the original only by the change. The editor already handles saving and running a draft, so no new screen is needed.
- If wrong: to get a fresh split instead, the copy would need a new seed; the spec already carries one, so it's a one-line change in the endpoint.
- Decided by: owner (duplicate, change, run), Claude (keep the seed, where the buttons go, the name).

## [Task 36: Clustering attributes start unselected](superpowers/plans/2026-12-03-pricing-prototype.md#task-36-clustering-attributes-start-unselected) · [PR #22](https://github.com/igor-tregub/pricing-lab/pull/22)

Clustering step 1 starts with nothing ticked, and the shortcut buttons go.

**D142. The Clustering attributes start unselected, and `CheckboxGroup` loses its "All" button and preset shortcuts. The segment rule editor is unchanged.**
- Why: the owner wants the attributes to be a deliberate choice rather than a default everyone runs with. Clustering is the component's only user, so the buttons are removed from the component instead of hidden behind a prop.
- If wrong: a future multi-select that wants shortcuts would add the prop back; the old version is in git.
- Decided by: owner (start empty, remove both buttons), Claude (remove from the shared component).

## [Task 37: Bulk price change as an amount or a percentage](superpowers/plans/2026-12-03-pricing-prototype.md#task-37-bulk-price-change-as-an-amount-or-a-percentage) · [PR #23](https://github.com/igor-tregub/pricing-lab/pull/23)

A variant's bulk price change can be given per field as an amount (€ or bps) or as a percentage.

**D143. The % is stored in the spec as `fee_delta_pct` / `fx_delta_pct` and applied per corridor, rounded half up: the fee to the cent, FX to a whole bps. The backend and the UI preview use the same formula, and the backend avoids Python's `round()`.**
- Why: the owner wants the intent ("FX +3%") kept for editing, duplicating and the readout, and FX margins stay whole bps (Global Constraints). Python's `round()` rounds .5 to even, so 50 bps +1% would preview 51 and charge 50.
- If wrong: fractional bps would need the integer-bps rule changed across pricing, validation and display.
- Decided by: owner (% on fee and FX, saved as %, round to whole bps, no extra cap), Claude (half-up formula shared by both sides).

**D144. The % fields are accepted on any override by the API, but the UI offers them only on the bulk row; each bulk field has its own € / bps | % switch, starting on € / bps, and switching clears that field.**
- Why: the owner chose the bulk row only and one switch per field. Restricting the API to the bulk override would add a rule nothing needs. Clearing on switch stops "5" silently changing meaning from 5 bps to 5%.
- If wrong: corridor rows could get the switch later with no backend change.
- Decided by: owner (bulk row, per-field switch, default unit, clear on switch), Claude (API accepts it on any override).

## [Task 38: Variant prices as a list of change rules](superpowers/plans/2026-12-03-pricing-prototype.md#task-38-variant-prices-as-a-list-of-change-rules) · [PR #24](https://github.com/igor-tregub/pricing-lab/pull/24)

A variant's prices become an ordered list of change rules over a read-only result table.

**D145. A variant's prices are saved as `changes`, an ordered list of `{corridor_ids, field, method, value}` (empty `corridor_ids` = all targeted corridors). Specs saved with the old `overrides` are converted when read, in the model, so the store, the API and duplicates only ever hand out `changes`. Stored readouts are never touched.**
- Why: the owner chose one field per rule and a shape that matches the screen. Converting on read keeps every completed experiment working without a database migration, and keeps its prices identical: the old order (bulk first, then corridor) becomes the rule order.
- If wrong: a migration could rewrite stored specs once; the converter would then be removed.
- Decided by: owner (list of corridors, one field per rule, new shape), Claude (convert in the model's before-validator; fee before FX within one old override).

**D146. Rules apply in list order: a new price replaces, ± amount and ± % build on the price so far. A rule gets a non-blocking warning when none of its corridors is targeted, its change is 0, or later new prices on the same field cover every targeted corridor it does.**
- Why: the owner chose list order with reordering, and a warning for rules that do nothing. The result table names the rules behind each price (those since the last new price), so the order is visible.
- If wrong: "specific wins" would need a sort before applying; the warnings would need to follow it.
- Decided by: owner (list order, warn), Claude (the three warning cases and their wording).

**D147. In the editor, a new rule starts as all corridors · FX margin · ± amount with a blank value, and the corridor choice is a scope select (All / Chosen corridors) with a checkbox list. Task 37's `UnitToggle` is removed, as nothing uses it.**
- Why: a blank value can't pass as a silent 0 (the editor asks for one), and the scope select plus checkboxes reuses existing components instead of a new popover pattern.
- If wrong: a popover multi-select would be a new `components/ui` pattern; the rule row would swap its checkbox list for it.
- Decided by: Claude.
