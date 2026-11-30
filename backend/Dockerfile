# syntax=docker/dockerfile:1
# Citylyst API image: FastAPI + the pipeline's read-only artefacts. The offline pipeline (geopandas,
# rasterio, duckdb, …) is not installed here; it runs on a laptop and only its outputs ship.
#
# Artefacts come from one of two places:
#   1. data/processed/<region>/api/ in the build context (local `docker build`, `railway up --no-gitignore`)
#   2. CITYLYST_ARTIFACTS_URL at startup (a tarball from scripts/package_artifacts.py)
FROM python:3.12-slim

COPY --from=ghcr.io/astral-sh/uv:0.11.11 /uv /uvx /bin/

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    PYTHONUNBUFFERED=1

WORKDIR /app

# Runtime dependencies only (no dev, no pipeline group), cached until the lockfile changes.
COPY pyproject.toml uv.lock README.md ./
RUN uv sync --frozen --no-default-groups --no-install-project

COPY app ./app
COPY pipeline ./pipeline
COPY configs ./configs
RUN uv sync --frozen --no-default-groups

# Bundle artefacts when the build context has them; keep only the api/ folders.
RUN --mount=type=bind,source=.,target=/ctx \
    if [ -d /ctx/data/processed ]; then \
      for api in /ctx/data/processed/*/api; do \
        [ -f "$api/manifest.json" ] || continue; \
        region=$(basename "$(dirname "$api")"); \
        mkdir -p "/app/data/processed/$region" && cp -r "$api" "/app/data/processed/$region/"; \
      done; \
    fi; \
    mkdir -p /app/data/processed; ls /app/data/processed

RUN useradd --create-home --uid 1000 citylyst && chown -R citylyst /app/data
USER citylyst

ENV CITYLYST_DATA_DIR=/app/data/processed \
    PORT=8000
EXPOSE 8000

CMD ["sh", "-c", "exec /app/.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port ${PORT} --proxy-headers --forwarded-allow-ips='*'"]
