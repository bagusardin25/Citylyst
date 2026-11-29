# Citylyst backend

Offline spatial data pipeline, scoring engine, REST API and AI agent for Citylyst.
The full plan lives in [`docs/backend-plan.md`](../docs/backend-plan.md).

**Status: Phase 1 done for Surabaya.** The pipeline builds every layer from open data, the API serves the
full frontend contract, and the agent runs all three modes with deterministic tools and template narration
(the LLM arrives in Phase 2). Results: [`docs/data-audit-surabaya.md`](../docs/data-audit-surabaya.md) and
[`docs/fase1-model-surabaya.md`](../docs/fase1-model-surabaya.md).

## Setup

Requires [uv](https://docs.astral.sh/uv/). uv installs Python 3.12 on its own if needed.

```bash
cd backend
uv sync
cp .env.example .env   # fill in the keys you have; none are needed to build Surabaya
```

## Pipeline

```bash
uv run citylyst-pipeline run --region surabaya --steps all          # ~80 s once raw data is cached
uv run citylyst-pipeline run --region surabaya --steps model,export  # just re-score
```

| Step | What it does |
|---|---|
| `boundaries` | Regency/city, kecamatan and desa polygons from OCHA COD-AB, matched by BPS code; core and study (core + 2 km buffer) areas |
| `grid` | H3 res-9 cells over the study area with desa/kecamatan codes and an `in_core` flag |
| `poi_overture` / `poi_osm` / `poi_fsq` | Places from Overture (S3), OSM (Geofabrik Java extract) and Foursquare OS Places (needs `HF_TOKEN`, skipped otherwise) |
| `overture_archive` | Saves every Overture release still online (only the latest two are kept upstream). **Run monthly** to build the open/close history |
| `classify` | Maps every POI to a business type, substitute class or `other` (`configs/poi_mapping.yaml`) |
| `audit` | Cross-source de-duplication and the coverage table per business type |
| `buildings` | Overture building footprints per cell |
| `population` | Meta HRSL population and age/sex segments per cell, calibrated to BPS 2020 |
| `osm_context` | Road length by class, industrial land, anchor candidates with polygon areas |
| `anchors` | Campuses, hospitals, markets, malls, offices, stations, schools, clinics, hotels from OSM (incl. multipolygon relations) + Overture |
| `campuses` | Candidate higher-education institutions and campus locations (all regions at once) into `configs/manual/`; only adds rows, never overwrites what you typed |
| `context_layers` | External-factor layers per cell: GHS-POP/BUILT trends 2015–2030, Relative Wealth Index, Ookla speeds, WorldCover land (collected; enter the model in Phase 2) |
| `features` | Base layers per cell and their sums over every catchment ring in use |
| `model` | Expected/Gap from the 12 most similar cells, Feasibility from the holdout-selected model, 20 % holdout validation |
| `export` | API artefacts under `data/processed/<region>/api/` |

Raw downloads go to `data/raw/<source>/`, each logged with URL, date, size and SHA-256 in
`data/raw/manifest.json`. The `data/` folder is git-ignored and rebuilt by the pipeline.

## API

```bash
uv run uvicorn app.main:app --reload --reload-dir app
```

| Endpoint | Notes |
|---|---|
| `GET /health`, `GET /cities` | Loaded regions and artefact versions |
| `GET /cities/{id}` | `CityProfile` |
| `GET /business-types` | The business types in scope (9 for the hackathon) |
| `GET /cities/{id}/anchors` | Map anchors (six contract types) |
| `GET /cities/{id}/cells?business=` | Feasibility, Expected, Existing, Gap, confidence per cell |
| `GET /cities/{id}/competitors?business=` | Existing businesses of that type |
| `POST /cities/{id}/dossier` | Full `RecommendationItem` for one cell × business |
| `GET /cities/{id}/methodology` | Measured holdout, coverage per source, sources |
| `GET /vocabulary` | Controlled vocabulary: sectors, factor groups, drivers, anchor types, enums, unit conventions |
| `GET /catalog/business-types?sector=` | All configured business types, normalised (canonical drivers, sector labels, `scored` flag) |
| `POST /agent/run` | Server-sent events: `step`, `result`, `error` |

To run the frontend against it, set `NEXT_PUBLIC_DATA_MODE=live` and `NEXT_PUBLIC_API_BASE_URL=http://localhost:8000`
in `frontend/.env.local`. CORS allows `localhost:3000–3002` by default (`CORS_ORIGINS`).

## Checks

Configs and artefacts follow [`configs/vocabulary.yaml`](configs/vocabulary.yaml) and are documented in
[`docs/data-dictionary.md`](../docs/data-dictionary.md).

```bash
uv run citylyst-pipeline validate   # configs, vocabulary references and hand-entered data (exit 1 on errors)
uv run pytest                 # classifier, vocabulary and campus grouping rules + API smoke tests
uv run ruff check . && uv run ruff format --check app pipeline tests
node scripts/validate_contract.mjs ../frontend   # with the API running: every response vs the frontend Zod schemas
```
