# Pricing Prototype — common commands. Run from the repo root.
.PHONY: dev backend frontend test test-backend test-frontend seed install validate docker e2e

install:
	cd backend && uv sync
	cd frontend && npm ci

# Backend on :8000 and frontend on :5173 (Vite proxies /api to the backend).
dev:
	$(MAKE) -j2 backend frontend

backend:
	cd backend && uv run uvicorn app.main:app --reload --port 8000

frontend:
	cd frontend && npm run dev

test: test-backend test-frontend

test-backend:
	cd backend && uv run pytest -q

test-frontend:
	cd frontend && npx vitest run --passWithNoTests

# Regenerate the database. The seed CLI (app.seed) arrives in Task 5.
seed:
	cd backend && uv run python -m app.seed

# Monte Carlo engine validation (Task 16b): the slow pass-band test, then the report in Docs/engine-validation.*
validate:
	cd backend && uv run pytest -m slow -q
	cd backend && uv run python -m app.experiments.calibration

# The production image on http://localhost:8000 (stop `make dev` first: same port).
docker:
	docker build -t pricing .
	docker run --rm -p 8000:8000 pricing

# Playwright hero test against a running app (BASE_URL defaults to http://localhost:8000).
e2e:
	cd frontend && npx playwright test hero --trace off
