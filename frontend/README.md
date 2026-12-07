# Citylyst — frontend

Next.js 15 (App Router) + TypeScript + Tailwind CSS v4, with MapLibre GL and deck.gl for the H3 map.
Built from [`docs/frontend-plan.md`](../docs/frontend-plan.md); product context is in [`docs/PRD.md`](../docs/PRD.md).

## Run it

```bash
cd frontend
npm install
npm run dev        # http://localhost:3000
```

Other scripts: `npm run build`, `npm run start`, `npm run lint`, `npx tsc --noEmit`.

No API keys are needed. The basemap is OpenFreeMap (open, keyless) and needs network access for tiles and fonts.

## Routes

| Route | What it is |
|---|---|
| `/` | Editorial entry: live 3D gap preview, Mr. A's story, one-click scenario |
| `/explore` | Spatial agent workspace — modes M1 Recommend, M3 Inspect point, M2 Find spot |
| `/methodology` | Scores, holdout validation, data coverage and licences, Responsible AI |
| `/playground` | Internal page showing every design-system primitive (not indexed) |

`/explore?preset=mr-a` opens the workspace with Mr. A's scenario already running.

## Data mode — read this before a demo

Copy `.env.example` to `.env.local` to change it.

| `NEXT_PUBLIC_DATA_MODE` | Source |
|---|---|
| `mock` (default) | Seeded fixture in `src/lib/mock`. A **`DEV FIXTURE`** badge is shown on the map, the dossier, the landing preview and the methodology charts. |
| `live` | FastAPI. Every response is Zod-validated in `src/lib/api/schemas.ts`. |

In `live` mode the page's own URL picks the backend (`src/lib/api/base.ts`):

| Page served from | Backend |
|---|---|
| `localhost`, `127.0.0.1`, `[::1]`, `*.localhost` | Local: `NEXT_PUBLIC_LOCAL_API_BASE_URL`, else `NEXT_PUBLIC_API_BASE_URL` if that is itself local, else `http://localhost:8000` |
| Anywhere else (Vercel production and previews) | Hosted: `NEXT_PUBLIC_API_BASE_URL` |

So `npm run dev` always talks to a backend on your machine, even with the hosted URL in `.env.local`. Vercel
needs `NEXT_PUBLIC_DATA_MODE=live` and `NEXT_PUBLIC_API_BASE_URL=<hosted API>` for Production and Preview; both
are inlined at build time, so a change takes effect on the next deploy.

**The fixture is synthetic.** The H3 grid, district names and anchor locations are real (approximate); every
count, score, coverage figure and holdout number is generated. Do not record or submit a demo in `mock` mode as
if it were measured data. Also still to verify against real sources before launch (all flagged in
`src/lib/mock/surabayaFixture.ts`): KBLI codes, OSS-RBA risk tiers, capital ranges, ticket sizes, margins, and
the indicative USD rate in `src/lib/format.ts`.

## Backend contract

The UI talks to the backend only through `src/lib/api/client.ts`. Types live in `src/types/citylyst.ts`.

| Call | Live endpoint |
|---|---|
| City profile | `GET /cities/surabaya` |
| Business types | `GET /business-types` |
| Anchors | `GET /cities/surabaya/anchors` |
| Gap layer (one business) | `GET /cities/surabaya/cells?business={id}` |
| Existing businesses | `GET /cities/surabaya/competitors?business={id}` |
| Dossier for any hexagon | `POST /cities/surabaya/dossier` |
| Methodology report | `GET /cities/surabaya/methodology` |
| Agent run | `POST /agent/run` → Server-Sent Events |

The agent stream sends `event: step | result | error` with a JSON `data:` line each, matching
`AgentStreamEvent`. A step's optional `map_action` drives the camera and layer choreography.
These paths are the frontend's proposal — adjust them in `client.ts` once the FastAPI routes are final.

## Where things are

```
src/
├── app/                    routes, fonts, design tokens (globals.css)
├── components/
│   ├── blueprint/          primitives: BlueprintFrame, MonoLabel, badges, SourceTag, Button, Chip
│   ├── layout/             TopNav, ModeSwitcher, SFX and 2D/3D toggles, AttributionBar
│   ├── map/                BlueprintMap, CityMapCanvas, deck.gl layers, HUD, legend, HexCallout
│   ├── agent/              QueryComposer, ProfileIntake, AgentTimeline, FollowUpBar
│   ├── results/            RecommendationList, InspectorDrawer, PermitCard, BreakEvenCalc, CompareModal
│   ├── charts/             DualScoreMeters, PeerComparisonChart, HoldoutLiftChart
│   ├── landing/ methodology/ workspace/ playground/
├── stores/useWorkspaceStore.ts   mode, map, selection, agent run, SFX
├── lib/
│   ├── api/                client (mock/live + SSE) and Zod schemas
│   ├── mock/               Surabaya fixture and the seeded scoring engine
│   ├── sound/sfx.ts        opt-in Web Audio micro-sounds (off by default)
│   └── format.ts, query.ts, breakEven.ts, hooks.ts
└── types/citylyst.ts       frontend ↔ backend contract
```

## Design notes

- Tokens follow plan §2 with three deliberate changes for WCAG AA: muted ink is `#6B655C` (the plan's `#8A847A`
  was 3.4:1), orange text uses `#B8370E`, and the primary button is ink-on-orange (white-on-orange was 3.5:1).
- Every number in a recommendation is rendered from structured JSON, never parsed from model prose.
- `prefers-reduced-motion` disables camera flights, the hero orbit and UI transitions.
