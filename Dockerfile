# One image: the React app is built with Node, then served by the FastAPI backend with Python.
# docker build -t pricing . && docker run -p 8000:8000 pricing   →   http://localhost:8000

# --- 1. Build the frontend ---
FROM node:24-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# --- 2. Python runtime ---
FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.8 /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy PYTHONUNBUFFERED=1
WORKDIR /app/backend
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY backend/app ./app
COPY --from=frontend /app/frontend/dist /app/frontend/dist

# The database is created on first start (PRICING_SEED_ON_START=1): PRICING_N_CUSTOMERS customers from PRICING_SEED.
ENV PRICING_DB=/app/data/pricing.duckdb \
    PRICING_STATIC=/app/frontend/dist \
    PRICING_SEED_ON_START=1 \
    PRICING_N_CUSTOMERS=50000 \
    PRICING_SEED=42 \
    PORT=8000
EXPOSE 8000
CMD ["sh", "-c", "exec /app/backend/.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port ${PORT}"]
