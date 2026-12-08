# Pricing Prototype Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Team workflow: one branch and one pull request per task (REQUIRED).** The work simulates a product team's flow on GitHub. The context may be compacted or cleared between tasks, so progress must live in files, not only in chat.
> 1. **Before starting a task:**
>    - `git switch main && git pull`, then read `Docs/PROGRESS.md` and this plan's checkboxes to see where work stands;
>    - check the previous task's PR is merged; if not, stop and tell the user;
>    - create the task branch: `git switch -c task-NN-<short-name>` (e.g. `task-02-pricing-economics`).
> 2. **During the task:** commit on the task branch only, never on `main`. The "Commit with …" lines in each task are the commit messages.
> 3. **After finishing the task, on the task branch:**
>    - tick its checkboxes in this plan;
>    - append an entry to `Docs/PROGRESS.md` with: task number and name, branch, PR link, what was built (2–4 lines), test results (pass/fail with counts), deviations from the plan, open issues or questions, and the next task with its first step;
>    - add this task's section to `Docs/build-decisions.md`: the task name linked to its plan section, the PR link, a one-line description, and each decision as `D<n>` (continuing the numbering) with the decision, **Why**, **If wrong** and **Decided by**. A task with no decisions gets the section with "No decisions beyond the plan.";
>    - commit, then `git push -u origin <branch>`;
>    - open a PR with `gh pr create --base main`. Title = the task's commit message. Body: what changed, how it was tested (commands and results), deviations, and a link to the task in this plan;
>    - wait for CI on the PR (`gh pr checks --watch`). If it fails, fix on the same branch and push again.
> 4. **Stop.** Post the same short summary and the PR link in chat, and wait. The user reviews and **squash-merges the PR on GitHub**; the agent never merges. Never start the next task until the user says so.
> 5. **After the user merges:** `git switch main && git pull`, delete the local task branch (`git branch -d <branch>`), then go to step 1 for the next task.
>
> The repo is **private** while building (Task 0) and becomes **public** before the showcase (Task 22). Branch protection is not available on free private repos, so the rules above are followed by process, not enforced by GitHub, until the repo goes public.

**Goal:** A local and hosted web app that generates a synthetic remittance customer base, segments it (rules and k-prototypes), and runs simulated, pre-registered pricing experiments with a statistically honest readout.

**Architecture:** A Python FastAPI backend owns the data (a DuckDB file), seeding, the behaviour engine, statistics and clustering, and exposes a JSON API under `/api`. A React + TypeScript SPA (Vite) calls that API and renders 11 screens. One behaviour engine (`app/market/engine.py`) generates the 12-month history *and* simulates every experiment, so history and experiments obey the same model.

**Tech Stack:** Python 3.12, uv, FastAPI, Pydantic v2, DuckDB, pandas, numpy, scipy, scikit-learn, kmodes, Faker, pytest; Node ≥ 22.22 (CI: Node 24), React 19, TypeScript, Vite, react-router v8 (declarative mode), @tanstack/react-query, Recharts, Tailwind CSS, lucide-react, @fontsource (Inter, JetBrains Mono), Vitest + Testing Library, Playwright (smoke only).

**Spec:** `Docs/Pricing Prototype - Decision Log.md` (wins where it differs from the PRD), `Docs/Pricing Prototype - PRD.md`. UI reference: `Docs/design-system/` (built into code by Task 1b).

## Global Constraints

- All money is in **EUR**, floats rounded to 2 dp for display. Fees are in EUR, FX margin and costs in **integer basis points (bps)** of the send amount. No currency conversion is modelled.
- Gross profit per transfer: `GP = fee_eur + amount × fx_margin_bps/10_000 − (cost_fixed_eur + amount × cost_bps/10_000)`.
- Seeded and reproducible: the same seed gives byte-identical data and readouts. The default seed is `42`, with `50_000` customers and `365` days of history ending `2026-11-30` ("today").
- Corridors are fixed to the 12 in Task 2. Each customer sends on exactly one corridor (their `corridor_id`).
- A customer's latent `price_sensitivity` is **never** exposed by list, feature, segment or clustering APIs. It appears only in the experiment readout's ground-truth block.
- All PRD customer attributes (including gender and nationality) are usable in segment rules and clustering (decision 6).
- Segment rules are a flat AND list. Operators: `eq, ne, lt, lte, gt, gte, between, in`.
- Experiments: one control plus 1–3 variants. Primary metric: GP per eligible customer. Duration is whole weeks, 7–84 days.
- No authentication. There is no audit log of price changes (decision 20).
- Backend API prefix: `/api`. Frontend dev server proxies `/api` to `localhost:8000`.
- Paths are relative to the repository root. The backend lives in `backend/`, the frontend in `frontend/`.

## Review Focus

1. **An empty or tiny eligible group.** A segment union with fewer than 100 customers per arm is rejected at validation with a clear message; it must not crash the simulation (test in Task 12).
2. **Zero-variance metrics.** For example, a variant priced the same as default, or a metric where every value is 0 (churn in a 7-day run). CUPED must use θ=0 when var(X)=0, the bootstrap CI must be [0,0], and the verdict comes from the rule rather than a crash (test in Task 16).
3. **Customers with no pre-period activity.** New customers and those already churned in history get a pre-period covariate of 0 and stay in the analysis (test in Task 16).
4. **Prices that lose money at small amounts.** For example `fee=0, fx=10 bps` on UK→NG: `PUT /api/prices` and experiment validation both return 422 with per-cell messages naming the corridor and the reference amount (tests in Tasks 2 and 7).
5. **Changing the world after a run.** After a market-params edit or a data regeneration, existing readouts still show their stored results. Regeneration deletes experiments and keeps segment definitions, and the UI confirms this first (tests in Tasks 17 and 21).

---

## File Structure

```
Makefile                      dev / test / seed / validate / build targets
CLAUDE.md                     how to work in this repo (commands, conventions)
.github/workflows/ci.yml      CI: backend + frontend tests on every PR (Task 1)
Dockerfile, render.yaml       single-image deploy (Task 22)
backend/
  pyproject.toml
  app/
    main.py                   FastAPI app, router mounting, static SPA serving
    db.py                     DuckDB connection + schema DDL
    pricing/corridors.py      CORRIDORS constant
    pricing/economics.py      gross_profit, total_cost_pct
    pricing/validation.py     validate_prices
    pricing/api.py            /api/prices
    market/params.py          MarketParams + versioned store
    market/engine.py          seasonality, send/churn probabilities, simulate_days
    market/api.py             /api/market-params
    seed/customers.py         generate_customers
    seed/pipeline.py          seed_database (history via engine)
    seed/__main__.py          CLI
    customers/features.py     customer_features view
    customers/api.py          /api/customers, /api/transfers, /api/summary
    segments/rules.py         Rule, ATTRIBUTES, compile_rules
    segments/store.py         segment CRUD, overlap counts
    segments/api.py           /api/segments
    clustering/kproto.py      fit, elbow, projection, profiles
    clustering/describe.py    propose_rules
    clustering/api.py         /api/clustering
    experiments/models.py     Experiment, Variant, PreRegistration, DecisionRule
    experiments/validation.py validate_experiment
    experiments/assignment.py assign_arms
    experiments/power.py      n_per_arm, suggest_duration
    experiments/runner.py     run_experiment (snapshot → assign → simulate)
    experiments/analysis.py   per-customer metrics, winsorise, cuped, bootstrap, verdict
    experiments/calibration.py  Monte Carlo engine validation vs ground truth (Task 16b)
    experiments/readout.py    build_readout
    experiments/store.py, api.py
  tests/ (mirrors app/)
frontend/
  src/api/client.ts, src/api/types.ts
  src/lib/tokens.ts, src/lib/format.ts   design tokens for charts, number formatters (Task 1b)
  src/components/ui/ Button, Field, Select, Badge, Alert, Card, PageHeader, Tabs (Task 1b)
  src/components/ DataTable, RuleEditor, PriceOverrideTable, VennOrUpset, MetricCI, VerdictBadge
  src/pages/ Customers, CustomerDetail, Transfers, Pricing, SegmentsDashboard, SegmentEdit,
             Clustering, Experiments, ExperimentEdit, ExperimentReadout, MarketModel, StyleGuide
  e2e/hero.spec.ts
```

---

# Slice 0: Environment setup

### Task 0: Local tools and accounts

The machine starts with only Claude Code, git (Apple Git), Node 26 / npm 11 and the system Python 3.9. There is no Homebrew, uv, Python 3.12, GitHub CLI, Docker, GitHub account or Render account. Task 0 sets up what the team workflow and slices 1–4 need, and lists what slice 5 needs later.

Task 0 is the only task without a branch or PR: it creates the repo and pushes the first commit straight to `main`.

**Files:**
- Create: `.gitignore` (`.DS_Store`, `.venv`, `node_modules`, `dist`, `data/*.duckdb`, `.env`), `Docs/PROGRESS.md`.
- Installs go to the user's home directory (`~/.local/bin`, uv's Python store) and, for `gh`, `/usr/local/bin`.

**Who does what:**
- **Agent:** installs uv and Python 3.12, checks versions, initialises the repo, and creates and pushes to the GitHub repo once `gh` is signed in.
- **User:** sets the git identity, creates the GitHub account, installs and signs in to `gh`, and later installs Docker Desktop and creates the Render account. The agent never enters passwords, creates accounts or signs in on the user's behalf.

Part A: needed now (before Task 1)

- [x] **Step 1: Install uv** (Python package and version manager, no Homebrew needed):
  `curl -LsSf https://astral.sh/uv/install.sh | sh`, then open a new shell or `source ~/.local/bin/env`.
  Check: `uv --version` prints a version.
- [x] **Step 2: Install Python 3.12 through uv:** `uv python install 3.12`.
  Check: `uv run --python 3.12 python --version` prints `Python 3.12.x`. The system Python 3.9 stays untouched.
- [x] **Step 3: Check Node:** `node --version` must be ≥ 20 (Node 26 is fine) and `npm --version` must work. No install needed.
- [x] **Step 4: GitHub account (user).** Sign up at github.com (free plan). Note the private commit email under Settings → Emails (`…@users.noreply.github.com`) and turn on "Keep my email addresses private".
- [x] **Step 5: Set the git identity (user).** Commits fail without it. The user runs, with their own values:
  `git config --global user.name "<name>"` and `git config --global user.email "<noreply email from step 4>"`.
  Check: `git config --global user.name` and `git config --global user.email` both print a value.
- [x] **Step 6: GitHub CLI (user installs, user signs in).** Download the macOS installer (`.pkg`) from cli.github.com and run it; no Homebrew needed. Then the user runs `gh auth login` (GitHub.com → HTTPS → sign in with a web browser) and `gh auth setup-git`.
  Check: `gh auth status` shows the account as logged in.
- [x] **Step 7: Create the repo and push the first commit (agent).** In the repository root:
  - `git init -b main`, write `.gitignore` (see Files);
  - create `Docs/PROGRESS.md` with a first entry: tool versions, and which optional steps were skipped;
  - `git add -A`, then `git commit -m "docs: PRD, decision log, context and implementation plan"`;
  - `gh repo create pricing-prototype --private --source=. --remote=origin --push`.
  Check: `gh repo view --json visibility,defaultBranchRef` shows `PRIVATE` and `main`; the Docs folder is visible on GitHub.
- [x] **Step 8 (optional): DuckDB CLI** for querying the database by hand: `curl https://install.duckdb.org | sh`.
  Check: `duckdb --version`. The app itself only needs the Python `duckdb` package, which Task 1 installs.
- [x] **Step 9: Stop** and post the summary in chat. Task 1 is the first task that follows the branch-and-PR workflow.

Part B: needed only for the public showcase (before Task 22)

These are not needed to build or run the app locally. Do them when Task 22 starts.

- [x] **Step 1: Docker Desktop (user).** Download from docker.com, install, start it once. Check: `docker --version` and `docker run hello-world`.
- [x] **Step 2: Render account (user).** Sign up at render.com (free tier, no card) and connect it to the GitHub account. Task 22 step 4 deploys from there.
- [x] **Step 3: Make the repo public (user decides, agent can run it on the user's word).** `gh repo edit --visibility public --accept-visibility-change-consequences`. Check the history first: nothing private in commits or `Docs/`.
- [x] **Step 4: Turn on branch protection for `main` (free once public).** On GitHub: Settings → Branches → add a rule for `main`: require a pull request before merging, and require the `backend` and `frontend` status checks (the CI job names) to pass.

---

# Slice 1: Data, pricing and base screens

### Task 1: Repository scaffold

**Files:**
- Create: `Makefile`, `CLAUDE.md`, `.github/workflows/ci.yml`, `backend/pyproject.toml`, `backend/app/main.py`, `backend/app/db.py`, `backend/tests/test_health.py`, `frontend/` (Vite react-ts template, with Tailwind, react-router, react-query, Recharts, @upsetjs/react, Vitest)

**Interfaces:**
- Produces: `app.main.create_app(db_path: str | None = None) -> FastAPI`. `app.db.connect(path: str) -> duckdb.DuckDBPyConnection`. `app.db.SCHEMA_DDL: list[str]` (empty in this task; tables are added by later tasks). A `get_conn` FastAPI dependency reads `app.state.db_path`. Make targets: `make dev` (backend :8000 + frontend :5173), `make test`, `make seed`.

- [x] **Step 1:** From an up-to-date `main`, create the branch `task-01-scaffold` (see the team workflow at the top). The repo and `.gitignore` already exist from Task 0.
- [x] **Step 2: Write the failing test** `backend/tests/test_health.py`

```python
def test_health(client):  # client fixture in tests/conftest.py builds create_app(tmp db)
    r = client.get("/api/health")
    assert r.status_code == 200 and r.json() == {"status": "ok"}
```

- [x] **Step 3:** Run `cd backend && uv run pytest tests/test_health.py -v`. Expected: FAIL (module not found).
- [x] **Step 4:** Implement `create_app` with the `/api/health` route and `conftest.py` (fixture `client` uses `tmp_path/"t.duckdb"`). Scaffold `frontend` with `npm create vite@latest frontend -- --template react-ts` and add the listed dependencies. Set the Vite proxy `/api → http://localhost:8000`.
- [x] **Step 5:** Run `make test` (pytest plus `cd frontend && npx vitest run --passWithNoTests`). Expected: all pass.
- [x] **Step 5a: CI workflow.** Write `.github/workflows/ci.yml`, a workflow named `CI` that runs on `pull_request` and on `push` to `main`, with two jobs:
  - `backend`: `actions/checkout`, `astral-sh/setup-uv` (Python 3.12), then `cd backend && uv sync && uv run pytest -q`;
  - `frontend`: `actions/checkout`, `actions/setup-node` (Node 24, npm cache), then `cd frontend && npm ci && npx vitest run --passWithNoTests && npm run build`.
  Pin each action to a major version (e.g. `@v4`). This PR is the first one CI runs on; it must be green before the user merges.
- [x] **Step 6:** Write `CLAUDE.md` with the commands, the Global Constraints above, the rule "spec = Docs/Pricing Prototype - Decision Log.md", and the "Team workflow: one branch and one pull request per task" rule from the top of this plan. Add this task's entry to `Docs/PROGRESS.md`. Commit with `chore: scaffold backend and frontend`.

### Task 1b: Design system foundations

A light design system so every screen is built from the same tokens, number formats and base components. The visual reference is the user's "Pricing Prototype – Design System" canvas (boards 1–6). Its source files are saved in `Docs/design-system/` (see the README there): read them for exact markup and spacing, but everything the code needs is written out below, and this spec wins where they differ.

**Files:**
- Modify: the Tailwind theme (`frontend/src/index.css` `@theme` block for Tailwind v4, or `frontend/tailwind.config.ts` `theme.extend` for v3, whichever Task 1 installed), `frontend/src/main.tsx` (font imports), `frontend/src/App.tsx` (temporarily renders the style guide), `CLAUDE.md`
- Create: `frontend/src/lib/tokens.ts`, `frontend/src/lib/format.ts`, `frontend/src/components/ui/{Button,Field,Select,Badge,Alert,Card,PageHeader,Tabs,index}.tsx`, `frontend/src/pages/StyleGuide.tsx`
- Test: `frontend/src/lib/format.test.ts`, `frontend/src/components/ui/ui.test.tsx`
- Dependencies: `lucide-react` (icons), `@fontsource/inter`, `@fontsource/jetbrains-mono` (self-hosted fonts, no external requests)

**Tokens** (Tailwind names; the same values exported from `tokens.ts` for Recharts and the SVG overlap charts, which need raw colours):

| Token | Value | Use |
|---|---|---|
| `ink` / `ink-muted` / `ink-subtle` | `#0F172A` / `#334155` / `#64748B` | text, labels, hints (subtle only at ≥14 px) |
| `line` / `canvas` / `surface` | `#E2E8F0` / `#F8FAFC` / `#FFFFFF` | borders, page background, cards |
| `primary` / `primary-hover` / `primary-tint` | `#1D4ED8` / `#1E40AF` / `#EFF6FF` | clickable things only; selected rows |
| `verdict-scale` fg/bg | `#166534` / `#DCFCE7` | Scale verdict, validation OK |
| `verdict-hold` fg/bg | `#334155` / `#F1F5F9` | Hold verdict |
| `verdict-stop` fg/bg | `#991B1B` / `#FEE2E2` | Stop verdict, blocking error (negative margin) |
| `verdict-unclear` fg/bg | `#92400E` / `#FEF3C7` | Unclear verdict, warning (underpowered) |
| `ARM_COLORS` | control `#64748B` (dashed), A `#1D4ED8`, B `#EA580C`, C `#0F766E` | experiment arms in charts; CI bands at 15% opacity |
| `SEGMENT_COLORS` | `#1D4ED8`, `#EA580C`, `#0F766E`, `#7C3AED`, `#B45309` | Venn/UpSet segment totals, clusters; fills at 14% opacity |

- Type: Inter for everything, `font-variant-numeric: tabular-nums` on all numbers; JetBrains Mono only for IDs, rules and code. Sizes (px, size/line-height): display 28/36 bold, h1 22/28, h2 17/24, body 14/20, small 12/16, label 12/16 semibold uppercase with 0.06em tracking.
- Spacing: Tailwind steps 1, 2, 3, 4, 6, 8 and 12 only. 16 px inside cards, 24 px between cards, 32 px page padding, 40 px table rows.
- Radius 6 px for controls, 10 px for cards, full for badges. One shadow (`shadow-sm`), on cards only. No gradients.

**Interfaces:**
- Produces:
  - `tokens.ts`: `ARM_COLORS`, `SEGMENT_COLORS`, `VERDICT_STYLES: Record<Verdict, {fg, bg, label, icon}>`.
  - `format.ts`, one function per number kind; the minus sign is U+2212:
    - `bps(45)` → `"45 bps"`; `signedBps(15)` → `"+15 bps"`, `signedBps(-25)` → `"−25 bps"`
    - `money(1.99)` → `"€1.99"`; `signedMoney(0.21)` → `"+€0.21"`
    - `effect(0.21, 0.061)` → `"+€0.21 (+6.1%)"`
    - `interval(0.05, 0.37)` → `"[+€0.05, +€0.37]"`; `interval(-0.41, 0.37)` → `"[−€0.41, +€0.37]"`
    - `pct(0.314)` → `"31.4%"`; `pp(-0.005)` → `"−0.5 pp"`
    - `count(50000)` → `"50,000"`
    - `compactMoney(412000)` → `"€412k"`, `compactMoney(2_910_000)` → `"€2.91m"`; below €10,000 it falls back to `money`.
  - `components/ui`:
    - `Button({variant: 'primary'|'secondary'|'ghost'|'danger', size: 'md'|'sm'})`: 40 px (32 px in tables). One primary per screen; danger actions confirm first.
    - `Field({label, hint?, error?, suffix?, ...inputProps})`: label above, unit as a suffix box (never inside the value), `hint` for the "+15 bps vs default 45" line, `error` sets `aria-invalid` and a red message linked with `aria-describedby`.
    - `Select({label, options})`, same frame as `Field`.
    - `Badge({tone: 'neutral'|'info'|'success'|'warning'|'danger', dashed?})`. `dashed` is the "Exploratory" tag.
    - `Alert({tone: 'info'|'warning'|'danger', title, children})` with an icon; `role="alert"` for danger, `role="status"` otherwise.
    - `Card({title?, actions?})`, `PageHeader({breadcrumb?, title, status?, actions?})`, `Tabs({tabs, value, onChange})` with `role="tab"` and `aria-selected`.

- [x] **Step 1:** From an up-to-date `main`, create the branch `task-01b-design-system`.
- [x] **Step 2: Write failing tests:**
  - `format.test.ts`: every example in the list above.
  - `ui.test.tsx`: `Field` with `label="FX margin"` is found by `getByLabelText("FX margin")`; `Field` with `error` sets `aria-invalid="true"` and shows the message; a disabled `Button` can't be clicked; `Tabs` marks only the active tab `aria-selected="true"`; `Alert tone="danger"` has `role="alert"`.
- [x] **Step 3:** Run `cd frontend && npx vitest run src/lib src/components/ui`. Expected: FAIL.
- [x] **Step 4:** Implement the theme tokens, font imports, `tokens.ts`, `format.ts` and the components. Build `StyleGuide.tsx`, which shows every token and every component state, and render it from `App.tsx` for now (Task 8 moves it to the `/ui` route).
- [x] **Step 5:** Run the tests and `npm run build`. Expected: PASS. Run `make dev` and compare `StyleGuide` with canvas boards 1–3 (`Docs/design-system/Main`, `Type` and `Components.dc.html`) by eye.
- [x] **Step 6:** Add to `CLAUDE.md`: "UI: pages use only the theme tokens, `lib/format.ts` and `components/ui`. No raw hex colours or ad-hoc number formatting in pages. A new pattern is added to `components/ui` and the style guide first." Add this task's `PROGRESS.md` entry. Commit with `feat(ui): design system foundations`.

### Task 2: Corridors, economics and price validation

**Files:**
- Create: `backend/app/pricing/corridors.py`, `economics.py`, `validation.py`. Test: `backend/tests/pricing/test_economics.py`, `test_validation.py`

**Interfaces:**
- Produces:
  - `Corridor` (frozen dataclass): `id: str` (e.g. `"UK-PL"`), `send_country: str`, `receive_country: str`, `fee_eur: float`, `fx_margin_bps: int`, `cost_fixed_eur: float`, `cost_bps: int`, `volume_weight: float`, `competitiveness: float`.
  - `CORRIDORS: tuple[Corridor, ...]`.
  - `PriceCell` (Pydantic): `corridor_id, fee_eur, fx_margin_bps`.
  - `gross_profit(amount, fee_eur, fx_margin_bps, cost_fixed_eur, cost_bps) -> float`, vectorised over numpy arrays.
  - `total_cost_pct(amount, fee_eur, fx_margin_bps) -> float`, the customer's all-in cost as a fraction of amount.
  - `ValidationIssue(corridor_id: str, field: str, message: str)`.
  - `validate_prices(cells: list[PriceCell]) -> list[ValidationIssue]`.
  - `REFERENCE_AMOUNTS = (50, 200, 1000, 5000)`.

Corridor values (id: fee, fx bps, cost fixed, cost bps, volume weight, competitiveness):

| id | fee | fx | c_fix | c_bps | weight | comp |
|---|---|---|---|---|---|---|
| UK-PL | 0.99 | 45 | 0.25 | 15 | 0.16 | 0.9 |
| UK-RO | 0.99 | 60 | 0.30 | 20 | 0.10 | 0.7 |
| UK-UA | 1.49 | 120 | 0.60 | 45 | 0.08 | 0.5 |
| UK-IN | 1.99 | 70 | 0.50 | 25 | 0.12 | 0.8 |
| UK-NG | 2.99 | 180 | 1.20 | 80 | 0.06 | 0.3 |
| UK-TR | 1.99 | 110 | 0.60 | 40 | 0.05 | 0.4 |
| DE-PL | 0.99 | 40 | 0.25 | 15 | 0.12 | 0.9 |
| DE-RO | 0.99 | 55 | 0.30 | 20 | 0.08 | 0.7 |
| DE-TR | 1.49 | 100 | 0.50 | 35 | 0.08 | 0.5 |
| DE-UA | 1.49 | 110 | 0.60 | 45 | 0.05 | 0.5 |
| PL-UA | 0.99 | 90 | 0.40 | 30 | 0.07 | 0.6 |
| PL-TR | 1.99 | 120 | 0.60 | 45 | 0.03 | 0.4 |

Validation rules:
- `0 ≤ fee_eur ≤ 20`
- `0 ≤ fx_margin_bps ≤ 500`
- the corridor exists
- GP ≥ 0 at every `REFERENCE_AMOUNTS` value; the message names that amount, e.g. `"negative margin at €50"`
- no duplicate corridor

- [x] **Step 1: Write failing tests**

```python
def test_gp_known_value():
    assert gross_profit(1000, 0.99, 45, 0.25, 15) == pytest.approx(0.99 + 4.5 - 0.25 - 1.5)

def test_total_cost_pct():
    assert total_cost_pct(100, 1.0, 50) == pytest.approx(0.015)

def test_corridor_weights_sum_to_one():
    assert sum(c.volume_weight for c in CORRIDORS) == pytest.approx(1.0) and len(CORRIDORS) == 12

def test_defaults_are_valid():
    assert validate_prices([PriceCell(corridor_id=c.id, fee_eur=c.fee_eur, fx_margin_bps=c.fx_margin_bps) for c in CORRIDORS]) == []

def test_negative_margin_named():  # Review Focus 4
    issues = validate_prices([PriceCell(corridor_id="UK-NG", fee_eur=0, fx_margin_bps=10)])
    assert any(i.corridor_id == "UK-NG" and "€50" in i.message for i in issues)

def test_bounds_and_unknown_and_duplicate():
    assert {i.field for i in validate_prices([PriceCell(corridor_id="UK-PL", fee_eur=-1, fx_margin_bps=45)])} == {"fee_eur"}
    assert validate_prices([PriceCell(corridor_id="XX-YY", fee_eur=1, fx_margin_bps=50)])[0].field == "corridor_id"
    cell = PriceCell(corridor_id="UK-PL", fee_eur=1, fx_margin_bps=50)
    assert validate_prices([cell, cell])[0].message.startswith("duplicate")
```

- [x] **Step 2:** Run `uv run pytest tests/pricing -v`. Expected: FAIL.
- [x] **Step 3:** Implement the three modules with the signatures above.
- [x] **Step 4:** Run `uv run pytest tests/pricing -v`. Expected: PASS.
- [x] **Step 5:** Commit with `feat(pricing): corridors, unit economics, price validation`.

### Task 3: Market params and behaviour engine

**Files:**
- Create: `backend/app/market/params.py`, `backend/app/market/engine.py`. Test: `backend/tests/market/test_engine.py`

**Interfaces:**
- Produces:
  - `MarketParams` (Pydantic) with these defaults:
    - `history_weight=0.8`
    - `price_weight=1.0`
    - `churn_weight=4.0`
    - `baseline_churn_daily=0.0015`
    - `loss_aversion=0.5`
    - `noise_sd=0.25`
    - `weekday_factors=(1.0,1.0,1.0,1.05,1.25,0.85,0.7)` (Mon to Sun)
    - `payday_factor=1.3`
    - `december_factor=1.25`
  - `seasonality(dates: np.ndarray[datetime64[D]], p: MarketParams) -> np.ndarray[float]`
  - `effective_change(rel_change: np.ndarray, p) -> np.ndarray`
  - `simulate_days(pop: Population, start: date, days: int, rel_change: np.ndarray, p: MarketParams, rng: np.random.Generator) -> SimResult`

`Population` (dataclass of aligned numpy arrays, one row per customer):
- `customer_id: int`
- `base_daily_rate: float`
- `corridor_rate: float` (the corridor mean daily rate)
- `amount_mu: float`
- `amount_sigma: float`
- `sensitivity: float`
- `active_from: np.datetime64` (signup date)
- `churned: bool` (initial state)

`SimResult`:
- `transfers: pd.DataFrame[customer_id, date, amount]`
- `churn_date: np.ndarray` (NaT if not churned)

Model (exact, documented in the docstring and on the Market model page):
- `Δ' = rel_change` if `rel_change > 0`, else `loss_aversion × rel_change`.
- `rate_i = history_weight × base_daily_rate_i + (1 − history_weight) × corridor_rate_i`.
- `u_i ~ LogNormal(0, noise_sd)`: one random factor per customer per run.
- `p_send(i, d) = min(1, rate_i × u_i × seasonality(d) × exp(−price_weight × s_i × Δ'_i))`.
- `h(i) = baseline_churn_daily × exp(churn_weight × s_i × Δ'_i)`. Churn is absorbing: no sends on or after the churn day.
- A customer does nothing before `active_from`.
- `amount ~ LogNormal(amount_mu_i, amount_sigma_i)`, rounded to 2 dp and clipped to [10, 10_000].
- Seasonality multiplies three factors:
  - the weekday factor;
  - `payday_factor` when the day-of-month ≥ 25 or = 1;
  - `december_factor` in December.

- [x] **Step 1: Write failing tests** (a population of 20k identical customers, `base_daily_rate=0.05, s=1`, seed 1)

```python
def test_no_change_matches_expected_rate():
    r = simulate_days(pop, date(2026,12,1), 28, np.zeros(n), MarketParams(noise_sd=0), rng(1))
    expected = n * 0.05 * seasonality(dates, p).sum()  # minus small churn
    assert len(r.transfers) == pytest.approx(expected, rel=0.03)

def test_increase_reduces_sends_and_raises_churn():
    base, up = run(rel=0.0), run(rel=0.2)
    assert len(up.transfers) < len(base.transfers)
    assert np.isfinite(up.churn_date.astype(float)).sum() > np.isfinite(base.churn_date.astype(float)).sum()

def test_cut_response_smaller_than_increase():  # loss aversion
    gain = len(run(rel=-0.2).transfers) - len(run(rel=0).transfers)
    loss = len(run(rel=0).transfers) - len(run(rel=0.2).transfers)
    assert 0 < gain < loss

def test_no_sends_after_churn_or_before_signup():
    ...  # assert every transfer date >= active_from and < churn_date

def test_deterministic():
    assert run(seed=7).transfers.equals(run(seed=7).transfers)
```

- [x] **Step 2:** Run `uv run pytest tests/market -v`. Expected: FAIL.
- [x] **Step 3:** Implement the engine vectorised over a customers × days matrix. Draw `u`, the churn uniforms, the send uniforms and the amounts from `rng` **before** applying `rel_change`. This gives common random numbers: the same seed with a different price gives the same random draws, which Task 15's counterfactual relies on. Apply the churn draw for a day before its send draw.
- [x] **Step 4:** Run `uv run pytest tests/market -v`. Expected: PASS, in under 5 s.
- [x] **Step 5:** Commit with `feat(market): behaviour engine and params`.

### Task 4: Customer generator

**Files:**
- Create: `backend/app/seed/customers.py`. Test: `backend/tests/seed/test_customers.py`

**Interfaces:**
- Consumes: `CORRIDORS`.
- Produces: `generate_customers(n: int, today: date, rng: np.random.Generator) -> pd.DataFrame`.

Columns:
- `customer_id` (1..n)
- `full_name`, `email`, `address`, `gender` (`M` 54%, `F` 45%, `X` 1%)
- `age` (int 18–75, triangular mode 32)
- `nationality` (ISO2: 80% the receive country, otherwise the send country)
- `monthly_income_eur` (lognormal; median UK 2600, DE 2800, PL 1500; sd_log 0.5)
- `send_country`, `corridor_id`, `signup_date`
- `base_daily_rate`, `amount_mu`, `amount_sigma`, `price_sensitivity`

Generation rules:
- `corridor_id` is sampled by `volume_weight`.
- `signup_date` is uniform in `[today−730, today−7]`.
- `base_daily_rate = Gamma(shape 2, mean 2.2/30)` (raised from 1.3/30 in Task 5 so the history has about 900k transfers).
- `amount_mu = log(clip(0.12 × income × LogNormal(0, 0.4), 20, 5000))`, and `amount_sigma = 0.4`.
- Faker uses a locale matching the send country (`en_GB`, `de_DE`, `pl_PL`) for name and address. The email is derived from the name plus `customer_id` @ `example.com`.
- Latent sensitivity, with z-scores taken across the population:
  `log s = −0.35·z(log income) − 0.25·z(amount_mu) + 0.6·(competitiveness − 0.6) − 0.2·z(base_daily_rate) + N(0, 0.35)`

- [x] **Step 1: Write failing tests**

```python
def test_shape_and_ranges(df):  # df = generate_customers(5000, date(2026,11,30), rng(42))
    assert len(df) == 5000 and df.customer_id.is_unique
    assert df.age.between(18, 75).all() and set(df.gender) <= {"M", "F", "X"}
    assert set(df.corridor_id) <= {c.id for c in CORRIDORS}
    assert df.email.str.endswith("@example.com").all()

def test_sensitivity_signs(df):
    assert np.corrcoef(np.log(df.monthly_income_eur), np.log(df.price_sensitivity))[0,1] < -0.15
    comp = df.corridor_id.map({c.id: c.competitiveness for c in CORRIDORS})
    assert np.corrcoef(comp, np.log(df.price_sensitivity))[0,1] > 0.1

def test_reproducible():
    a, b = generate_customers(500, today, rng(42)), generate_customers(500, today, rng(42))
    pd.testing.assert_frame_equal(a, b)
```

- [x] **Step 2:** Run the tests. Expected: FAIL.
- [x] **Step 3:** Implement. Seed Faker from the same rng (`Faker.seed(int(rng.integers(2**31)))`).
- [x] **Step 4:** Run the tests. Expected: PASS.
- [x] **Step 5:** Commit with `feat(seed): customer generator with latent sensitivity`.

### Task 5: Seed pipeline and database schema

**Files:**
- Create: `backend/app/seed/pipeline.py`, `backend/app/seed/__main__.py`
- Modify: `backend/app/db.py` (schema)
- Create: `backend/app/market/params.py` store functions. Test: `backend/tests/seed/test_pipeline.py`

**Interfaces:**
- Consumes: `generate_customers`, `simulate_days`, `Population`, `CORRIDORS`, `MarketParams`, `gross_profit`.
- Produces: `seed_database(conn, n_customers=50_000, seed=42, today=date(2026,11,30), history_days=365) -> SeedStats(customers:int, transfers:int, seconds:float)`.

Tables:
- `customers`: all generator columns.
- `transfers`:
  - `transfer_id`, `customer_id`, `corridor_id`, `date`, `amount_eur`
  - `recipient_address`
  - `fee_eur`, `fx_margin_bps`, `revenue_eur`, `cost_eur`, `gp_eur`
- `prices`: `corridor_id` PK, `fee_eur`, `fx_margin_bps`, plus the cost columns copied from `CORRIDORS`.
- `market_params`: `version` PK, `params` JSON, `created_at`.
- `meta`: `seed`, `today`, `history_days`, `n_customers`.
- `segments` and `experiments`: created empty here; columns are defined in Tasks 10 and 12.

`get_market_params(conn) -> tuple[int, MarketParams]` (latest version). `save_market_params(conn, p) -> int` (new version). Seeding writes version 1 = defaults.

The history is `simulate_days` over `[today−history_days+1, today]` with `rel_change = 0`. Its `churn_date` sets `customers.churned_on`, which is a new column.

The CLI is `uv run python -m app.seed --customers 50000 --seed 42 --db data/pricing.duckdb`. Re-running it drops and rebuilds all tables except `segments`, and deletes all `experiments` (Review Focus 5).

- [x] **Step 1: Write failing tests** (n=800 into a tmp db)

```python
def test_counts_and_integrity(conn):
    s = seed_database(conn, n_customers=800, seed=1)
    assert s.customers == 800 and s.transfers > 800 * 0.5 * 12 * 0.5
    assert conn.sql("select count(*) from transfers t join customers c using(customer_id) where t.date < c.signup_date").fetchone()[0] == 0
    assert conn.sql("select count(*) from transfers t join customers c using(customer_id) where t.corridor_id <> c.corridor_id").fetchone()[0] == 0

def test_fees_match_prices_and_gp_formula(conn):
    row = conn.sql("select t.amount_eur,t.fee_eur,t.fx_margin_bps,p.cost_fixed_eur,p.cost_bps,t.gp_eur from transfers t join prices p using(corridor_id) limit 1").fetchone()
    assert row[5] == pytest.approx(gross_profit(*row[:5]), abs=0.01)

def test_reseed_keeps_segments_drops_experiments(conn):
    seed_database(conn, 300, seed=1); conn.execute("insert into segments ..."); conn.execute("insert into experiments ...")
    seed_database(conn, 300, seed=2)
    assert count(conn, "segments") == 1 and count(conn, "experiments") == 0
```

- [x] **Step 2:** Run the tests. Expected: FAIL.
- [x] **Step 3:** Implement. Recipient address: Faker in the receive-country locale (`pl_PL`, `ro_RO`, `uk_UA`, `en_IN`, `en_US` for NG, `tr_TR`), one per customer and reused across transfers.
- [x] **Step 4:** Run the tests. Expected: PASS. Then run `make seed` and expect about 900k transfers in under 90 s. Record the actual numbers in the commit message.
- [x] **Step 5:** Commit with `feat(seed): seeded 12-month history via behaviour engine`.

### Task 6: Customer features

**Files:**
- Create: `backend/app/customers/features.py`. Test: `backend/tests/customers/test_features.py`

**Interfaces:**
- Produces: `customer_features(conn, as_of: date | None = None) -> pd.DataFrame` (default `as_of` = `meta.today`).
  - Customer columns: `customer_id`, `full_name`, `gender`, `age`, `nationality`, `monthly_income_eur`, `send_country`, `corridor_id`.
  - Derived columns:
    - `tenure_days`
    - `transfers_12m`
    - `avg_amount_eur` (0 if none)
    - `freq_per_month` (= transfers in the last 365 days ÷ min(12, tenure months))
    - `days_since_last` (`NULL` → 9999 if never)
    - `gp_90d_eur`
    - `is_new` (tenure < 90)
    - `is_active` (days_since_last ≤ 60)
  - It never includes `price_sensitivity`, `base_daily_rate` or `amount_*`.
  - `FEATURE_SQL: str` is the same query, for the rules engine.

- [x] **Step 1: Write failing tests:** for a hand-inserted customer with 3 transfers on known dates and amounts, assert the exact `avg_amount_eur`, `days_since_last`, `freq_per_month` and `gp_90d_eur`. A customer with no transfers gives `days_since_last == 9999` and `avg_amount_eur == 0`. `"price_sensitivity" not in df.columns`.
- [x] **Step 2:** Run the tests. Expected: FAIL.
- [x] **Step 3:** Implement as one DuckDB SQL query (`FEATURE_SQL`, parameter `$as_of`).
- [x] **Step 4:** Run the tests. Expected: PASS.
- [x] **Step 5:** Commit with `feat(customers): derived behaviour features`.

### Task 7: Base APIs (customers, transfers, prices, summary)

**Files:**
- Create: `backend/app/customers/api.py`, `backend/app/pricing/api.py`. Test: `backend/tests/api/test_base_api.py`

**Interfaces:**
- Produces:
  - `GET /api/customers?page=1&page_size=50&q=&corridor_id=&sort=` → `{items: CustomerRow[], total}`. A row is the feature columns plus `email`.
  - `GET /api/customers/{id}` → `{customer, transfers: TransferRow[] (latest 200)}`.
  - `GET /api/transfers?page&page_size&corridor_id&customer_id&date_from&date_to` → `{items, total}`.
  - `GET /api/prices` → `PriceRow[]` (cell plus cost columns plus `gp_at_reference: {50,200,1000,5000}`).
  - `PUT /api/prices` (body `PriceCell[]`) → 200 `PriceRow[]`, or 422 `{issues: ValidationIssue[]}`.
  - `GET /api/summary` → `{customers, active_customers, transfers_12m, volume_12m_eur, gp_12m_eur, by_corridor: [{corridor_id, customers, volume_12m_eur, gp_12m_eur}]}`.
  - `page_size` is capped at 200.

- [x] **Step 1: Write failing tests:** pagination total and length; `q` filters by name or email (case-insensitive); unknown customer → 404; `PUT` with the defaults → 200; `PUT` with `UK-NG fee 0, fx 10` → 422 and an issue with `corridor_id == "UK-NG"` (Review Focus 4); summary totals equal SQL sums.
- [x] **Step 2:** Run the tests. Expected: FAIL.
- [x] **Step 3:** Implement. `q` and filters use bound parameters only.
- [x] **Step 4:** Run the tests. Expected: PASS.
- [x] **Step 5:** Commit with `feat(api): customers, transfers, prices, summary`.

### Task 8: Frontend shell and base screens

**Files:**
- Create: `frontend/src/api/client.ts`, `frontend/src/api/types.ts`, `frontend/src/components/DataTable.tsx`
- Create: `frontend/src/pages/{Customers,CustomerDetail,Transfers,Pricing}.tsx`
- Create: `frontend/src/App.tsx` (nav: Customers, Transfers, Pricing, Segments, Clustering, Experiments, Market model)
- Test: `frontend/src/pages/Pricing.test.tsx`

**Interfaces:**
- Consumes: the Task 7 endpoints.
- Produces:
  - `api.get<T>(path, params?)`, `api.put<T>(path, body)` and `api.post<T>(path, body)`. They throw `ApiError{status, body}`.
  - `DataTable<T>({columns, rows, total, page, onPage, onSort})`. It follows the Task 1b design system: sticky `canvas` header, 40 px rows, numbers right-aligned with tabular figures, changed cells tinted `primary-tint`, wide tables scroll in their own box.
  - The types in `types.ts` mirror the Pydantic models, with the same field names in snake_case.
- App shell: a left nav (collapses above the content on narrow screens) with the active item in `primary-tint`, and a `PageHeader` on every page, as in canvas board 4. Add the `/ui` route for `StyleGuide`. All numbers go through `lib/format.ts`.

Pricing page:
- An editable table of fee and FX bps per corridor, with read-only cost and GP@€50/€200/€1000/€5000.
- The Save button calls `PUT /api/prices`.
- A 422 response puts each issue's message inline in the matching corridor row.

- [x] **Step 1: Write failing test:** mock `api.put` to reject with a 422 for `UK-NG`; after clicking Save, the UK-NG row shows "negative margin at €50", and the other rows show no error.
- [x] **Step 2:** Run `cd frontend && npx vitest run src/pages/Pricing.test.tsx`. Expected: FAIL.
- [x] **Step 3:** Implement the pages with react-query. Customers and Transfers have server-side pagination, a search box and a corridor filter. Customer detail shows the attributes plus a transfer list and a monthly volume bar chart.
- [x] **Step 4:** Run the test. Expected: PASS. Then run `make dev` and check all four pages by hand against the seeded DB.
- [x] **Step 5:** Commit with `feat(ui): base screens`.

---

# Slice 2: Rule segments and dashboard

### Task 9: Segment rules engine

**Files:**
- Create: `backend/app/segments/rules.py`. Test: `backend/tests/segments/test_rules.py`

**Interfaces:**
- Consumes: `FEATURE_SQL`.
- Produces:
  - `Rule` (Pydantic): `attribute: str`, `op: Literal["eq","ne","lt","lte","gt","gte","between","in"]`, `value: str | float | list`.
  - `ATTRIBUTES: dict[str, AttrSpec(type: Literal["number","category"], label: str)]`. The keys are every feature column except `customer_id` and `full_name`.
  - `compile_rules(rules: list[Rule]) -> tuple[str, list]`: a SQL `WHERE` fragment plus bound parameters.
  - `member_ids(conn, rules) -> np.ndarray[int]`.
  - `count_members(conn, rules) -> int`.
  - `RuleError(ValueError)`.

Checks:
- An unknown attribute raises `RuleError`.
- `lt`/`lte`/`gt`/`gte`/`between` on a category attribute raises `RuleError`.
- `between` needs `[min, max]` with min ≤ max.
- `in` needs a non-empty list.
- An empty rule list means all customers.

- [x] **Step 1: Write failing tests:**
  - one test per operator on a 6-customer fixture, with exact expected id sets;
  - `RuleError` for each check above;
  - an injection attempt `value="x'; drop table customers;--"` with `eq` on `gender` returns 0 members and the table still exists.
- [x] **Step 2:** Run the tests. Expected: FAIL.
- [x] **Step 3:** Implement. Attribute names come only from `ATTRIBUTES` keys; values are always bound parameters.
- [x] **Step 4:** Run the tests. Expected: PASS.
- [x] **Step 5:** Commit with `feat(segments): rule compiler`.

### Task 10: Segment store, overlap and API

**Files:**
- Create: `backend/app/segments/store.py`, `backend/app/segments/api.py`
- Modify: `backend/app/db.py` (`segments` table: `segment_id` PK, `name` unique, `rules` JSON, `source` (`rules` | `cluster`), `source_meta` JSON, `created_at`, `updated_at`)
- Test: `backend/tests/segments/test_segments_api.py`

**Interfaces:**
- Produces:
  - `GET /api/segments` → `[{segment_id, name, rules, source, source_meta, member_count}]`.
  - `POST /api/segments` → 201.
  - `GET` / `PUT` / `DELETE /api/segments/{id}`. A DELETE of a segment used by a non-draft experiment → 409.
  - `POST /api/segments/preview {rules}` → `{member_count}`.
  - `POST /api/segments/overlap {segment_ids: int[2..8]}` → `{sets: [{segment_id, name, size}], intersections: [{segment_ids: int[], size}]}`. Intersections are exclusive, one per non-empty combination.
  - `RuleError` → 422 `{detail}`. A duplicate name → 409.

- [x] **Step 1: Write failing tests:** the CRUD round trip; a preview count equal to `count_members`; for two segments A⊂B, overlap returns an exclusive `{A,B}` with size |A| and `{B}` with size |B|−|A|; delete conflict → 409; an invalid rule → 422.
- [x] **Step 2:** Run the tests. Expected: FAIL.
- [x] **Step 3:** Implement. Overlap uses a membership bitmask per customer, then group-by.
- [x] **Step 4:** Run the tests. Expected: PASS.
- [x] **Step 5:** Commit with `feat(segments): CRUD, preview, overlap API`.

### Task 11: Segments dashboard and editor UI

**Files:**
- Create: `frontend/src/components/RuleEditor.tsx`, `frontend/src/components/VennOrUpset.tsx`
- Create: `frontend/src/pages/SegmentsDashboard.tsx`, `frontend/src/pages/SegmentEdit.tsx`
- Test: `frontend/src/components/RuleEditor.test.tsx`

**Interfaces:**
- Consumes: `/api/summary`, `/api/segments*`, and `ATTRIBUTES` via a new `GET /api/segments/attributes` (add it to the Task 10 router, returning `ATTRIBUTES`).
- Produces:
  - `RuleEditor({value: Rule[], onChange, attributes})`. Operators are filtered by attribute type. `between` shows two inputs and `in` a multi-select.
  - `VennOrUpset({overlap})`: an equal-circle Venn for 2–3 sets and an UpSet chart for 4–8, both drawn in-house (SVG and HTML; `@upsetjs/react` was dropped in Task 11 because it is AGPL-3.0 or commercially licensed).
    - segment colours from `SEGMENT_COLORS` in slot order (fill 14%, full-strength outline), Inter font, selection colour `primary`;
    - Venn: equal circles captioned "Not to scale"; empty regions show a grey "0";
    - UpSet: distinct (exact) combinations, empty ones hidden but counted ("11 of 15"), at most 20 columns, sorted by size with a "By number of segments" toggle; columns in `ink`, the selected one in `primary`; segment totals as coloured bars on the left;
    - under either chart: "In any segment" and "In none" counts out of the customer base;
    - clicking a region or column shows its count, share of base and plain-language rule ("UK senders AND NOT Lapsing 60d+"). The canvas's "Save as segment" and "Use in experiment" buttons are out of scope: flat AND rules can't express "not in segment X" (decision 17).

Dashboard:
- Summary cards from `/api/summary` and a by-corridor table.
- The segment list with member counts, source badge and edit/delete.
- Checkboxes that select 2–8 segments, feeding `VennOrUpset`.

Editor:
- Name, plus a `RuleEditor`.
- A live member count from `preview`, debounced 300 ms.
- Save.

- [x] **Step 1: Write failing tests:** choosing a category attribute hides `lt`/`gt`/`between`; choosing `between` renders two inputs and emits `value: [min, max]`.
- [x] **Step 2:** Run the tests. Expected: FAIL.
- [x] **Step 3:** Implement.
- [x] **Step 4:** Run the tests. Expected: PASS. Manual check: create "UK high value" (`send_country eq UK`, `avg_amount_eur gt 500`) and see the live count and a Venn with "All UK".
- [x] **Step 5:** Commit with `feat(ui): segments dashboard and editor`.

---

# Slice 3: Experiment loop (hero)

### Task 12: Experiment model, store and validation

**Files:**
- Create: `backend/app/experiments/models.py`, `backend/app/experiments/validation.py`, `backend/app/experiments/store.py`
- Modify: `backend/app/db.py` (`experiments` table: `experiment_id` PK, `name`, `status` (`draft` | `completed`), `spec` JSON, `market_params_version`, `market_params` JSON, `readout` JSON, `created_at`, `run_at`)
- Test: `backend/tests/experiments/test_validation.py`

**Interfaces:**
- Consumes: `validate_prices`, `PriceCell`, `member_ids`, segment store.
- Produces:
  - `PriceOverride(corridor_id: str | None, fee_eur: float | None = None, fx_margin_bps: int | None = None, fee_delta_eur: float | None = None, fx_delta_bps: int | None = None)`.
    - `corridor_id=None` means bulk: it applies to every targeted corridor.
    - The absolute and delta forms are mutually exclusive per field.
  - `Variant(name: str, share: float, overrides: list[PriceOverride])`. The control is implicit and has no overrides.
  - `DecisionRule`:
    - `mde_rel: float`: relative lift in GP per eligible customer, e.g. 0.03.
    - `max_churn_increase_pp: float = 0.5`
    - `max_send_rate_drop_rel: float = 0.05`
  - `PreRegistration(hypothesis: str (min 20 chars), primary_metric: Literal["gp_per_customer"], guardrails: list[Literal["send_rate","churn"]], decision_rule: DecisionRule)`.
  - `ExperimentSpec`:
    - `name`, `segment_ids: list[int] (≥1)`
    - `eligible_share: float (0,1]`: the part of the segment union in the test
    - `control_share: float`, `variants: list[Variant] (1..3)`
    - `duration_days: int`, `seed: int = 42`, `prereg: PreRegistration`
  - `resolve_prices(spec_variant, base: list[PriceCell], corridors: set[str]) -> list[PriceCell]`.
  - `validate_experiment(conn, spec) -> list[ValidationIssue]`. Issues for:
    - shares not summing to 1 (±1e-6)
    - `duration_days` not in {7, 14, …, 84}
    - a missing pre-reg field
    - any variant price issue (prefixed with the variant name)
    - fewer than 100 eligible customers per arm (Review Focus 1)
    - a variant identical to control: a **warning**, not a blocker
  - `ValidationIssue` gains `severity: Literal["error","warning"] = "error"`.

- [x] **Step 1: Write failing tests:** one per issue above; `resolve_prices` with a bulk `fx_delta_bps=+10` on targeted corridors {UK-PL, DE-PL} changes only those two; a valid spec returns `[]`.
- [x] **Step 2:** Run the tests. Expected: FAIL.
- [x] **Step 3:** Implement.
- [x] **Step 4:** Run the tests. Expected: PASS.
- [x] **Step 5:** Commit with `feat(experiments): spec model and validation`.

### Task 13: Stratified assignment

**Files:**
- Create: `backend/app/experiments/assignment.py`. Test: `backend/tests/experiments/test_assignment.py`

**Interfaces:**
- Produces: `assign_arms(customers: pd.DataFrame[customer_id, corridor_id, is_new], arm_shares: dict[str, float], eligible_share: float, seed: int) -> pd.DataFrame[customer_id, arm]`. The arms are `"control"` plus the variant names.

Algorithm:
1. Sort by `customer_id`.
2. Sample `eligible_share` of the rows with `rng(seed)`.
3. Within each stratum (`corridor_id`, `is_new`), shuffle, then cut by cumulative shares (largest-remainder rounding).

The input is already the de-duplicated union (decision 12).

- [x] **Step 1: Write failing tests:**
  - on 10k rows, every stratum's arm proportions are within ±1 customer of target;
  - the same seed gives an identical frame, and a different seed gives a different one;
  - `eligible_share=0.5` → 5000 rows;
  - every customer appears exactly once.
- [x] **Step 2:** Run the tests. Expected: FAIL.
- [x] **Step 3:** Implement.
- [x] **Step 4:** Run the tests. Expected: PASS.
- [x] **Step 5:** Commit with `feat(experiments): stratified assignment`.

### Task 14: Power calculator

**Files:**
- Create: `backend/app/experiments/power.py`. Test: `backend/tests/experiments/test_power.py`

**Interfaces:**
- Produces:
  - `n_per_arm(sd: float, mde_abs: float, alpha=0.05, power=0.8) -> int`. Formula: `ceil(2·(z₁₋α/₂ + z_power)²·sd²/mde_abs²)`.
  - `suggest_duration(conn, customer_ids: np.ndarray, arms: int, mde_rel: float, control_share: float) -> PowerSuggestion(duration_days: int | None, required_per_arm: int, available_per_arm: int, baseline_gp_per_customer: float, sd: float, underpowered: bool)`.
    - For D in 7…84 (step 7), compute the mean and sd of per-customer GP over the last D days of history. Take `mde_abs = mde_rel × mean`, and return the first D where `available_per_arm = floor(n × min share) ≥ n_per_arm`.
    - If none qualifies, return `duration_days=None` and `underpowered=True`, with numbers for D=84.
  - `GET /api/experiments/power` uses it (wired in Task 17).

- [x] **Step 1: Write failing tests:** `n_per_arm(1.0, 0.1) == 1570`; `n_per_arm(2.0, 0.1) == 6280`; `suggest_duration` on a synthetic DB returns a multiple of 7, or None with `underpowered` true when only 50 customers are given.
- [x] **Step 2:** Run the tests. Expected: FAIL.
- [x] **Step 3:** Implement with `scipy.stats.norm.ppf`.
- [x] **Step 4:** Run the tests. Expected: PASS.
- [x] **Step 5:** Commit with `feat(experiments): power and duration suggestion`.

### Task 15: Experiment runner (simulation)

**Files:**
- Create: `backend/app/experiments/runner.py`. Test: `backend/tests/experiments/test_runner.py`

**Interfaces:**
- Consumes: `member_ids`, `customer_features`, `assign_arms`, `resolve_prices`, `simulate_days`, `Population`, `get_market_params`, `total_cost_pct`, `gross_profit`.
- Produces: `run_experiment(conn, spec: ExperimentSpec) -> RunData`, where `RunData` has:
  - `assignment: DataFrame[customer_id, arm, corridor_id, is_new]`
  - `sim: DataFrame[customer_id, arm, date, amount, fee_eur, fx_margin_bps, gp_eur]`
  - `counterfactual: DataFrame` (same shape)
  - `churn: DataFrame[customer_id, churn_date]`
  - `pre: DataFrame[customer_id, date, amount, gp_eur]`: history over the D days before today, for CUPED and before/after
  - `sensitivity: Series`
  - `params: MarketParams`, `params_version: int`, `segment_member_total: int`

Steps inside:
1. Snapshot the de-duplicated union of segment members (decision 15).
2. Assign arms.
3. Build the `Population` from today's state. Customers already churned keep `churned=True`.
4. `rel_change_i = total_cost_pct(median_amount_i, new) / total_cost_pct(median_amount_i, default) − 1`, where `median_amount_i = exp(amount_mu_i)`.
5. Run `simulate_days` from `today+1` for D days with `rng(spec.seed)`.
6. Compute the counterfactual: the same rng seed and population, with `rel_change=0`. It is the ground-truth "same customers at old price".

- [x] **Step 1: Write failing tests** (seed a 3000-customer DB; spec has variant `+30 bps` on all corridors, 28 days):
  - control-arm sim equals counterfactual for control customers (same seed, rel_change 0);
  - mean transfers per customer in the variant < counterfactual for the same customers;
  - two runs with the same spec give equal `sim`;
  - all `sim.date` are in `(today, today+D]`;
  - fees in `sim` equal the arm's resolved price.
- [x] **Step 2:** Run the tests. Expected: FAIL.
- [x] **Step 3:** Implement.
- [x] **Step 4:** Run the tests. Expected: PASS. Time a 50k-customer, 84-day run and expect under 10 s.
- [x] **Step 5:** Commit with `feat(experiments): simulation runner with counterfactual`.

### Task 16: Analysis and verdict

**Files:**
- Create: `backend/app/experiments/analysis.py`, `backend/app/experiments/readout.py`. Test: `backend/tests/experiments/test_analysis.py`, `test_readout.py`

**Interfaces:**
- Consumes: `RunData`, `DecisionRule`.
- Produces:
  - `per_customer_metrics(assignment, sim, churn, pre, days) -> DataFrame[customer_id, arm, gp, transfers, volume, revenue, sent_any, churned, gp_pre, transfers_pre, volume_pre, revenue_pre, sent_any_pre]`. Missing activity → 0 (Review Focus 3).
  - `winsorize(x, upper_q=0.995) -> np.ndarray`.
  - `cuped(y, x) -> np.ndarray`. θ = cov/var pooled across arms, with θ=0 when var(x)=0 (Review Focus 2).
  - `bootstrap_diff(y_t, y_c, n_boot=2000, seed) -> Estimate(diff, rel, ci_low, ci_high, rel_ci_low, rel_ci_high)`. Constant inputs return a zero-width CI.
  - `verdict(gp: Estimate, churn: Estimate, send: Estimate, rule: DecisionRule, baseline_gp: float) -> Literal["scale","hold","stop","unclear"]`, evaluated in this order:
    1. **stop:** the GP CI lies wholly below 0, OR a guardrail breach (churn diff point estimate > `max_churn_increase_pp/100` with CI excluding 0, or send-rate relative drop > `max_send_rate_drop_rel` with CI excluding 0).
    2. **scale:** the GP CI lies wholly above 0 AND rel ≥ mde_rel, with no breach.
    3. **hold:** the GP CI lies within `±mde_rel × baseline_gp` (a negligible effect).
    4. **unclear:** anything else.
  - `build_readout(run: RunData, spec) -> Readout` (Pydantic, stored as JSON). It has:
    - per variant: `metrics: {gp_per_customer, send_rate, churn_rate, volume_per_customer, revenue_per_customer}` → `Estimate` (GP is CUPED, not winsorised, per build decision D69; the others are winsorised only), `verdict`, and `annualised_gp_impact_eur = gp.diff/D × 365 × segment_member_total × eligible_share`;
    - `daily: [{date, arm, transfers, volume, gp}]`;
    - `by_corridor: [{corridor_id, arm, gp_per_customer: Estimate}]`, flagged `exploratory: true`;
    - `by_segment` (exploratory, when there is more than one segment);
    - `before_after: [{arm, pre: {gp_per_customer, send_rate}, post: {…}}]` (secondary);
    - `ground_truth: {mean_sensitivity_by_arm, true_gp_effect_per_customer (variant sim − counterfactual, same customers), estimate_vs_truth}`;
    - `n_by_arm`, `params_version`, `power` (the Task 14 suggestion at run time).

- [x] **Step 1: Write failing tests:**
  - `cuped` on synthetic data with corr(x,y)=0.7 cuts variance by ≥40% and leaves the mean diff unchanged within 1e-9;
  - `cuped` with constant x returns y;
  - `bootstrap_diff` with a known +1.0 shift on n=5000 has a CI containing 1.0 and excluding 0;
  - constant arrays give `ci_low == ci_high == 0`;
  - a verdict table test with 6 cases (stop by GP, stop by churn breach, scale, hold, unclear wide CI, unclear CI spanning MDE);
  - in a readout from a 3000-customer run, `n_by_arm` sums to the assignment rows and every `by_corridor` item has `exploratory` true.
- [x] **Step 2:** Run the tests. Expected: FAIL.
- [x] **Step 3:** Implement. The bootstrap is vectorised: resample indices with `rng.integers` in chunks of 200.
- [x] **Step 4:** Run the tests. Expected: PASS.
- [x] **Step 5:** Commit with `feat(experiments): CUPED, bootstrap, verdict, readout`.

### Task 16b: Engine validation against ground truth

Unit tests check single runs. This task checks that the engine's verdicts are trustworthy **across many runs**. The simulator knows the true effect (the counterfactual from Task 15), so the analysis can be scored against it. It answers three questions: does it invent wins when nothing changed, do its 95% intervals contain the truth about 95% of the time, and does it detect real effects as often as the power calculator promises?

**Files:**
- Create: `backend/app/experiments/calibration.py` (Monte Carlo runner + CLI: `python -m app.experiments.calibration`)
- Modify: `backend/app/experiments/power.py` (add `power_at`), `backend/pyproject.toml` (a `slow` pytest marker, excluded by default with `addopts = "-m 'not slow'"`), `Makefile` (`make validate`)
- Create (output): `Docs/engine-validation.md`, `Docs/engine-validation.json`
- Test: `backend/tests/experiments/test_calibration.py`

**Interfaces:**
- Consumes: `seed_database`, the segment store, `run_experiment`, `per_customer_metrics`, `winsorize`, `cuped`, `bootstrap_diff`, `verdict`, `n_per_arm`.
- Produces:
  - `power_at(n_per_arm: int, sd: float, effect_abs: float, alpha=0.05) -> float`: the analytic two-sided power, the inverse of `n_per_arm`.
  - `run_scenario(conn, scenario: Scenario, runs: int, first_seed: int = 1000, n_boot: int = 1000) -> ScenarioResult`. Each run is the same spec with `spec.seed = first_seed + i`, so assignment and simulation noise both vary while the customer base stays fixed.
  - `Scenario(name, variant: Variant, duration_days: int, mde_rel: float)`.
  - `ScenarioResult` with one row per run (`seed, estimate, ci_low, ci_high, true_effect, verdict, ci_width_cuped, ci_width_raw`) and a summary:
    - `false_positive_rate`: share of runs whose GP CI excludes 0 (A/A only);
    - `coverage`: share of runs where `ci_low ≤ true_effect ≤ ci_high`, with `true_effect` = that run's variant sim − counterfactual GP per customer (Task 16 ground truth);
    - `detection_rate` vs `predicted_power`: the share of runs whose CI excludes 0 in the true direction, vs `power_at` with the run's n, the control arm's sd and the mean true effect;
    - `bias`: mean(estimate − true_effect), and `bias_in_se`: bias divided by the standard error of that mean;
    - `cuped_width_reduction`: 1 − median(ci_width_cuped / ci_width_raw);
    - `verdict_mix`: counts of scale/hold/stop/unclear.
  - `write_report(results, path_md, path_json)`: a one-page Markdown table plus the raw JSON, stamped with git SHA, seeds, customer count and market-params version.

**Scenarios** (on a 5,000-customer DB seeded with `seed=42`, one segment matching every customer, `eligible_share=1`, 50/50 split, 28 days):

| Scenario | Variant | Runs | Pass band (200 runs; Monte Carlo error ≈ ±1.5 pp) |
|---|---|---|---|
| A/A | no overrides (identical to control) | 200 | false positives 2–9%; "scale" in no more than 5% of runs |
| Increase | bulk `fx_delta_bps=+15` | 200 | coverage 91–98.5%; `abs(bias_in_se) < 3`; detection rate within ±10 pp of predicted power, or above it, since CUPED should beat the plain-sd prediction; CUPED CI width at least 15% narrower |
| Cut | bulk `fx_delta_bps=−15` | 100 | coverage 91–98.5%; abs(mean true effect on transfers) smaller than in Increase (loss aversion, decision 8) |

A scenario outside its band is a finding, not a test failure to hide. Investigate it (`superpowers:systematic-debugging`), fix the engine if it's a bug, and if the cause is a deliberate model choice, record it in the report's "Known deviations" section.

- [x] **Step 1:** From an up-to-date `main`, create the branch `task-16b-engine-validation`.
- [x] **Step 2: Write failing tests** (fast; they run in CI):
  - `power_at(1570, 1.0, 0.1)` is within 0.005 of 0.80, and `power_at(n_per_arm(2.0, 0.15), 2.0, 0.15) ≥ 0.80`;
  - `run_scenario` with 5 runs on a 1,500-customer DB returns 5 rows, all fields finite, different seeds give different estimates, and the same `first_seed` gives identical results;
  - for A/A, `true_effect` is exactly 0 in every row (control and variant share the counterfactual);
  - `write_report` produces Markdown containing a row per scenario and JSON that round-trips.
- [x] **Step 3:** Run `cd backend && uv run pytest tests/experiments/test_calibration.py -v`. Expected: FAIL.
- [x] **Step 4:** Implement. Add one test marked `@pytest.mark.slow` that runs the full scenarios and asserts the pass bands; `make validate` runs it with `-m slow` and then writes the report. Budget: under 10 minutes on a laptop. If slower, cut `n_boot` to 500 before cutting runs.
- [x] **Step 5:** Run `make test` (fast tests, the slow one is skipped) and then `make validate`. Expected: both PASS, or bands missed with an explanation in "Known deviations". Commit the generated `Docs/engine-validation.md` and `.json`.
- [x] **Step 6:** Add the task's `PROGRESS.md` entry with the headline numbers (false positives, coverage, detection vs predicted power, CUPED width reduction). Commit with `test(experiments): Monte Carlo engine validation`.

### Task 17: Experiments API

**Files:**
- Create: `backend/app/experiments/api.py`. Test: `backend/tests/experiments/test_experiments_api.py`

**Interfaces:**
- Produces:
  - `GET /api/experiments` → `[{experiment_id, name, status, segment_names, variants, duration_days, verdicts?, created_at, run_at}]`.
  - `POST /api/experiments` (spec) → 201, draft. `GET`/`PUT`/`DELETE /api/experiments/{id}`. PUT is allowed only on drafts (409 otherwise).
  - `POST /api/experiments/validate` (spec) → `{issues}`.
  - `POST /api/experiments/power {segment_ids, eligible_share, control_share, variants_count, mde_rel}` → `PowerSuggestion`.
  - `POST /api/experiments/{id}/run`: validates (422 on errors), runs, stores the readout and a copy of the market params, and sets `status=completed`. Returns `Readout`.
  - `GET /api/experiments/{id}/readout` → the stored `Readout`. It is never recomputed (Review Focus 5).

- [x] **Step 1: Write failing tests:**
  - create → run → readout round trip;
  - running an invalid spec → 422;
  - PUT on a completed experiment → 409;
  - after `save_market_params` with `price_weight=3`, `GET readout` is byte-identical to before and still reports the old `params_version` (Review Focus 5).
- [x] **Step 2:** Run the tests. Expected: FAIL.
- [x] **Step 3:** Implement.
- [x] **Step 4:** Run the tests. Expected: PASS.
- [x] **Step 5:** Commit with `feat(api): experiments`.

### Task 18: Experiments UI (list, setup, readout)

**Files:**
- Create: `frontend/src/components/PriceOverrideTable.tsx`, `frontend/src/components/MetricCI.tsx`, `frontend/src/components/VerdictBadge.tsx`
- Create: `frontend/src/pages/Experiments.tsx`, `frontend/src/pages/ExperimentEdit.tsx`, `frontend/src/pages/ExperimentReadout.tsx`
- Test: `frontend/src/components/MetricCI.test.tsx`, `frontend/src/pages/ExperimentEdit.test.tsx`

**Interfaces:**
- Consumes: `/api/experiments*`, `/api/segments`, `/api/prices`.
- Produces:
  - `MetricCI({label, estimate, unit, higherIsBetter})`: a point estimate, a CI bar with a zero line, and the relative %, formatted with `effect` and `interval`. The effect is coloured by its interval, not its point: `verdict-scale` green only when the whole CI is on the good side of 0, `verdict-stop` red when it is wholly on the bad side, `ink` when it spans 0.
  - `VerdictBadge({verdict})`: a `Badge` from `VERDICT_STYLES`, always icon + word + colour (scale=green check, hold=grey pause, stop=red cross, unclear=amber question mark).
  - Charts use `ARM_COLORS`: control grey and dashed, variants solid, CI bands at 15% opacity. Exploratory sections carry the dashed "Exploratory" `Badge`.
  - `PriceOverrideTable({base, targetedCorridors, value, onChange})`: default vs variant per corridor with the Δ in bps and €, plus a bulk row.

Setup form sections, in order:
1. Name and segments (multi-select, showing the union count).
2. Eligible share and split (control + variants).
3. Variant prices (`PriceOverrideTable` per variant).
4. Pre-registration: hypothesis, guardrails and the decision-rule fields.
5. Duration: the power suggestion, with an override; picking below the suggestion shows an "Underpowered" warning.
6. Validate and Run buttons. Issues are listed inline; warnings don't block Run.

Readout page:
- A verdict header per variant.
- `MetricCI` rows.
- Annualised GP impact.
- Recharts daily lines per arm (transfers, GP).
- A by-corridor table labelled "Exploratory".
- A before/after panel labelled "Secondary: not a controlled comparison".
- A "Reveal ground truth" toggle showing sensitivity by arm and the true vs estimated effect.
- The pre-registration shown read-only at the top.

- [x] **Step 1: Write failing tests:**
  - `MetricCI` with a CI spanning zero renders the text "includes 0";
  - in `ExperimentEdit`, choosing a duration below the mocked power suggestion shows "Underpowered";
  - Run stays disabled while validate returns an error issue.
- [x] **Step 2:** Run the tests. Expected: FAIL.
- [x] **Step 3:** Implement.
- [x] **Step 4:** Run the tests. Expected: PASS. Manual hero check on the 50k seed: segment "UK all", variant "+15 bps", 28 days → the readout renders in under 15 s end to end.
- [x] **Step 5:** Commit with `feat(ui): experiment setup and readout`. **Milestone: demoable.**

---

# Slice 4: k-prototypes clustering

### Task 19: Clustering engine

**Files:**
- Create: `backend/app/clustering/kproto.py`, `backend/app/clustering/describe.py`. Test: `backend/tests/clustering/test_kproto.py`, `test_describe.py`

**Interfaces:**
- Consumes: `customer_features`, `Rule`, `ATTRIBUTES`.
- Produces:
  - `NUMERIC = ["age","monthly_income_eur","avg_amount_eur","freq_per_month","days_since_last","tenure_days","gp_90d_eur"]` and `CATEGORICAL = ["gender","nationality","send_country","corridor_id"]`.
  - `elbow(features, ks=range(2,9), sample=5000, seed=42) -> list[{k, cost}]`.
  - `fit_clusters(features, k, sample=10000, seed=42) -> ClusterResult(labels: np.ndarray (all customers, via predict), centroids, cost)`.
    - Numerics: log1p for income, amount, days and gp, then standard scaling.
    - `KPrototypes(n_clusters=k, init="Cao", random_state=seed, n_init=3)`.
  - `profiles(features, labels) -> list[{cluster, size, share, avg_amount_eur, freq_per_month, days_since_last, gp_90d_eur, top_corridors: [(id, share)], top_nationality, gender_mix}]`.
  - `project_2d(features, labels, sample=3000, seed=42) -> list[{x, y, cluster}]`: PCA on the scaled numerics plus one-hot categoricals.
  - `propose_rules(features, labels, cluster: int, max_depth=3) -> ProposedRules(rules: list[Rule], precision: float, recall: float, member_count: int)`.
    - Fit a one-vs-rest `DecisionTreeClassifier(max_depth, min_samples_leaf=50, class_weight="balanced")` on raw numerics plus one-hot categoricals.
    - Pick the leaf predicting the cluster with the highest F1.
    - Turn its path into AND rules: numeric splits become `lte`/`gt`, rounded to 2 sig. figs; a one-hot split becomes `eq` (>0.5) or `ne` (≤0.5).
    - Merge repeated bounds on the same attribute.

- [x] **Step 1: Write failing tests** on a synthetic frame with 3 planted, well-separated groups:
  - `fit_clusters(k=3)` recovers them with adjusted Rand index > 0.8;
  - `elbow` costs are non-increasing;
  - `propose_rules` for a group planted by `avg_amount_eur > 1000` returns a rule on `avg_amount_eur` with op `gt` and precision > 0.9;
  - all returned rules pass `compile_rules`;
  - the same seed gives the same labels.
- [x] **Step 2:** Run the tests. Expected: FAIL.
- [x] **Step 3:** Implement.
- [x] **Step 4:** Run the tests. Expected: PASS. Time `fit_clusters` at k=5 on 50k customers and expect under 60 s; if slower, lower `sample`.
- [x] **Step 5:** Commit with `feat(clustering): k-prototypes, profiles, projection, rule proposal`.

### Task 20: Clustering API and screen

**Files:**
- Create: `backend/app/clustering/api.py`, `frontend/src/pages/Clustering.tsx`. Test: `backend/tests/clustering/test_clustering_api.py`, `frontend/src/pages/Clustering.test.tsx`

**Interfaces:**
- Produces:
  - `POST /api/clustering/elbow {ks?}` → `[{k, cost}]`.
  - `POST /api/clustering/run {k, seed?}` → `{run_id, k, profiles, projection, proposed: [{cluster, rules, precision, recall, member_count}]}`. The result is cached in memory by `(k, seed, meta.seed)`.
  - `POST /api/clustering/{run_id}/save {cluster, name}` → 201 Segment with `source="cluster"` and `source_meta={run_id, k, cluster, precision, recall}`. Only rules are stored, never a member list (decision 18).

Screen:
- An elbow line chart, then a k picker.
- A scatter (Recharts `ScatterChart`, colour by cluster from `SEGMENT_COLORS`).
- A grid of profile cards. Each card shows the proposed rules, precision and recall, plus a "Save as segment" name field and button.

- [x] **Step 1: Write failing tests:** the API save → `GET /api/segments` includes `source == "cluster"` and the rules equal the proposal. In the UI, the card shows "precision 92%" from mocked data, and Save posts the cluster id.
- [x] **Step 2:** Run the tests. Expected: FAIL.
- [x] **Step 3:** Implement.
- [x] **Step 4:** Run the tests. Expected: PASS.
- [x] **Step 5:** Commit with `feat(clustering): API and screen`.

---

# Slice 5: Market model, packaging, showcase

### Task 21: Market model settings and regeneration

**Files:**
- Create: `backend/app/market/api.py`, `frontend/src/pages/MarketModel.tsx`. Test: `backend/tests/market/test_market_api.py`

**Interfaces:**
- Produces:
  - `GET /api/market-params` → `{version, params, history: [{version, created_at}]}`.
  - `PUT /api/market-params` (params) → a new version. Bounds:
    - weights ≥ 0
    - `0 ≤ loss_aversion ≤ 1`
    - `0 ≤ noise_sd ≤ 1`
    - `0 ≤ baseline_churn_daily ≤ 0.02`
  - `POST /api/admin/regenerate {seed, n_customers}` → `SeedStats`. It deletes experiments and keeps segments.

Page:
- A form of all params, with defaults and a "Reset to defaults" button.
- A formula explainer (the Task 3 formulas rendered as text).
- A note: "Changes apply to new experiments; existing readouts keep the version they ran with".
- A Regenerate data panel with a seed input and a confirm dialog: "This deletes all experiments. Segment definitions are kept."

- [x] **Step 1: Write failing tests:**
  - PUT creates version 2, and GET returns it;
  - an out-of-bounds value → 422;
  - regenerate with a new seed changes the `customers` checksum, keeps segments, and empties experiments (Review Focus 5).
- [x] **Step 2:** Run the tests. Expected: FAIL.
- [x] **Step 3:** Implement. Regeneration runs synchronously behind a page-level spinner.
- [x] **Step 4:** Run the tests. Expected: PASS.
- [x] **Step 5:** Commit with `feat(market): versioned settings and regeneration`.

### Task 22: Packaging, deploy and showcase docs

**Files:**
- Create: `Dockerfile`, `render.yaml`, `frontend/e2e/hero.spec.ts`, `README.md`, `Docs/architecture.md`
- Modify: `backend/app/main.py` (serve `frontend/dist` for non-`/api` paths, and seed on startup if the DB is missing)

**Interfaces:**
- Consumes: everything.
- Produces:
  - A single image: a Node build stage for the frontend, then a Python runtime stage.
  - The container runs `uvicorn app.main:app --port $PORT`. On startup with no DB, it seeds with `PRICING_N_CUSTOMERS` (default 50000) and `PRICING_SEED` (default 42).

- [x] **Step 0:** Check that Task 0 Part B steps 1–2 are done (Docker running, Render account connected to GitHub). If not, stop and ask the user to do it. Part B steps 3–4 (make the repo public, turn on branch protection) come after this task's PR is merged and the README is final.
- [x] **Step 1: Write the Playwright hero smoke test:** open `/segments` → create a segment `send_country eq UK` → open a new experiment → variant bulk `+15 bps` → fill in the pre-reg → Run → the readout shows a `VerdictBadge` and a "Reveal ground truth" toggle.
- [x] **Step 2:** Run `docker build -t pricing . && docker run -p 8000:8000 pricing`, then `npx playwright test --trace off`. Expected: PASS.
- [x] **Step 3:** Write the README sections:
  - the problem;
  - a screenshot per main screen (taken at deviceScaleFactor 2);
  - how the behaviour model works (the formulas);
  - experiment methodology (assignment, CUPED, bootstrap, verdict rules);
  - engine validation: the headline numbers from `Docs/engine-validation.md` (false-positive rate, interval coverage, detection vs predicted power), with a link to the report;
  - how it was built with AI (links to the PRD, decision log, this plan and CLAUDE.md);
  - local run (`make dev`);
  - the hosted link.
- [x] **Step 4:** Add `render.yaml` (Docker web service on the free tier). The owner deploys from their Render account. If the free tier's memory can't hold 50k customers, set `PRICING_N_CUSTOMERS=20000` and say so in the README.
- [x] **Step 5:** Run `make test` and the Playwright test. Expected: all pass. Commit with `chore: docker, deploy, README`.


## Additions after the best-practice review (Tasks 23–26)

These come from recommendations 5, 6, 8 and 10 of `Docs/Pricing Experiments - Best Practice Assessment.md`, settled with the owner on 2026-12-04 (decision log 23–30). Work them in order, one branch and PR each, with the same workflow as every other task. Stored readouts are never recomputed (decision 16), so every new readout field is optional in the frontend types and its section is hidden when it is missing.

### Task 23: Trust checks on the readout

A production readout opens with checks that the experiment ran as designed. Assignment here is deterministic, so the sample ratio check always passes today; it is built and tested on its own so the practice is visible and a future change can't break the split silently.

**Files:**
- Create: `backend/app/experiments/trust.py`. Test: `backend/tests/experiments/test_trust.py`
- Modify: `backend/app/experiments/readout.py` (a `trust` block), `frontend/src/api/types.ts`, `frontend/src/pages/ExperimentReadout.tsx`, `frontend/src/components/VerdictBadge.tsx` (an "untrusted" mark); test the page in `frontend/src/pages/ExperimentReadout.test.tsx` (new)

**Interfaces:**
- Produces:
  - `srm_check(n_by_arm: dict[str, int], planned_shares: dict[str, float]) -> SrmCheck(expected_by_arm: dict[str, float], chi2: float, p_value: float, ok: bool)`: a chi-squared goodness-of-fit test (`scipy.stats.chisquare`) of the observed customers per arm against `total × share`; `ok` is `p_value ≥ 0.001`.
  - `balance_check(m: pd.DataFrame, arms: list[str], seed: int) -> list[BalanceRow(arm, metric, diff, rel, ci_low, ci_high)]`: per variant vs control, the pre-period `gp_pre` and `send_rate_pre` compared with `bootstrap_diff` at 95% (an A/A on the pre-period). Information only.
  - `Readout.trust: TrustChecks(srm: SrmCheck, balance: list[BalanceRow]) | None`.
- UI: a "Trust checks" card above the variant cards: the planned vs observed split with the p-value, and the pre-period balance table labelled "Information only: with several metrics, some differ by chance". When `srm.ok` is false: a red banner at the top ("The split doesn't match the plan. Don't trust this result until the cause is found.") and the verdict badge shows "untrusted" next to the verdict; the verdict itself is unchanged (decision 23).

- [x] **Step 1:** From an up-to-date `main`, create the branch `task-23-trust-checks`.
- [x] **Step 2: Write failing tests:**
  - `srm_check({"control": 5000, "A": 5000}, {"control": 0.5, "A": 0.5})` has `p_value == 1` and `ok`; `{"control": 5200, "A": 4800}` at 50/50 is not `ok` (p ≈ 6e-5); a 25/25/50 plan matched within rounding is `ok`;
  - `balance_check` on a frame where both arms have the same pre-period values gives `diff == 0` for both metrics; it returns one row per variant and metric;
  - a real readout (the `test_readout.py` fixture) has `trust.srm.ok` true, and the readout JSON round-trips;
  - the page shows the card, hides it for a readout without `trust`, and shows the banner and "untrusted" mark when `srm.ok` is false.
- [x] **Step 3:** Run `cd backend && uv run pytest tests/experiments/test_trust.py -v` and `cd frontend && npx vitest run src/pages/ExperimentReadout.test.tsx`. Expected: FAIL.
- [x] **Step 4:** Implement. Any new UI pattern (the banner) goes into `components/ui` and the style guide first.
- [x] **Step 5:** Run `make test` and `cd frontend && npm run build`. Expected: PASS. Commit with `feat(experiments): trust checks on the readout`.

### Task 24: CUPED-aware power

The readout uses CUPED, which narrows intervals by about 23% in the engine validation, but the power calculator plans with the plain variance, so suggested durations are longer than needed.

**Files:**
- Modify: `backend/app/experiments/power.py`, `backend/app/experiments/calibration.py`, `frontend/src/api/types.ts`, `frontend/src/pages/ExperimentEdit.tsx`. Test: `backend/tests/experiments/test_power.py`, `backend/tests/experiments/test_calibration.py`, `frontend/src/pages/ExperimentEdit.test.tsx`

**Interfaces:**
- Produces:
  - `cuped_rho(conn, customer_ids: np.ndarray, days: int) -> float`: the correlation of per-customer GP between two back-to-back `days`-long windows of history ending today, (today − 2D, today − D] and (today − D, today]; 0 when either window has no variance.
  - `suggest_duration` plans with `sd_cuped = sd × sqrt(1 − ρ²)`, with ρ from `cuped_rho` for each candidate D, and `alpha = 0.05 / variants` as now. `PowerSuggestion` gains `rho`, `variance_reduction` (= ρ²), `sd_cuped`, `duration_days_plain` and `required_per_arm_plain` (the old calculation, for comparison).
- UI: the Duration card shows "Suggested: N weeks with CUPED (variance −X%). Without CUPED: M weeks."
- Validation (decision 29): `calibration.py` predicts power with `sd_cuped` (ρ from the scenario's history). The Increase band becomes symmetric: detection within ±10 pp of predicted power.

- [x] **Step 1:** From an up-to-date `main`, create the branch `task-24-cuped-power`.
- [x] **Step 2: Write failing tests:**
  - `cuped_rho` on a synthetic DB where each customer's GP is identical in both windows is 1, and with no shared signal is near 0;
  - on the test DB, `suggest_duration(...).required_per_arm ≤ required_per_arm_plain` and `duration_days ≤ duration_days_plain`, with `required_per_arm == n_per_arm(sd_cuped, …)`;
  - the existing power tests still pass, with their expectations moved to the `_plain` fields where they pinned the old numbers;
  - the Duration card shows both durations.
- [x] **Step 3:** Run the tests. Expected: FAIL.
- [x] **Step 4:** Implement.
- [x] **Step 5:** Run `make test`, then `make validate`. Expected: PASS and all bands met; a missed band is a finding to explain in "Known deviations" (as in Task 16b). Commit the regenerated `Docs/engine-validation.*`. Update the README's power and validation lines. Commit with `feat(experiments): CUPED-aware power`.

### Task 25: Churn-aware annualised impact

Today's annualised impact is `diff / D × 365 × eligible customers`: a point estimate with no range, scaled to the tested share only, and blind to churn building up after the test (assessment, step 4).

> **Changed during the task (decision 31):** validation showed the single constant-churn projection below overstated the loss from a +15 bps rise about 3× (56% coverage). `project_annual` now also returns `per_customer_fading` (the variant's churn difference fades linearly over 90 days after the test), divides GP per active day by `season_factor(conn, ids, start, days)` from last year's history, and the readout shows the range between the two scenarios. Validation checks that the range (both scenarios' CIs) covers the true effect in at least 85% of runs. See build decisions D98–D101.

**Files:**
- Create: `backend/app/experiments/projection.py`. Test: `backend/tests/experiments/test_projection.py`
- Modify: `backend/app/market/engine.py` (totals-only mode), `backend/app/experiments/runner.py` (per-customer active days; the 365-day truth), `backend/app/experiments/readout.py`, `backend/app/experiments/calibration.py`, `frontend/src/api/types.ts`, `frontend/src/pages/ExperimentReadout.tsx`. Tests: `backend/tests/market/test_engine.py`, `backend/tests/experiments/test_readout.py`, `backend/tests/experiments/test_calibration.py`

**Interfaces:**
- Produces:
  - Engine: `simulate_totals(pop, start, days, rel_change, p, rng) -> TotalsResult(transfers: np.ndarray, amount: np.ndarray, churn_date: np.ndarray)`, per customer, drawing random numbers in exactly the same order as `simulate_days` (common random numbers), so its totals equal `simulate_days` aggregated per customer. GP per customer follows from the totals, because each customer pays one price: `transfers × (fee − cost_fixed) + amount × (fx_bps − cost_bps) / 10,000`. Memory stays O(customers), not O(transfers) (decision 26).
  - `project_annual(m: pd.DataFrame, arm: str, days: int, horizon: int = 365, n_boot: int = 2000, seed: int = 0, level: float = 0.95) -> Projection(per_customer: Estimate, assumptions: list[str])`. Per arm, from the test data only: `g` = GP per active customer-day, `h` = churn events per active customer-day, `s0` = share of customers active at the start. Projected GP per customer over the horizon = `s0 × g × (1 − (1 − h)^horizon) / h` (`s0 × g × horizon` when `h = 0`). The estimate is variant minus control, with a percentile bootstrap CI resampling customers within each arm. `m` gains `active_days` (days alive and signed up during the test).
  - `VariantResult.annual_impact: AnnualImpact(per_customer: Estimate, total_eur: float, total_ci_low: float, total_ci_high: float, population: int, assumptions: list[str])`, scaled to **every customer in the experiment's segments at launch** (`segment_member_total`; decision 25). `annualised_gp_impact_eur` stays for stored readouts.
  - Assumptions, shown on the readout: each arm's daily churn rate from the test holds for the year; churned customers don't return; no new customers join; GP per active day stays at the test's average, including its seasonality.
  - Ground truth: `GroundTruth.true_annual_effect_per_customer: dict[str, float]`: each variant's customers simulated with `simulate_totals` for 365 days at the variant price minus the same at the old price, same seed.
  - The level follows the variant correction (D91): `1 − 0.05 / variants`.
- UI: the "Annualised GP impact" stat shows the total with its CI and "if rolled out to all N customers in the segments", with the assumptions in a note; the ground-truth table gains "True 12-month effect".
- Validation (decision 29): Increase and Cut runs also score how often the projection's CI covers the true 365-day effect per customer. Reported with a band of 85–98.5%. A miss is expected to come from the constant-churn assumption: price-sensitive customers leave first, so the survivors churn less than the test's average; explain it in "Known deviations" rather than tune it away. Budget: `make validate` stays under 5 minutes.

- [x] **Step 1:** From an up-to-date `main`, create the branch `task-25-annual-impact`.
- [x] **Step 2: Write failing tests:**
  - `simulate_totals` with the same seed equals `simulate_days` summed per customer (transfers, amount and churn dates) for a few hundred customers over 28 days, at a non-zero `rel_change`;
  - `project_annual` on a hand-built frame: with no churn and `g` = €0.10 per day, the per-arm projection is €36.50 × `s0`; with `h = 0.01` it is `g × (1 − 0.99^365) / 0.01`; identical arms give an estimate of 0 with a CI containing 0;
  - a real readout: `annual_impact.population == segment_member_total`, the CI contains the estimate, and `true_annual_effect_per_customer` has one entry per variant;
  - the readout page shows the CI and the assumptions, and hides them for a stored readout without `annual_impact`.
- [x] **Step 3:** Run the tests. Expected: FAIL.
- [x] **Step 4:** Implement. Check the readout still builds in under 15 s and peaks below 450 MB on 50k customers, 84 days, three variants (Task 22's memory check).
- [x] **Step 5:** Run `make test`, `npm run build` and `make validate`; commit the regenerated report. Update the README's methodology. Commit with `feat(experiments): churn-aware annualised impact`.

### Task 26: Price elasticity and the GP curve

Several price points can tell the team where profit peaks, not only whether one price beats another (assessment, step 4).

**Files:**
- Create: `backend/app/experiments/elasticity.py`. Test: `backend/tests/experiments/test_elasticity.py`
- Modify: `backend/app/experiments/runner.py` (keep each customer's `rel_change`; the true curve), `backend/app/experiments/readout.py`, `frontend/src/api/types.ts`, `frontend/src/pages/ExperimentReadout.tsx`, `frontend/src/lib/tokens.ts` if the chart needs a new colour

**Interfaces:**
- Produces:
  - Price change of an arm, `x_a`: the mean over its customers of the relative change in total price at their median amount, the quantity the behaviour model reacts to (`runner.py` step 4); 0 for control (decision 27).
  - `elasticity(send: Estimate, x: float) -> Estimate`: the relative change in send rate divided by `x`, CI ends divided by `x` and swapped when `x < 0`. Not defined (None) when `|x| < 0.5%`.
  - `gp_curve(m: pd.DataFrame, x_by_arm: dict[str, float], n_boot: int = 1000, seed: int = 0) -> GpCurve | None` for two or more variants: fit `y = b·x + c·x²` by least squares, where `y` is each variant's relative GP change vs control (control is the origin); best price `x* = −b / 2c` when `c < 0`. Bootstrap customers within arms and refit for a percentile CI of `x*`. `GpCurve(points, b, c, best_x: float | None, best_ci: tuple[float, float] | None, in_range: bool)`; `best_x` is reported only when it lies within the tested range of `x` (including 0), otherwise `in_range` is false (decision 28).
  - Ground truth (decision 28): `GroundTruth.true_curve: list[TruePoint(x, gp_rel)]` for x from −30% to +30% in 5% steps: every customer in the experiment simulated with `simulate_totals` for D days with fee and FX margin both scaled by `1 + x`, against x = 0, same seed; plus `true_best_x`.
  - `Readout.price_response: PriceResponse(x_by_arm, elasticity_by_arm: dict[str, Estimate | None], curve: GpCurve | None) | None`.
- UI: a "Price response" card, marked exploratory: per variant, its price change and transfer elasticity with CI; with two or more variants, a chart of GP change vs price change (points, the fitted curve, the best price with its CI, or "the best price lies beyond the tested range"). When the ground truth is revealed, the true curve and true best price are drawn on the same chart. Not added to `make validate` (decision 29).

- [x] **Step 1:** From an up-to-date `main`, create the branch `task-26-price-response`.
- [x] **Step 2: Write failing tests:**
  - `elasticity` of a −10% send-rate change at `x = +20%` is −0.5, with CI ends divided and swapped correctly for a negative `x`; None at `x = 0.1%`;
  - `gp_curve` on synthetic arms built from `y = 0.5x − 2x²` recovers `b ≈ 0.5`, `c ≈ −2` and `best_x ≈ 12.5%` inside the range; with points all on a rising line, `in_range` is false and `best_x` is None; with one variant it returns None;
  - a real three-variant readout (−15, +15, +30 bps) has `price_response.curve`, a true curve of 13 points with 0 at x = 0, and round-trips as JSON;
  - the page shows the card, the chart only with two or more variants, and hides the card for a stored readout without it.
- [x] **Step 3:** Run the tests. Expected: FAIL.
- [x] **Step 4:** Implement. Re-check the 50k, 84-day, three-variant readout time and memory as in Task 25.
- [x] **Step 5:** Run `make test` and `npm run build`. Update the README's methodology and add the card to a screenshot if the readout screenshot is retaken. Commit with `feat(experiments): price elasticity and GP curve`.

---

## Clustering attributes (Task 27)

Requested by the owner after the plan was complete (decision log 32).

### Task 27: Clustering attribute selector and on-demand elbow

The user chooses which attributes the clustering uses, and the elbow chart is computed only when asked (decision 32).

**Files:**
- Modify: `backend/app/clustering/kproto.py`, `backend/app/clustering/describe.py`, `backend/app/clustering/api.py`, `frontend/src/api/types.ts`, `frontend/src/pages/Clustering.tsx`, `frontend/src/pages/StyleGuide.tsx`. Test: `backend/tests/clustering/test_kproto.py`, `test_describe.py`, `test_clustering_api.py`, `frontend/src/pages/Clustering.test.tsx`, `frontend/src/components/ui/ui.test.tsx`
- Create: `frontend/src/components/ui/CheckboxGroup.tsx`

**Interfaces:**
- Produces:
  - `GROUPS = {"behaviour": [avg_amount_eur, freq_per_month, days_since_last, tenure_days, gp_90d_eur], "demographics": [age, monthly_income_eur, gender, nationality, send_country, corridor_id]}`; `NUMERIC` and `CATEGORICAL` are unchanged.
  - `algorithm(attributes) -> "k-means" | "k-modes" | "k-prototypes"`: numbers only, categories only, or both.
  - `elbow`, `fit_clusters`, `project_2d` and `propose_rules` take `attributes: list[str] | None` (None = all 11) and use only those. `ClusterResult` gains `algorithm`. Profiles keep all their metrics.
  - `GET /api/clustering/attributes` → `[{name, group, kind: "number" | "category"}]`.
  - `POST /api/clustering/elbow {ks?, seed?, attributes?}` and `POST /api/clustering/run {k, seed?, attributes?}`: `attributes` defaults to all 11, must be a non-empty list of known names (422 otherwise). The elbow is no longer cached; a run is kept in memory only so its clusters can be saved, its id including the attributes. Both responses carry `algorithm`; the run also carries `attributes`, and a saved segment's `source_meta` adds `attributes`.
- UI: a `CheckboxGroup` in `components/ui` (and the style guide): grouped checkboxes with preset buttons. On the Clustering page: step 1 "Attributes" with Behaviour and Demographics groups, "All" and "Behaviour only" presets, all selected on load; a "Show elbow chart" button (the chart is no longer fetched on load); "Run clustering" works without the elbow and is disabled with no attribute selected. Changing the selection clears the chart and the results. The results name the algorithm and the attributes used.

- [x] **Step 1:** From an up-to-date `main`, create the branch `task-27-cluster-attributes`.
- [x] **Step 2: Write failing tests:**
  - `algorithm` picks k-means, k-modes and k-prototypes; `fit_clusters` on the planted frame recovers the groups with numbers only and with categories only;
  - `propose_rules` with only `freq_per_month` selected uses no other attribute;
  - the API rejects an empty or unknown attribute list, returns `algorithm`, and a run on behaviour only proposes rules on behaviour only;
  - the page doesn't request the elbow on load, requests it on the button with the selected attributes, sends them with "Run clustering", and clears the results when the selection changes.
- [x] **Step 3:** Run the tests. Expected: FAIL.
- [x] **Step 4:** Implement.
- [x] **Step 5:** Run `make test` and `npm run build`; check the page in the browser. Commit with `feat(clustering): attribute selector and on-demand elbow`.

---

## 12-month true GP curve (Task 28)

Requested by the owner after the plan was complete (decision log 33).

### Task 28: 12-month true GP curve

The ground truth shows which price is truly best over a year next to the best over the test's days, so the reader sees that the price that wins a short test isn't the one to roll out (decision 33).

**Files:**
- Modify: `backend/app/experiments/runner.py` (`_true_curve` takes a number of days; `RunData.true_curve_annual`), `backend/app/experiments/readout.py`, `frontend/src/api/types.ts`, `frontend/src/pages/ExperimentReadout.tsx`, `frontend/src/lib/tokens.ts` and `frontend/src/index.css` only if the second line needs a new colour. Test: `backend/tests/experiments/test_runner.py`, `backend/tests/experiments/test_readout.py`, `frontend/src/pages/ExperimentReadout.test.tsx`

**Interfaces:**
- Produces:
  - `_true_curve(pop, old, params, start, spec, days: int) -> list[tuple[float, float]]`: unchanged method (`CURVE_GRID`, fee and FX margin scaled by `1 + x`, `simulate_totals`, same seed, relative to x = 0), over `days`. `RunData.true_curve` uses `spec.duration_days`; the new `RunData.true_curve_annual` uses `TRUTH_DAYS` (365).
  - `GroundTruth.true_curve_annual: list[TruePoint] = []` and `true_best_x_annual: float | None = None`, the curve's highest point. Both default to empty, so readouts stored before Task 28 still load.
- UI: on the "Price response" chart, when the ground truth is revealed, the 12-month true curve is drawn beside the test-period true curve in a different line style and named in the legend. A sentence compares the two true best prices, e.g. "True best price: +15% over the test's 28 days, +5% over 12 months", with "or more" / "or less" at the grid's edge, as for the test-period curve. Readouts without the 12-month curve show neither. The estimated curve is unchanged. Not added to `make validate` (decision 29).

- [x] **Step 1:** From an up-to-date `main`, create the branch `task-28-annual-true-curve`.
- [x] **Step 2: Write failing tests:**
  - `_true_curve` over 365 days returns 13 points with 0 at x = 0;
  - with a strong churn response (high `churn_weight`), the 12-month true best price is lower than the test-period one;
  - a real readout has `true_curve_annual` (13 points) and `true_best_x_annual`, and round-trips as JSON; a stored readout without them still loads;
  - the page draws the second curve and the comparison sentence only when the ground truth is revealed, and shows neither for a readout without the 12-month curve.
- [x] **Step 3:** Run the tests. Expected: FAIL.
- [x] **Step 4:** Implement. Re-check the 50k, 84-day, three-variant readout time and memory as in Task 26 (6.2 s, 406 MB; limit 450 MB). Expected: about 2.5 s slower (13 runs of 365 days took 3.3 s on 50k synthetic customers).
- [x] **Step 5:** Run `make test` and `npm run build`; check the page in the browser. Update the README's methodology. Commit with `feat(experiments): 12-month true GP curve`.

---

## CUPED in the 12-month projection (Task 29)

Requested by the owner after the plan was complete (decision log 34).

### Task 29: CUPED in the 12-month projection

The 12-month projection adjusts each customer's GP for their GP before the test, as the main GP result does, so a chance head start in one arm is no longer multiplied over a year (decision 34).

**Files:**
- Modify: `backend/app/experiments/projection.py` (`project_annual` applies CUPED when the frame has `gp_pre`; `ASSUMPTIONS` names the adjustment), `backend/app/experiments/readout.py` and `backend/app/experiments/calibration.py` only if the frame they pass lacks `gp_pre`. Test: `backend/tests/experiments/test_projection.py`, `backend/tests/experiments/test_readout.py`, `backend/tests/experiments/test_calibration.py`
- Regenerate: `Docs/engine-validation.md` and `.json` (`make validate`)

**Interfaces:**
- Produces:
  - `project_annual(m, arm, days, ...)`: when `m` has a `gp_pre` column, each customer's `gp` is replaced by `cuped(gp, gp_pre)` over both arms pooled (θ computed once on the full sample, as `_gp_estimate` does) before `_arrays`; the bootstrap resamples the adjusted values. Without `gp_pre`, behaviour is unchanged. Churn (`h`) and the share active at the start (`s0`) are unchanged.
  - `ASSUMPTIONS`: the GP line adds that GP is adjusted for each customer's GP before the test (CUPED).
- UI: none beyond the assumptions text the readout already shows. Stored readouts are frozen and keep their projection.

- [x] **Step 1:** From an up-to-date `main`, create the branch `task-29-cuped-projection`.
- [x] **Step 2: Write failing tests:**
  - two arms with the same behaviour during the test except for a head start planted in one arm's GP (with the same head start before the test): the raw projection shows a difference, the CUPED projection shows about none;
  - with `gp_pre` all zeros, the projection equals the one without `gp_pre`;
  - on data where test GP follows pre-test GP, the projection's CIs are narrower with CUPED;
  - a real readout's assumptions name the adjustment.
- [x] **Step 3:** Run the tests. Expected: FAIL.
- [x] **Step 4:** Implement.
- [x] **Step 5: Validate.** Run `make validate` on `main` and on the branch and compare, per scenario: how often the 12-month range covers the truth (band ≥ 85%; before: 99.5% for +15 bps, 98% for −15 bps), the mean projected vs true 12-month effect, and the CI widths. If coverage falls below 85%, stop and report instead of changing the band.
- [x] **Step 6:** Re-run Low Germany Experiment 3's spec on a copy of the database and record the projection before and after (trial: +€0.28 / −€2.25 → −€1.00 / −€3.52; truth −€5.53). Run `make test` and `npm run build`; check the readout in the browser. Update the README's methodology. Commit with `feat(experiments): CUPED in the 12-month projection`.

---

## UX fixes from the design critique (Task 30)

Requested by the owner after the plan was complete (decision log 35).

### Task 30: Readout summary, form fixes and missing UI components

A design critique of the running app found that the readout's verdict sits more than a screen below its paperwork, that control borders are too faint to see (1.5:1), that the new-experiment form shows errors on a blank form, and that checkboxes, icon buttons and tables are built differently on each page. This task fixes those and the small issues in the same files (decision 35).

**Files:**
- Create: `frontend/src/components/ui/Checkbox.tsx`, `IconButton.tsx`, `EmptyState.tsx`, and table styles in `frontend/src/components/ui/Table.tsx`; `frontend/src/components/ReadoutSummary.tsx`
- Modify: `frontend/src/index.css` and `frontend/src/lib/tokens.ts` (`line-strong`), `frontend/src/components/ui/index.ts`, `frontend/src/pages/StyleGuide.tsx`, `frontend/src/lib/format.ts`, `frontend/src/pages/ExperimentReadout.tsx`, `frontend/src/pages/ExperimentEdit.tsx`, `frontend/src/pages/SegmentsDashboard.tsx`, `frontend/src/components/RuleEditor.tsx`, `frontend/src/components/ui/CheckboxGroup.tsx`, `frontend/src/components/DataTable.tsx`, `frontend/src/components/PriceOverrideTable.tsx`, `frontend/src/pages/MarketModel.tsx`, `frontend/src/api/types.ts`; `backend/app/experiments/analysis.py`, `backend/app/experiments/readout.py`
- Test: `frontend/src/components/ui/ui.test.tsx`, `frontend/src/pages/ExperimentReadout.test.tsx`, `frontend/src/pages/ExperimentEdit.test.tsx`, `frontend/src/lib/format.test.ts`, `backend/tests/experiments/test_analysis.py`, `backend/tests/experiments/test_readout.py`
- Retake: `Docs/screenshots/experiment-readout.jpg` and `experiment-setup.jpg` (`SCREENS=experiment-readout,experiment-setup`)

**Interfaces:**
- Produces:
  - `verdict_reasons(gp, churn, send, rule, baseline_gp, guardrails) -> list[VerdictReason]` next to `verdict()` in `analysis.py`, from the same tests, so the reason can't drift from the verdict. `VerdictReason` names the rule that decided it (`gp_down`, `churn_breach`, `send_breach`, `gp_up_by_mde`, `guardrail_unproven`, `within_mde`, `inconclusive`) and the metric it concerns. `VariantResult.reasons: list[VerdictReason] = []`, so readouts stored before Task 30 still load and show today's generic sentence.
  - `Checkbox` (16 px box, `accent-primary`, the label wraps the box so the whole label is the target; at least 24 px tall), `IconButton` (required `aria-label`, hit area at least 32 px), `EmptyState` (title, text, optional action), and table classes or components for header, cell and number cell. Each goes into the style guide first.
  - `format.ts`: one money rule. Totals (segment, base, 12-month totals) are abbreviated (€18.2k, €2.65m); per-customer and per-transfer amounts keep cents. Both ends of a range use the same rule.
  - `line-strong` becomes `#94A3B8` in `index.css`, `tokens.ts` and the style guide (2.6:1 on white).
- UI:
  - **Readout:** a summary card opens the page: per variant, its verdict badge, the specific reason (e.g. "GP is clearly down: −6.9%, CI −10.8% to −3.4%. Both guardrails held."), GP per customer and the 12-month range. Trust checks become one line ("Split matches the plan ✓ · Arms looked alike before the test ✓") that opens into today's tables; a failed split check stays an open danger alert, as now. The pre-registration record folds into a closed "What was planned" section. The rest of the page keeps its order.
  - **New experiment:** a field's error appears once the user leaves it; all errors appear when Run is pressed. The disabled Run button shows "N to fix", linking to the Checks card. A blank form shows no errors. The "4. Pre-registration" verdict sentence uses the readout's legend text, which includes the guardrail condition for Scale.
  - **12-month GP impact tile:** both ends in one format; the explanation moves out of the tile to the full-width text below it.
  - Every checkbox (Segments Compare, RuleEditor, ExperimentEdit, CheckboxGroup) uses `Checkbox`; the Segments edit and delete icons use `IconButton`; the readout, Market model and price tables use the table styles; "No segments yet" and similar use `EmptyState`.

- [x] **Step 1:** From an up-to-date `main`, create the branch `task-30-ux-fixes`.
- [x] **Step 2: Write failing tests:**
  - `verdict_reasons` returns `gp_down` for a clearly negative GP, `churn_breach` for a churn breach with GP flat, `guardrail_unproven` when GP passes but a guardrail's CI is too wide, and `within_mde` for a Hold; the reasons always agree with `verdict()` on the same inputs;
  - a stored readout without `reasons` still loads;
  - `Checkbox` toggles when its label is clicked; `IconButton` without `aria-label` fails type-checking (a `@ts-expect-error` test); `EmptyState` renders its action;
  - money format: a range from −18,200 to 2,284.41 formats both ends the same way;
  - the readout shows the summary card before the pre-registration record, with each variant's specific reason, and the record is closed until opened; a failed split check is still shown open;
  - a blank new-experiment form shows no errors; leaving the name empty and moving on shows that field's error; pressing Run shows all errors; the Run button names how many to fix.
- [x] **Step 3:** Run the tests. Expected: FAIL.
- [x] **Step 4:** Implement the UI components in the style guide first, then the backend reasons, then the pages.
- [x] **Step 5:** Check contrast with the new `line-strong` and that no checkbox or icon button is below 24 px (the measuring script from the critique). Run `make test` and `npm run build`; check every changed page in the browser at 1440 and 800 px. Retake the two screenshots. Commit with `feat(ui): readout summary, form fixes and missing UI components`.

---

## A readout that tells a story, and an experiment guide (Task 31)

Requested by the owner after the plan was complete (decision log 36).

### Task 31: Readout story, section helpers and the experiment guide

The readout is hard to follow for someone new to experiments. Its sections are regrouped into six chapters that tell a story; every section gets a plain-language description and a "How to read this" helper; and a new "Experiment guide" page explains the steps, the main concepts and how to read results, from the same glossary (decision 36).

**Files:**
- Create: `frontend/src/content/experimentHelp.ts` (glossary, section texts, chapters, guide steps), `frontend/src/components/ui/ChapterLabel.tsx`, `frontend/src/components/SectionHelp.tsx`, `frontend/src/components/AnnualImpactSection.tsx`, `frontend/src/pages/ExperimentGuide.tsx`
- Modify: `frontend/src/components/ui/Card.tsx` and `Disclosure.tsx` (`description`, `help`), `frontend/src/components/ui/index.ts`, `frontend/src/pages/StyleGuide.tsx`, `frontend/src/components/ReadoutSummary.tsx`, `frontend/src/pages/ExperimentReadout.tsx`, `frontend/src/App.tsx` (menu item and route), `frontend/e2e/hero.spec.ts` and `screenshots.spec.ts` if selectors change, `README.md`
- Test: `frontend/src/components/ui/ui.test.tsx`, `frontend/src/content/experimentHelp.test.ts`, `frontend/src/pages/ExperimentReadout.test.tsx`, `frontend/src/pages/ExperimentGuide.test.tsx`
- Retake: `Docs/screenshots/experiment-readout.jpg` (`SCREENS=experiment-readout`)

**Interfaces:**
- Produces:
  - `experimentHelp.ts`, the one source of every text:
    - `GLOSSARY: Record<TermId, { term: string; definition: string }>`: plain-language definitions of at least control, variant, arm, gross profit per customer, confidence interval, "clearly" up or down, minimum detectable effect, guardrail, verdict, pre-registration, split check, balance check, CUPED, bootstrap, the wider interval with several variants, churn, elasticity, exploratory, the 12-month projection and its two churn scenarios, seasonality, and ground truth.
    - `SECTIONS: Record<SectionId, { title: string; description: string; help: { shows: string; ideas: TermId[]; read: string[] } }>` for `result`, `planned`, `trust`, `evidence`, `daily`, `annual`, `price_response`, `by_corridor`, `by_segment`, `before_after`, `ground_truth`. `description` is one or two plain sentences; the technical notes now under some sections (e.g. "Bootstrap intervals (97.5% CI …)") move into `help`.
    - `CHAPTERS: { title: string; sections: SectionId[] }[]`: 1 The answer (result); 2 What we tested (planned, trust); 3 The evidence (evidence, daily); 4 What it means (annual, price_response); 5 Digging deeper (exploratory) (by_corridor, by_segment, before_after); 6 Check against reality (ground_truth).
    - `GUIDE_STEPS`: pick who to test (Segments, Clustering), set up and pre-register, run, read the result; each with a link to its screen.
  - `Card` and `Disclosure` take optional `description` (shown under the title, always visible, also when a `Disclosure` is folded) and `help`. With `help`, a "How to read this" button (`aria-expanded`) sits in the title row and opens the help panel under the description; it starts closed, each section's on its own, and nothing is remembered.
  - `ChapterLabel` (UI kit): a small numbered label above a group of cards, e.g. "1 · The answer".
  - `SectionHelp({ id })`: renders a section's help in three parts (What this shows, Key ideas from the glossary, How to read it) and ends with "More in the experiment guide", linking to `/guide#read-<id>`.
  - `AnnualImpactSection`: the 12-month impact moved out of the variant cards into one section: per variant, the range in the large number style and both scenarios with their CIs; the assumptions listed once below. Readouts stored before decision 31 show their single figure; before Task 25, the straight-line figure.
- UI:
  - **Readout:** the sections in the chapter order above, each under its chapter label, with its description and helper. A failed split check keeps its open danger alert above the chapters. Each variant's evidence card holds only the five metric rows (GP first, marked primary); its GP tile and 12-month tile go (the headline GP stays in Result, the 12-month impact in its own section). Daily charts follow the evidence cards. The ground-truth toggle is unchanged.
  - **Experiment guide** (`/guide`, menu item "Experiment guide" right after "Experiments"): 1 The steps, linked to each screen; 2 Main concepts, the whole glossary, each term with an anchor (`#term-<id>`); 3 How to read results, the six chapters in order with each section's description and help text (`#read-<id>`), and a link to the latest completed experiment's readout when there is one. Small live examples use the real components with example data: the four verdict badges, three interval rows (clearly up, includes 0, clearly down) and a 12-month range.
  - **README:** one line in "The problem" pointing newcomers to the Experiment guide; the Screens table is unchanged.

- [x] **Step 1:** From an up-to-date `main`, create the branch `task-31-readout-story`.
- [x] **Step 2: Write failing tests:**
  - every `SectionId` has a title, a description of at most two sentences and help with at least one idea and one reading point; every idea is a `TermId` in the glossary; every section appears in exactly one chapter;
  - `Card` with `help` shows a "How to read this" button that opens and closes its panel; a folded `Disclosure` still shows its description and help button; two helpers open independently;
  - the readout shows the six chapter labels in order, and the sections in the agreed order (Result before What was planned before the first evidence card before the 12-month impact before By corridor before Ground truth);
  - the 12-month impact is one section with a row per variant, both scenarios and the assumptions once; the evidence card has no GP or 12-month tile; a readout stored before the projection shows the straight-line figure;
  - a section's helper names its glossary terms and links to `/guide#read-<id>`;
  - the guide lists every glossary term with its anchor, the steps with links to Segments, Clustering and a new experiment, and every section's reading text; it links to the latest completed experiment, and says there is none yet when there isn't; the menu shows "Experiment guide" after "Experiments".
- [x] **Step 3:** Run the tests. Expected: FAIL.
- [x] **Step 4:** Implement: the UI kit changes in the style guide first, then the content file, the readout, then the guide.
- [x] **Step 5:** Run `make test` and `npm run build`; check the readout and the guide in the browser at 1440 and 800 px, including a readout with a failed split check and one with several variants. Run the hero e2e test; retake the readout screenshot. List every description, help text and glossary definition in the PR body for the owner's review of the wording. Commit with `feat(experiments): readout story, section helpers and the experiment guide`.

## Fixes from the UX review (Task 32)

A design critique of the menus, buttons and descriptions found two critical and five moderate problems. This task fixes all seven.

### Task 32: UX review fixes: menu, actions, price table and readable rules

**Files:**
- Create: `frontend/src/pages/RegenerateData.tsx`, `frontend/src/lib/forms.ts`
- Modify: `frontend/src/App.tsx` (menu and route), `frontend/src/pages/MarketModel.tsx`, `frontend/src/pages/ExperimentEdit.tsx`, `frontend/src/components/PriceOverrideTable.tsx`, `frontend/src/components/ui/PageHeader.tsx` (`sticky`), `frontend/src/pages/StyleGuide.tsx`, `frontend/src/lib/verdict.ts`, `backend/app/segments/api.py` and `store.py` (`POST /api/segments/corridors`), `backend/app/clustering/describe.py`
- Test: `frontend/src/App.test.tsx`, `frontend/src/pages/{MarketModel,RegenerateData,ExperimentEdit,ExperimentGuide,ExperimentReadout}.test.tsx`, `frontend/src/components/ui/ui.test.tsx`, `backend/tests/segments/test_segments_api.py`, `backend/tests/clustering/test_describe.py`
- Retake: every README screenshot (the menu changes)

**Interfaces:**
- Produces: `POST /api/segments/corridors {segment_ids: 1–8 distinct}` → `{corridor_id: members}` for the union of the segments, corridors with no members left out; `PageHeader` prop `sticky`.
- UI:
  - **Menu:** Test (Segments, Clustering, Experiments), Configure (Pricing, Market model), Data (Customers, Transfers, Regenerate data); Experiment guide and Style guide in the footer. Each item has an icon; group headers have none and are grey.
  - **Regenerate data** moves from Market model to its own page (`/regenerate`), with a danger alert saying what it deletes.
  - **Market model:** "Save as new version" is disabled until a value changes.
  - **New experiment:** the header (Save draft, Run experiment) stays in view; no separate Validate button; the price table shows only corridors the chosen segments send on, its cells stay empty until typed, and "New fee" and "New FX" show each corridor's resulting price; the union size comes from the corridors endpoint.
  - **Readout:** a readout stored without reasons says so and gives the rule for its verdict.
  - **Clustering:** a split that only separates never-senders reads "Transfers, 12 months = 0" (or "> 0"), not "Days since last transfer > 5200".

- [x] **Step 1:** From an up-to-date `main`, create the branch `task-32-ux-review-fixes`.
- [x] **Step 2:** Write failing tests for each fix above.
- [x] **Step 3:** Run the tests. Expected: FAIL.
- [x] **Step 4:** Implement, with the `sticky` header in the style guide first.
- [x] **Step 5:** Run `make test`, `npm run build` and the hero e2e test; check each fix in the browser; retake the README screenshots. Commit with `fix(ui): UX review fixes: menu, actions, price table and readable rules`.

## A Venn diagram to scale (Task 33)

The owner asked for the Venn circles to be sized by segment. The equal circles of the design canvas (D49) said "not to scale", so a big and a small segment looked alike.

### Task 33: Venn diagram to scale

**Files:**
- Create: `frontend/src/lib/venn.ts` (layout), `frontend/src/lib/venn.test.ts`
- Modify: `frontend/src/components/VennOrUpset.tsx`, `frontend/src/components/VennOrUpset.test.tsx`
- Retake: `Docs/screenshots/segments.jpg` (`SCREENS=segments`)

**Interfaces:**
- Produces: `layoutVenn(sizes, regions, box?) → { width, height, circles, labels, exact }`, each label `{ x, y, inside, anchor, box }`; `lensArea`, `distanceForOverlap`, `maskAt`, `labelBox`.
- UI:
  - Circle areas in proportion to segment sizes. With two segments the overlap area is exact too; with three, each pair's overlap is placed exactly where the three distances form a triangle, and the caption says the overlaps are approximate.
  - A region's count sits inside it when the whole number fits; otherwise outside the circles in a bordered pill with a leader line to the region (leaders cross no count and keep clear of each other). Regions with no customers are listed under "No customers:" as clickable buttons.
  - Caption: "To scale: circle and overlap areas match the counts." (two) or "Circle areas to scale; with three segments the overlaps are approximate. The counts are exact." (three).

- [x] **Step 1:** From an up-to-date `main`, create the branch `task-33-venn-to-scale`.
- [x] **Step 2:** Write failing tests: lens area and its inverse; circle areas proportional; a two-segment overlap within 5% when measured on a pixel grid; disjoint and nested cases; pair overlaps for three within 7%; counts inside only when they fit whole; outside counts clear of the circles, their leaders crossing no count and clear of each other in any region order; empty regions listed and clickable.
- [x] **Step 3:** Run the tests. Expected: FAIL.
- [x] **Step 4:** Implement the layout, then the component.
- [x] **Step 5:** Run `make test`, `npm run build` and the hero e2e test; check 2 and 3 segments in the browser; retake the segments screenshot. Commit with `feat(segments): Venn diagram to scale`.

## The interval the verdict checks, on the evidence rows (Task 34)

The owner's readout said "transfers can't yet be shown to fall by less than 5.0% (their CI reaches −5.8%)", but −5.8% appeared nowhere else: the evidence rows gave the interval in the metric's own units only, while guardrails are judged on the relative interval (send rate) or in points (churn).

### Task 34: Relative intervals and guardrail checks on the evidence rows

**Files:**
- Modify: `frontend/src/components/MetricCI.tsx` (`guardrail` prop), `frontend/src/pages/ExperimentReadout.tsx`, `frontend/src/pages/StyleGuide.tsx`
- Test: `frontend/src/components/MetricCI.test.tsx`, `frontend/src/pages/ExperimentReadout.test.tsx`
- Retake: `Docs/screenshots/experiment-readout.jpg` (`SCREENS=experiment-readout`)

**Interfaces:**
- Produces: `MetricCI` prop `guardrail?: { limit, unit: 'pct' | 'pp' }`.
- UI: every evidence row shows the interval in its own units and in %, e.g. "95% CI [−0.10, +0.03] · [−5.8%, +2.1%]". A row for a pre-registered guardrail adds "Guardrail: no worse than −5.0% · CI reaches −5.8%, past the limit" (or "within the limit"), from the same end of the interval the verdict uses.

- [x] **Step 1:** From an up-to-date `main`, create the branch `task-34-relative-ci`.
- [x] **Step 2:** Write failing tests: the % interval beside the absolute one; a relative guardrail and one in points checked against the interval's worst end, past and within; no line without a guardrail; on the readout, a line only for pre-registered guardrails.
- [x] **Step 3:** Run the tests. Expected: FAIL.
- [x] **Step 4:** Implement in `MetricCI`, then pass each guardrail from the readout; add an example to the style guide.
- [x] **Step 5:** Run `make test`, `npm run build` and the hero e2e test; check experiment 5's readout in the browser; retake the readout screenshot. Commit with `feat(experiments): show the % interval and the guardrail check on each evidence row`.

## Duplicate an experiment (Task 35)

The owner wants to take an existing experiment, change its setup and run it, without re-entering everything.

### Task 35: Duplicate an experiment

**Files:**
- Create: `frontend/src/lib/useDuplicateExperiment.ts`, `frontend/src/pages/Experiments.test.tsx`
- Modify: `backend/app/experiments/api.py` (`POST /api/experiments/{id}/duplicate`), `frontend/src/pages/Experiments.tsx`, `frontend/src/pages/ExperimentReadout.tsx`
- Test: `backend/tests/experiments/test_experiments_api.py`, `frontend/src/pages/ExperimentReadout.test.tsx`
- Retake: `Docs/screenshots/experiment-readout.jpg`

**Interfaces:**
- Produces: `POST /api/experiments/{id}/duplicate` → 201, a new draft with the same spec (seed included), named "Copy of <name>" within 80 characters; 404 for an unknown id. Works on drafts and completed experiments; the original is unchanged.
- UI: a "Duplicate" button in the readout header and a copy icon on each row of the Experiments list; both open the copy in the editor, where it can be changed, saved or run.

- [x] **Step 1:** From an up-to-date `main`, create the branch `task-35-duplicate-experiment`.
- [x] **Step 2:** Write failing tests: duplicate a completed experiment as an editable draft with the same spec and seed, change and run it, the original unchanged; the name within 80 characters; 404; the readout button and the list icon post and open the copy; running a saved draft lands on its readout, not on the cached draft.
- [x] **Step 3:** Run the tests. Expected: FAIL.
- [x] **Step 4:** Implement the endpoint, then a shared hook and the two buttons.
- [x] **Step 5:** Run `make test`, `npm run build` and the hero e2e test; duplicate, change and run an experiment in the browser on a copy of the database; retake the readout screenshot. Commit with `feat(experiments): duplicate an experiment to change and run`.

## Clustering starts with nothing selected (Task 36)

The owner wants clustering attributes to be a deliberate choice: step 1 starts with no attribute ticked, and the "All" and "Behaviour only" shortcuts go. The segment rule editor is unchanged.

### Task 36: Clustering attributes start unselected

**Files:**
- Modify: `frontend/src/pages/Clustering.tsx` (`picked` starts as `[]`; no `presets`), `frontend/src/components/ui/CheckboxGroup.tsx` (drop the "All" button and the `presets` prop; Clustering is its only user), `frontend/src/pages/StyleGuide.tsx` (example without presets), `frontend/e2e/screenshots.spec.ts` (tick every attribute on `/clustering` before the elbow, so the screenshot still shows a run on all attributes)
- Test: `frontend/src/pages/Clustering.test.tsx`, `frontend/src/components/ui/ui.test.tsx`
- Retake: `Docs/screenshots/clustering.jpg` (`SCREENS=clustering`)

**Interfaces:**
- Produces: `CheckboxGroupProps` without `presets`; the component renders the groups and the hint only.
- UI: on first load every attribute is unticked, the hint reads "Select at least one attribute.", and "Show elbow chart" and "Run clustering" are disabled. Ticking one enables them.

- [x] **Step 1:** From an up-to-date `main`, create the branch `task-36-clustering-unselected`.
- [x] **Step 2:** Write failing tests: on first load no attribute is checked, both buttons are disabled and the hint shows; ticking "Gender" enables them and the elbow posts `{ attributes: ['gender'] }`; there is no "All" or "Behaviour only" button; `CheckboxGroup` toggles options and renders no buttons. Update the existing tests that relied on everything being ticked (tick the attributes they need first).
- [x] **Step 3:** Run `cd frontend && npx vitest run src/pages/Clustering.test.tsx src/components/ui/ui.test.tsx`. Expected: FAIL.
- [x] **Step 4:** Implement: `useState<string[]>([])` in Clustering, remove `selected = picked ?? all`; remove "All" and `presets` from `CheckboxGroup` and the style guide; update the screenshot script.
- [x] **Step 5:** Run `make test`, `npm run build` and the hero e2e test; check the page in the browser; retake the clustering screenshot. Commit with `feat(clustering): start with no attributes selected`.

## Price changes as an amount or a percentage (Task 37)

The owner wants a variant's bulk price change ("All corridors" row) to be given as an amount (± € fee, ± bps FX) or as a percentage, chosen per field. Corridor rows keep taking a new absolute price.

Decisions from the owner: % on both fee and FX; bulk row only in the UI; one switch per field, starting on € / bps; switching clears that field; input in percent units (3 = +3%), decimals and negatives allowed with no extra cap (the existing price checks catch out-of-range results); the fee rounds to the cent and FX to the nearest whole bps, per corridor; the % is saved in the spec, so edit, duplicate and the readout show it.

### Task 37: Bulk price change as an amount or a percentage

**Files:**
- Create: `frontend/src/components/ui/UnitToggle.tsx` (exported from `components/ui/index.ts`), `frontend/src/lib/experiments.test.ts`
- Modify: `backend/app/experiments/models.py` (`PriceOverride`), `backend/app/experiments/validation.py` (`resolve_prices`), `frontend/src/api/types.ts` (`PriceOverride`), `frontend/src/lib/experiments.ts` (`resolvePrice`, `setBulk`), `frontend/src/components/PriceOverrideTable.tsx` (bulk row), `frontend/src/pages/ExperimentReadout.tsx` (`priceSummary`), `frontend/src/pages/StyleGuide.tsx` (UnitToggle example)
- Test: `backend/tests/experiments/test_validation.py`, `backend/tests/experiments/test_experiments_api.py`, `frontend/src/components/ui/ui.test.tsx`, `frontend/src/pages/ExperimentEdit.test.tsx`, `frontend/src/pages/ExperimentReadout.test.tsx`
- Retake: `Docs/screenshots/experiment-setup.jpg` (`SCREENS=experiment-setup`)

**Interfaces:**
- Produces (backend): `PriceOverride.fee_delta_pct: float | None = None`, `PriceOverride.fx_delta_pct: float | None = None`, in percent units. `one_form_per_field` allows at most one of `fee_eur`, `fee_delta_eur`, `fee_delta_pct`, and at most one of `fx_margin_bps`, `fx_delta_bps`, `fx_delta_pct` (422 otherwise). Allowed on any override; the UI only sets them on the bulk one.
- Produces (rounding, identical in both languages, half up since prices are ≥ 0): fee `floor(fee * (100 + pct) + 0.5) / 100`; FX `floor(fx * (100 + pct) / 100 + 0.5)`. JS uses `Math.round` on the same expressions. Python must not use `round()` here (banker's rounding would differ from the preview at .5).
- Produces (frontend): `setBulk(overrides: PriceOverride[], patch: BulkPatch): PriceOverride[]`, where `type BulkPatch = Partial<Pick<PriceOverride, 'fee_delta_eur' | 'fee_delta_pct' | 'fx_delta_bps' | 'fx_delta_pct'>>`. It merges the patch into the bulk override, drops null and 0 fields, removes the bulk override when nothing is left, and keeps it first.
- Produces (UI): `UnitToggle({ label, options: { value: string; label: string }[], value, onChange })`, a two-option segmented control (radio group with accessible name `label`), tokens only. In the bulk row the fee cell has a `UnitToggle` labelled "`<name>` bulk fee unit" with options € and %, and the FX cell one labelled "`<name>` bulk FX unit" with options bps and %. The input keeps its label ("A bulk fee change", "A bulk FX change") and its suffix follows the unit ("± €", "± bps", "± %"); FX in bps stays integer-only, % accepts decimals. A toggle starts on % when the saved override has that field's `_pct`, otherwise on € / bps; switching sets the other form's field to null (clears the value).
- Readout: `priceSummary` shows "all corridors: fee +10.0%, FX +3.0%" using `signedPct(pct / 100)`.

- [x] **Step 1:** From an up-to-date `main`, create the branch `task-37-percent-price-change`.
- [x] **Step 2:** Write failing backend tests in `test_validation.py`: `fx_delta_pct=3` on 120 bps gives 124; `fx_delta_pct=1` on 50 bps gives 51 (50.5 rounds half up; banker's rounding would give 50); `fee_delta_pct=10` on €2.00 gives €2.20; `fee_delta_pct=1` on €2.50 gives €2.53 (252.5 cents, half up); a corridor's own `fee_eur` still wins over the bulk %; giving `fee_delta_eur` and `fee_delta_pct` together raises; `fee_delta_pct=-150` gives a negative fee that `validate_prices` reports as out of bounds. In `test_experiments_api.py`: a spec with a bulk `fx_delta_pct` saves, reads back unchanged and runs.
- [x] **Step 3:** Run `cd backend && uv run pytest tests/experiments/test_validation.py tests/experiments/test_experiments_api.py -v`. Expected: FAIL.
- [x] **Step 4:** Implement the two fields, the validator and `resolve_prices`. Run the same command. Expected: PASS.
- [x] **Step 5:** Write failing frontend tests: in `lib/experiments.test.ts`, `resolvePrice` gives the same numbers as Step 2's backend cases, and `setBulk` merges, drops empty fields and removes an empty bulk; in `ui.test.tsx`, `UnitToggle` reports the chosen option; in `ExperimentEdit.test.tsx`, switching "A bulk FX unit" to % and typing 3 shows New FX 124 for a 120 bps corridor and saves `{ corridor_id: null, fx_delta_pct: 3 }`, switching back clears the value, and an experiment loaded with `fee_delta_pct` opens with the fee toggle on %; in `ExperimentReadout.test.tsx`, the variant line reads "all corridors: FX +3.0%".
- [x] **Step 6:** Run `cd frontend && npx vitest run src/lib/experiments.test.ts src/components/ui/ui.test.tsx src/pages/ExperimentEdit.test.tsx src/pages/ExperimentReadout.test.tsx`. Expected: FAIL.
- [x] **Step 7:** Implement `UnitToggle` and its style-guide example first, then the types, `resolvePrice`, `setBulk`, the bulk row and `priceSummary`. Run the same command. Expected: PASS.
- [x] **Step 8:** Run `make test`, `npm run build` and the hero e2e test (it types 15 into "A bulk FX change" in bps mode and must still pass); in the browser, set fee +10% and FX +3% on a variant, check the New columns, save, duplicate and run it, and check the readout; retake the setup screenshot. Commit with `feat(experiments): give a bulk price change as an amount or a percentage`.

## Variant prices as a list of change rules (Task 38)

From the design critique of the price controls (option B). The owner needs bulk and per-corridor changes, each given as a new price, a ± amount or a ± %. Today the bulk row takes a change and corridor rows take a new price, and a corridor's own price silently overrides the bulk change. A variant's prices become an ordered list of rules over a read-only result table that names the rules behind each price.

Decisions from the owner: a rule can cover a list of corridors (empty = all); one field per rule; a new saved shape, with old experiments converted when read; rules apply top to bottom (a new price replaces, ± amount and ± % build on the result so far) and can be reordered; a non-blocking warning on a rule that changes nothing; one task and one PR.

### Task 38: Variant prices as a list of change rules

**Files:**
- Modify: `backend/app/experiments/models.py` (`PriceChange` replaces `PriceOverride`; `Variant.changes` replaces `overrides`), `backend/app/experiments/validation.py` (`resolve_prices`, rule warnings), `backend/app/experiments/store.py` (specs leave the store in the new shape), `backend/app/experiments/calibration.py`, `frontend/src/api/types.ts`, `frontend/src/lib/experiments.ts`, `frontend/src/pages/ExperimentEdit.tsx`, `frontend/src/pages/ExperimentReadout.tsx` (`priceSummary`), `frontend/src/pages/StyleGuide.tsx`, `frontend/e2e/hero.spec.ts`, `Docs/architecture.md`
- Create: `frontend/src/components/PriceChangeList.tsx` (rule list and result table; replaces `PriceOverrideTable.tsx`, which is deleted), `frontend/src/components/PriceChangeList.test.tsx`
- Test: `backend/tests/experiments/test_validation.py`, `test_store.py`, `test_experiments_api.py`, `test_runner.py`, `test_readout.py`, `test_calibration.py`; `frontend/src/lib/experiments.test.ts`, `frontend/src/pages/ExperimentEdit.test.tsx`, `frontend/src/pages/ExperimentReadout.test.tsx`
- Retake: `Docs/screenshots/experiment-setup.jpg` (`SCREENS=experiment-setup`)

**Interfaces:**
- Produces (backend model):
  - `PriceChange(corridor_ids: list[str] = [], field: Literal["fee", "fx"], method: Literal["set", "add", "pct"], value: float)`. `corridor_ids` empty means every targeted corridor. Unknown or repeated corridor ids give a 422. For `field="fx"` with `set` or `add`, `value` must be a whole number (422 otherwise).
  - `Variant.changes: list[PriceChange] = []`. A `model_validator(mode="before")` on `Variant` reads the old `overrides` key: each old override becomes up to two changes, the fee one first and then the FX one, in the old order. `corridor_id=None` maps to `[]`, `fee_eur`/`fx_margin_bps` to `set`, `*_delta_eur`/`*_delta_bps` to `add` and `*_delta_pct` to `pct`. A spec with both keys gives a 422.
- Produces (pricing): `resolve_prices(variant, base, corridors)` applies `variant.changes` in list order to each targeted corridor the change covers.
  - `set` replaces.
  - `add` adds; the fee result is rounded to the cent.
  - `pct` uses `apply_pct_fee` / `apply_pct_fx` (unchanged from Task 37, half up).
  - FX stays an `int`.
- Produces (warnings, `severity="warning"`, field `variants.<name>.changes.<j>`, j 0-based, message rules 1-based):
  - "`<name>`: rule `<j+1>` changes nothing: no eligible customers send on its corridors." when none of its corridors are targeted.
  - "`<name>`: rule `<j+1>` changes nothing: rule `<k+1>` replaces it on `<corridors>`." when, on every targeted corridor it covers, a later `set` on the same field also applies.
  - "`<name>`: rule `<j+1>` changes nothing." for `add` or `pct` with value 0.
  - These replace the old per-override "has no effect" warning. The "charges the same as control" warning stays.
- Produces (store): `store` rows return `spec` as `ExperimentSpec.model_validate(raw).model_dump(mode="json")`, so the API and the UI only ever see `changes`. Stored readouts are not touched (Review Focus 5).
- Produces (frontend):
  - `type PriceChange = { corridor_ids: string[]; field: 'fee' | 'fx'; method: 'set' | 'add' | 'pct'; value: number }`.
  - `resolvePrice(base: PriceCell, changes: PriceChange[]): PriceCell`, same rules as the backend.
  - `changesBehind(base: PriceCell, changes: PriceChange[], field: 'fee' | 'fx'): number[]` gives the 1-based numbers of the rules that shaped this price: rules applied after the last `set` on that field, that `set` included.
  - `PriceChangeList({ base, targetedCorridors, value, onChange, name, issues })` shows:
    - **The rule list.** "Variant A changes", one row per rule:
      - number;
      - scope: an "All corridors" option or a multi-select of the targeted corridors;
      - field: Fee | FX margin;
      - method: New price | ± amount | ± %;
      - value: a `NumberCell` whose suffix follows field and method (€, bps, ± €, ± bps, ± %);
      - "Move up", "Move down" and "Remove" icon buttons;
      - the rule's warning under it.
      - An "Add change" button adds `{ corridor_ids: [], field: 'fx', method: 'add', value: 0 }`.
      - With no rules: "Same as control. Add a change to price this variant."
    - **The read-only result table.** Corridor, Fee and FX columns, each showing "default → new (+amount, +%)" and "rules 1, 3", or "–" when unchanged.
  - Accessible names: "`<name>` rule `<n>` corridors", "… field", "… method", "… value", "Move `<name>` rule `<n>` up", and so on.
  - Built from `components/ui` (`InlineSelect`, `NumberCell`, `IconButton`, `CheckboxGroup` in a popover or `Checkbox` list for the corridor multi-select, `Table`). Any new pattern goes into `components/ui` and the style guide first (CLAUDE.md).
- Readout: `priceSummary` lists the rules in order, joined by "; ". Examples: "all corridors: FX +3.0%", "UK→PL, UK→RO: fee €1.29", "all corridors: fee +€0.20". "Same as control" when there are none.

- [x] **Step 1:** From an up-to-date `main`, create the branch `task-38-price-change-rules`.
- [x] **Step 2: Write failing backend tests.**
  - `test_validation.py`:
    - each method on each field, with the Task 37 rounding cases (FX 1% on 50 gives 51; fee 1% on €2.50 gives €2.53);
    - list order: all FX +3% then UK→PL FX +5 bps gives 45 → 46 → 51, and in the reverse order 45 → 50 → 52 (51.5 half up);
    - a `set` after an `add` replaces it;
    - a change for one corridor leaves the others at default;
    - 422 for FX `set` 45.5, an unknown corridor, a repeated corridor, and an old `overrides` key next to `changes`;
    - the three warnings with their exact messages and fields.
  - `test_store.py`:
    - a raw stored spec in the old shape (bulk `fx_delta_bps=15`, then UK→PL `fee_eur=1.29, fx_margin_bps=40`) reads back as `[all fx add 15, UK→PL fee set 1.29, UK→PL fx set 40]`;
    - it resolves to the same prices as before.
  - `test_experiments_api.py`: a spec with `changes` saves, reads back unchanged and runs; duplicating an old-shape experiment gives a `changes` draft.
  - Update `test_runner.py`, `test_readout.py` and `test_calibration.py` to the new shape. Readout and calibration numbers must not change.
- [x] **Step 3:** Run `cd backend && uv run pytest tests/experiments -q`. Expected: FAIL.
- [x] **Step 4:** Implement the model, the old-shape reader, `resolve_prices`, the warnings and the store normalising; update `calibration.py`. Run the same command. Expected: PASS. Then run `uv run pytest -q`. Expected: all pass, and the byte-identical readout test (Review Focus 5) passes unchanged.
- [x] **Step 5: Write failing frontend tests.**
  - `lib/experiments.test.ts`: `resolvePrice` gives the backend's numbers for every Step 2 case, and `changesBehind` gives `[1, 3]` / `[3]` as expected.
  - `PriceChangeList.test.tsx`:
    - empty state;
    - "Add change" adds a rule;
    - choosing UK→PL and UK→RO, Fee, New price and 1.29 shows "€0.99 → €1.29 (+€0.30, +30.3%)" and "rule 1" on both rows;
    - moving a rule up changes the result;
    - "Remove" deletes it;
    - the suffix follows the method;
    - a warning passed in `issues` shows under its rule.
  - `ExperimentEdit.test.tsx`: the variant's rules reach the save payload as `changes`; a loaded experiment shows its rules.
  - `ExperimentReadout.test.tsx`: "all corridors: FX +3.0%; UK→PL, UK→RO: fee €1.29".
- [x] **Step 6:** Run `cd frontend && npx vitest run src/lib/experiments.test.ts src/components/PriceChangeList.test.tsx src/pages/ExperimentEdit.test.tsx src/pages/ExperimentReadout.test.tsx`. Expected: FAIL.
- [x] **Step 7:** Implement any new `components/ui` piece and its style-guide example first, then the types, `resolvePrice`, `changesBehind`, `PriceChangeList`, the editor wiring (pass `variants.<name>.changes.*` warnings through), and `priceSummary`. Delete `PriceOverrideTable.tsx`, and the `UnitToggle` if nothing uses it any more (with its style-guide example). Update the section help text in `ExperimentEdit.tsx`. Run the same command. Expected: PASS.
- [x] **Step 8:** Update the hero e2e test: add a change, All corridors, FX margin, ± amount, 15. Update `Docs/architecture.md` ("variant price changes").
- [x] **Step 9: Check everything.**
  - Run `make test`, `npm run build`, `npm run lint` and the hero e2e test.
  - In the browser, on a copy of the database:
    - build all FX +3%, UK→PL FX +5 bps, and UK→PL, UK→RO fee €1.29;
    - check the result table and its rule numbers, then reorder the rules and check again;
    - check a dead rule warns;
    - run the experiment and check the readout line;
    - open an experiment saved before this change, and duplicate it.
  - Retake the setup screenshot.
  - Commit with `feat(experiments): variant prices as a list of change rules`.

---

## Self-review notes

- **Environment and workflow:** Task 0 Part A sets up tools, GitHub, `gh` and a private repo before Task 1; Part B covers Docker, Render, going public and branch protection around Task 22. Every task from Task 1 on is one branch and one PR, with CI (added in Task 1) green before the user squash-merges.
- **Coverage:** every decision-log item maps to a task:
  - 1–2 → whole plan order
  - 3–4 → T2
  - 5 → T5
  - 6 → T6/T9/T19
  - 7 → T4
  - 8–10 → T3/T15/T21
  - 11–12 → T13
  - 13 → T12
  - 14 → T12/T14/T18
  - 15 → T15
  - 16 → T16/T18
  - 17 → T9–T11
  - 18 → T19–T20
  - 19 → T11/T20
  - 20 → T7/T8/T21
  - 21 → T1
  - 22 → T22
  - 23 → T23
  - 24 → T24
  - 25–26 → T25
  - 27–28 → T26
  - 29 → T24/T25
  - 30 → T23–T26
  - 31 → T25
  - 32 → T27
  - 35 → T30
  - 36 → T31
- **Not built:** Customer, transfer and pricing screens have no create or delete actions (decision 20).
- **Engine validation:** Task 16b scores the analysis against the simulator's ground truth over hundreds of seeded runs (A/A false positives, CI coverage, power, bias, CUPED gain). It runs with `make validate`, not in CI, and its report goes in `Docs/` and the README.
- **Design system:** Task 1b fixes tokens, number formats and base components before any screen exists; Tasks 8, 11, 18 and 20 build on it, and `CLAUDE.md` forbids raw colours and ad-hoc formatting in pages.
- **Open choices left to the implementer:** exact Faker fields beyond those named.
