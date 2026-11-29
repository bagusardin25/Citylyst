# Citylyst

*Find the business your city is missing.*

**Citylyst** is a spatial AI agent built for **SLAY HACKS 2026** that helps aspiring small-business owners figure out **what business a city needs, where to open it, and whether it fits their capital, time, and skills**. Instead of choosing a business by gut feel or copying trends, Citylyst divides a city into ~175 m H3 hexagons, estimates expected supply from comparable areas, exposes unmet demand on an interactive 2D/3D map, and audits every recommendation with permits, risks, and reverse break-even math.

> **Project status:** The interactive **frontend** (`frontend/`) and frontend-to-backend domain contract are implemented and runnable locally with a deterministic **Surabaya pilot dev fixture** (`NEXT_PUBLIC_DATA_MODE=mock`). The FastAPI backend, open-data ETL pipeline (Overture / Foursquare OS / OSM / WorldPop), live LLM tool-calling agent, and measured holdout validation run are in progress. Whenever mock mode is active, the UI displays an explicit **`DEV FIXTURE`** badge so synthetic numbers are never mistaken for measured data.

---

## Landing Page Preview

### Hero & Live 3D H3 Opportunity Gap Map
![Citylyst landing page hero with interactive 3D H3 opportunity gap preview over Surabaya and transparency strip](assets/screenshots/landing-hero.png)

### Opening Story (*Meet Mr. A*) & Three Workspace Modes
![Opening story introducing Mr. A's Rp50M Surabaya scenario and the three scoring modes: M1 Recommend, M3 Inspect Point, and M2 Find Spot](assets/screenshots/landing-story-modes.png)

### Core Principles, Workspace Entry & Open-Data Attribution
![Citylyst design principles — deterministic numbers from open data, narrative from AI — with workspace CTA and full open-data attribution footer](assets/screenshots/landing-principles.png)

*Screenshots captured from the local Surabaya pilot in `DEV FIXTURE` mode (`NEXT_PUBLIC_DATA_MODE=mock`); values shown are illustrative synthetic data.*

---

## Why Citylyst?

### The Problem
- Aspiring entrepreneurs with modest capital (**Rp10M–Rp100M / ~$600–$6,200** — e.g., laid-off employees, retirees, or shop-house owners) usually pick a business and location based on intuition or trends.
- One street ends up crowded with cafés while the next district lacks a laundry or pharmacy.
- Existing site-selection tools (SiteZeus, Placer.ai) are enterprise-priced, assume you already know what business to open, and lack Indonesian MSME context (KBLI codes, OSS-RBA risk-based licensing, RDTR zoning).

### The Approach
**The numbers come from data. The words come from AI.**
- **Deterministic scoring, auditable AI:** Every score, comparison, permit lookup, and break-even figure is computed by structured tools and rendered directly from validated JSON. The LLM plans tool calls, narrates findings, and answers follow-ups without inventing figures.
- **Spatial unit = 175 m hexagon:** Cities are partitioned into Uber H3 resolution-9 cells (~3,200 hexagons for the Surabaya pilot), capturing neighborhood-level catchment areas rather than city-wide averages.

---

## Core Concepts

### 1. Two Separate Scores (Never Blended)
For every hexagon `h` and business category `b`, Citylyst computes two distinct numbers:

```text
Expected(h, b)    = number of businesses of type b that areas similar to h normally support
Existing(h, b)    = number of businesses of type b actually inside h's catchment

Feasibility(h, b) = Expected(h, b), scaled 0–100 per city
Gap(h, b)         = Expected(h, b) − Existing(h, b)
```

- **Feasibility (`0–100`):** *Does this area have the demand traits where business `b` normally survives?* (Learned from comparable areas based on target population segments and nearby demand anchors.)
- **Opportunity Gap (`+X.X` / `-X.X`):** *Is local supply still short compared with similar areas?* Only high-feasibility cells (top quartile per city) are ranked by Gap, so empty areas with no buyers are never pitched as opportunities.

### 2. Competition Patterns
- **Dispersed** *(laundry, pharmacy, grocery, bakery, barbershop, print & copy, motorcycle workshop)*: Nearby competitors reduce opportunity; Gap is applied directly.
- **Clustered** *(coffee shop, warung makan / eatery)*: Nearby competitors signal foot traffic; candidates are ranked where an existing cluster is still below expected supply, while zero-competitor cells carry low confidence.

### 3. Three Modes on One Engine

| Mode | User Question | Input | Output |
|---|---|---|---|
| **M1 · Recommend** | *"What should I open?"* | City + budget, optional home pin + max distance, quick profile (skills, time, risk) | Top 5 business × area opportunities, User Fit labels, and a separate **Avoid / Oversaturated** list |
| **M2 · Find Spot** | *"Where should I open X?"* | City + one of 9 business categories | Category-specific H3 gap heatmap and top-ranked cells |
| **M3 · Inspect Point** | *"I have a spot here — what fits?"* | Click any point on the map (`h3-js` lookup) | Ranked business types for that exact hexagon |

---

## Features

Implemented in [`frontend/`](frontend/):

- **Editorial Landing & One-Click Demo (`/`):** Introduces the methodology, Mr. A's fictional scenario (*Rp50M severance in Surabaya*), live 3D H3 gap preview, and one-click jump into `/explore?preset=mr-a`.
- **Interactive 2D/3D WebGL Map (`/explore`):** Built with **MapLibre GL + deck.gl** (`H3HexagonLayer`, `ScatterplotLayer`, `GeoJsonLayer`, `ArcLayer`) over OpenFreeMap's keyless *Positron* basemap. Toggle 2D flat vs. 3D extruded hexagons (height = Feasibility, color = Opportunity Gap), existing competitors, demand anchors, catchment rings, and peer-area comparison arcs.
- **Live Agent Execution Timeline:** Streams tool calls (`get_city_profile`, `score_locations`, `get_similar_areas`, `check_permit`, etc.), synchronizes map camera choreography (`fly_to`, `highlight_cells`, `show_peers`), and lets users inspect the **Raw Tool Output JSON** for every step.
- **Blueprint Recommendation Inspector:**
  - **Dual Score Meters:** Feasibility (with city percentile) and Opportunity Gap shown separately, plus **User Fit** and **Data Confidence** badges.
  - **Comparable Peer Areas Chart:** Compares existing count here against ~12 similar areas, with learned factor weights and a toggle to visualize peer cells on the map.
  - **Reality Check & Risks:** Existing competitors in catchment, seasonal caveats, and herd-effect disclosure.
  - **Permit & Zoning Card (Indonesia OSS-RBA):** KBLI code, risk tier (`NIB` vs. verified certificates), special requirements (e.g., licensed pharmacist for pharmacies), and zoning status with a direct **GISTARU** verification link.
  - **Interactive Reverse Break-Even Calculator:** Computes **required customers/day** (and % of catchment residents) rather than forecasting revenue, with live sliders for rent, ticket size, gross margin, and payback period — every editable input explicitly tagged `ASSUMPTION`.
  - **Data Provenance & Side-by-Side Comparison:** Source/license/vintage tags per card, `CompareModal` (Area A vs. Area B), and `FollowUpBar` for what-if budget/comparison queries.
- **Methodology, Holdout Validation & Responsible AI (`/methodology`):** Exploded scoring diagram, Recall@Top-K% holdout chart (Model vs. Population-only vs. Random), open-data coverage breakdown, full license attributions, and explicit limitations.
- **Accessibility & Polish:** Warm *Urban Blueprint* light theme meeting WCAG AA contrast, `prefers-reduced-motion` support, responsive desktop 3-pane / mobile bottom-sheet workspace, and optional Web Audio micro-sounds (off by default).

### Pilot MSME Categories (Surabaya)

| Category | Pattern | Catchment | Draft KBLI* |
|---|---|---|---|
| Laundry (*kiloan*) | Dispersed | 500 m | `96200` |
| Pharmacy (*apotek*) | Dispersed | 800 m | `47721` |
| Coffee shop | Clustered | 800 m | `56303` |
| *Warung makan* (eatery) | Clustered | 500 m | `56102` |
| Bakery | Dispersed | 800 m | `10710` |
| *Toko kelontong* (grocery) | Dispersed | 500 m | `47112` |
| Barbershop | Dispersed | 500 m | `96111` |
| Print & copy shop | Dispersed | 500 m | `82190` |
| Motorcycle workshop | Dispersed | 800 m | `45407` |

*\*KBLI codes, OSS-RBA risk tiers, capital ranges, ticket sizes, and margins in the dev fixture (`frontend/src/lib/mock/surabayaFixture.ts`) are drafts to be verified against [oss.go.id](https://oss.go.id/informasi/kbli-berbasis-risiko) and field checks before production demo.*

---

## Tech Stack & Architecture

| Layer | Technology | Status |
|---|---|---|
| **Frontend** | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4 | Implemented |
| **Geospatial & 3D Map** | MapLibre GL JS, `react-map-gl`, deck.gl (`@deck.gl/*`), `h3-js`, OpenFreeMap | Implemented |
| **Charts, Motion & State** | Custom SVG blueprint charts, Recharts, `motion`, Zustand, Zod v4, `lucide-react` | Implemented |
| **Backend & Scoring Engine** | FastAPI (Python), deterministic Feasibility & Gap engine, SSE streaming | Planned (contract ready) |
| **Data & ETL** | PostgreSQL + PostGIS + H3, DuckDB (GeoParquet ingestion) | Planned |
| **AI Agent** | Tool-calling LLM (target: Claude Sonnet) with numeric anti-hallucination verification | Planned |
| **Deployment** | Vercel (frontend), Railway (backend & database) | Planned / Frontend linked |

### Repository Structure

```text
Citylyst/
├── assets/
│   └── screenshots/             # Landing page preview screenshots
├── frontend/                    # Next.js 15 spatial workspace application
│   ├── src/
│   │   ├── app/                 # Routes: /, /explore, /methodology, /playground
│   │   ├── components/          # agent/, blueprint/, charts/, landing/, layout/, map/, methodology/, playground/, results/, workspace/
│   │   ├── lib/
│   │   │   ├── api/             # Mock/live API client (SSE) & Zod schemas
│   │   │   ├── mock/            # Seeded Surabaya fixture & deterministic scoring engine
│   │   │   └── sound/           # Opt-in Web Audio API micro-sounds
│   │   ├── stores/              # Zustand workspace state
│   │   └── types/               # Shared frontend ↔ backend TypeScript contract
│   └── .env.example
├── LICENSE                      # MIT License
└── README.md
```

---

## Getting Started

### Prerequisites
- **Node.js 20+** and **npm**
- Internet connection (for OpenFreeMap map tiles and Google Fonts; **no API keys required** in mock mode)

### Run Locally

```bash
git clone https://github.com/bagusardin25/Citylyst.git
cd Citylyst/frontend
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Routes

| Route | Description |
|---|---|
| `/` | Editorial landing page, Mr. A's story, live 3D gap preview |
| `/explore` | Main spatial agent workspace (M1 Recommend, M2 Find Spot, M3 Inspect Point) |
| `/explore?preset=mr-a` | Launches the workspace with Mr. A's Rp50M Surabaya scenario pre-run |
| `/methodology` | Scoring formulas, holdout validation chart, open-data coverage & Responsible AI |
| `/playground` | Internal design-system primitive showcase |

### Environment Configuration

Copy `frontend/.env.example` to `frontend/.env.local` to switch data modes or customize the basemap:

```env
# mock (default) -> seeded Surabaya fixture in src/lib/mock (displays DEV FIXTURE badge)
# live           -> FastAPI backend at NEXT_PUBLIC_API_BASE_URL (Zod-validated)
NEXT_PUBLIC_DATA_MODE=mock

# Required only when NEXT_PUBLIC_DATA_MODE=live (no trailing slash)
NEXT_PUBLIC_API_BASE_URL=

# Optional custom MapLibre style JSON URL (defaults to OpenFreeMap Positron)
NEXT_PUBLIC_MAP_STYLE_URL=
```

### Scripts (`frontend/`)

```bash
npm run dev         # Start dev server with Turbopack
npm run build       # Production build with Turbopack
npm run start       # Run production build
npm run lint        # Run ESLint
npx tsc --noEmit    # TypeScript type check
```

---

## Backend API Contract

All frontend data access flows through [`frontend/src/lib/api/client.ts`](frontend/src/lib/api/client.ts), validated at runtime by [`frontend/src/lib/api/schemas.ts`](frontend/src/lib/api/schemas.ts) against [`frontend/src/types/citylyst.ts`](frontend/src/types/citylyst.ts):

| Endpoint | Purpose |
|---|---|
| `GET /cities/surabaya` | City profile, H3 cell count, population, data layers, district centroids |
| `GET /business-types` | Configured MSME categories, capital ranges, catchment radii, KBLI codes |
| `GET /cities/surabaya/anchors` | Demand anchors (campuses, transit hubs, hospitals, markets, malls, offices) |
| `GET /cities/surabaya/cells?business={id}` | H3 res-9 Feasibility & Gap layer for a given category |
| `GET /cities/surabaya/competitors?business={id}` | Existing businesses for map overlay |
| `POST /cities/surabaya/dossier` | Full recommendation dossier for any `(h3_index, business_id, budget, profile)` |
| `GET /cities/surabaya/methodology` | Holdout validation curve, per-source POI coverage, and license metadata |
| `POST /agent/run` *(SSE)* | Streams `event: step \| result \| error` payloads with optional `map_action` choreography |

**Planned Agent Tools:** `get_city_profile`, `get_demand`, `get_competitors`, `get_anchors`, `score_locations`, `get_similar_areas`, `get_saturated`, `check_permit`, `required_customers`, `compare`.

---

## Open Data Sources & Licenses

Citylyst uses **openly licensed data only** with full attribution on the map and every recommendation card. **Google Places is intentionally not used**, as its terms restrict data caching/storage and mixing with non-Google maps.

| Source | Provides | License |
|---|---|---|
| [Overture Maps Places](https://overturemaps.org) | Existing businesses & POIs | CDLA Permissive 2.0 |
| [Foursquare OS Places](https://opensource.foursquare.com/os-places/) | Existing businesses & POIs | Apache 2.0 |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) | Businesses, demand anchors, basemap tiles (via OpenFreeMap) | ODbL 1.0 |
| [WorldPop](https://www.worldpop.org) | Gridded population estimates by age group | CC BY 4.0 |
| [BPS Kota Surabaya](https://surabayakota.bps.go.id) | Official city/district population calibration totals | Public statistics |
| [OSS-RBA / KBLI 2020](https://oss.go.id/informasi/kbli-berbasis-risiko) | Business classification codes, licensing risk tiers, special permits | Public regulation |
| [GISTARU (ATR/BPN)](https://gistaru.atrbpn.go.id/rdtrinteraktif/) | Interactive RDTR spatial zoning verification link | Public portal |

---

## Responsible AI & Known Limitations

### Commitments
- **Zero invented numbers:** Recommendation cards, scores, and charts render from structured tool outputs, never parsed from free-form LLM prose.
- **Full provenance:** Every metric carries its source and vintage, or an explicit `ASSUMPTION` tag where user-editable.
- **Honest validation boundary:** Only **Feasibility** is validated via 20% holdout recall (hiding real businesses and checking recovery in top-K% cells). **Opportunity Gap** is presented as transparent arithmetic (`Expected − Existing`) without overclaiming proof.
- **Aggregate, privacy-safe inputs:** No personal user tracking or private data. External POI/place text is treated strictly as untrusted data to defend against prompt injection.

### Known Limitations
- **Dev fixture in `mock` mode:** Counts, scores, coverage tables, and holdout curves in `mock` mode are synthetically generated for UI development and clearly marked `DEV FIXTURE`. Live production demos must run against the real pipeline (`NEXT_PUBLIC_DATA_MODE=live`).
- **Under-mapped informal MSMEs:** Open POI datasets miss home-based and informal shops; an apparent gap may reflect incomplete mapping, so low-coverage cells are flagged with lower confidence.
- **Patchy RDTR zoning:** Detailed zoning maps are unavailable in many Indonesian districts; Citylyst reports *"Not Available"* and links to GISTARU instead of guessing.
- **Modeled population & city-wide blind spots:** Gridded population is estimated, and because *"Expected"* is learned within the same city, city-wide shortages cannot be detected.
- **Herd effect & disclaimer:** If many users act on the same recommendation, the gap closes and nearby incumbents are impacted. Citylyst is a research aid — **not financial, investment, or legal advice**, and it does not forecast revenue.

---

## License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.

Copyright © 2026 **Bagus Ardin Prayoga**.
