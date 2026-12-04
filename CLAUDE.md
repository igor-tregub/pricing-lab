# CLAUDE.md

How to work in this repo. The product is a pricing prototype: a synthetic remittance customer base, rule-based and k-prototypes segmentation, and simulated, pre-registered pricing experiments with an honest statistical readout.

## Sources of truth

- **Spec = `Docs/Pricing Prototype - Decision Log.md`.** It wins wherever it differs from `Docs/Pricing Prototype - PRD.md`.
- **Plan:** `Docs/superpowers/plans/2026-12-03-pricing-prototype.md`. Work it task by task; its checkboxes and `Docs/PROGRESS.md` show where work stands.
- **UI reference:** `Docs/design-system/` (visual only; Task 1b turns it into code).
- **Build decisions:** `Docs/build-decisions.md`, every decision taken while building that the spec and plan didn't settle, by task.

## Commands

Run from the repo root. Tools: uv (Python 3.12) and Node ≥ 22.22 (CI uses Node 24).

| Command | What it does |
|---|---|
| `make install` | `uv sync` in `backend/`, `npm ci` in `frontend/` |
| `make dev` | Backend on :8000 and frontend on :5173; Vite proxies `/api` to the backend |
| `make test` | `pytest` for the backend, then Vitest for the frontend |
| `make seed` | Regenerate the database (the app also seeds itself on first start) |
| `make docker` | Build the production image and run it on :8000 |
| `make e2e` | Playwright hero test against a running app (`BASE_URL`, default :8000) |
| `make validate` | Monte Carlo engine validation (about 2 min); writes `Docs/engine-validation.md` and `.json` |
| `cd backend && uv run pytest tests/test_x.py -v` | One backend test file |
| `cd frontend && npm run build` | Type-check and build the SPA |

Layout: the FastAPI backend lives in `backend/app/` (tests in `backend/tests/`, mirroring `app/`); the React + TypeScript SPA lives in `frontend/src/`. The DuckDB file defaults to `backend/data/pricing.duckdb` (override with `PRICING_DB`) and is git-ignored.

## Conventions

- Test first: write the failing test, watch it fail, then implement.
- Backend: `app.main.create_app(db_path)` builds the app; routes take a connection through the `get_conn` dependency; tables go in `app.db.SCHEMA_DDL`.
- All API routes are under `/api`.
- UI: pages use only the theme tokens, `lib/format.ts` and `components/ui`. No raw hex colours or ad-hoc number formatting in pages. A new pattern is added to `components/ui` and the style guide first. Tokens live in `frontend/src/index.css` (`@theme`) and, for charts, `frontend/src/lib/tokens.ts`; keep both in step.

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

## Team workflow: one branch and one pull request per task

The work simulates a product team's flow on GitHub. The context may be compacted or cleared between tasks, so progress must live in files, not only in chat.

1. **Before starting a task:**
   - `git switch main && git pull`, then read `Docs/PROGRESS.md` and the plan's checkboxes to see where work stands;
   - check the previous task's PR is merged; if not, stop and tell the user;
   - create the task branch: `git switch -c task-NN-<short-name>` (e.g. `task-02-pricing-economics`).
2. **During the task:** commit on the task branch only, never on `main`. The "Commit with …" lines in each task are the commit messages.
3. **After finishing the task, on the task branch:**
   - tick its checkboxes in the plan;
   - append an entry to `Docs/PROGRESS.md` with: task number and name, branch, PR link, what was built (2–4 lines), test results (pass/fail with counts), deviations from the plan, open issues or questions, and the next task with its first step;
   - add this task's section to `Docs/build-decisions.md`: the task name linked to its plan section, the PR link, a one-line description, and each decision as `D<n>` (continuing the numbering) with the decision, **Why**, **If wrong** and **Decided by**. A task with no decisions gets the section with "No decisions beyond the plan.";
   - commit, then `git push -u origin <branch>`;
   - open a PR with `gh pr create --base main`. Title = the task's commit message. Body: what changed, how it was tested (commands and results), deviations, and a link to the task in the plan;
   - wait for CI on the PR (`gh pr checks --watch`). If it fails, fix on the same branch and push again.
4. **Stop.** Post the same short summary and the PR link in chat, and wait. The user reviews and **squash-merges the PR on GitHub**; the agent never merges. Never start the next task until the user says so.
5. **After the user merges:** `git switch main && git pull`, delete the local task branch (`git branch -d <branch>`), then go to step 1 for the next task.

The repo is **private** while building (Task 0) and becomes **public** before the showcase (Task 22). Branch protection is not available on free private repos, so the rules above are followed by process, not enforced by GitHub, until the repo goes public.
