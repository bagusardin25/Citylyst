"""Agent run stream (Phase 1: deterministic tools + template narration).

Emits the same `AgentStreamEvent` sequence as the frontend mock (frontend/src/lib/mock/engine.ts,
`mockAgentStream`). Phase 2 swaps the template synthesis for an LLM that plans the tool calls and writes
the narrative, with every number checked against tool output.
"""

from __future__ import annotations

import asyncio
import hashlib
import time
from collections.abc import AsyncIterator

import h3

from app import engine
from app.engine import FIT_ORDER, fmt_idr, fmt_signed, required_customers_per_day
from app.schemas import AgentRunRequest
from app.store import RegionData

STEP_PACING_S = 0.35  # minimum visible duration of a step, so the timeline and map choreography can play


def _short(cell: str) -> str:
    return f"{cell[:5]}…{cell[-5:]}"


def _template(parts: list[tuple[str, dict | None]]) -> dict:
    citations = []
    for _, step in parts:
        if step and not any(c["step_id"] == step["step_id"] for c in citations):
            citations.append({"step_id": step["step_id"], "label": step["tool"]})
    return {"text": " ".join(t for t, _ in parts), "citations": citations, "flagged_numbers": [], "origin": "template"}


def _limited_sentence(region: RegionData) -> str:
    return (
        f"Data for {region.city['name']} is still limited, so read what follows as leads to check on the ground, "
        "not recommendations."
    )


class _Run:
    def __init__(self, region: RegionData, req: AgentRunRequest):
        self.region = region
        self.req = req
        digest = hashlib.sha1(f"{req.model_dump_json()}{time.time()}".encode()).hexdigest()[:10]
        self.run_id = f"run-{digest}"
        self.index = 0

    async def step(self, tool: str, label: str, compute) -> AsyncIterator[dict]:
        self.index += 1
        base = {"step_id": f"{self.run_id}-s{self.index}", "index": self.index, "tool": tool, "label": label}
        yield {"type": "step", "data": {**base, "status": "running"}}
        started = time.perf_counter()
        output = compute()
        elapsed = time.perf_counter() - started
        if elapsed < STEP_PACING_S:
            await asyncio.sleep(STEP_PACING_S - elapsed)
        done = {
            **base,
            "status": "done",
            "summary": output["summary"],
            "duration_ms": round((time.perf_counter() - started) * 1000),
            "raw_output": output["raw_output"],
        }
        if output.get("map_action"):
            done["map_action"] = output["map_action"]
        self.last = done
        yield {"type": "step", "data": done}


def _base(run: _Run) -> dict:
    # Optional request fields are omitted, not null (the frontend marks them `.optional()`), while the
    # profile keeps its explicit nulls (`time` and `risk` are `.nullable()` there).
    request = {k: v for k, v in run.req.model_dump().items() if v is not None}
    return {"run_id": run.run_id, "mode": run.req.mode, "city": run.region.id, "request": request}


async def stream(region: RegionData, req: AgentRunRequest) -> AsyncIterator[dict]:
    run = _Run(region, req)
    city = region.city
    types = region.business_types

    def city_step():
        return run.step(
            "get_city_profile",
            f"get_city_profile({city['name']})",
            lambda: {
                "summary": f"{city['cell_count']:,} H3 cells · {len(city['data_layers'])} open data layers"
                + ("" if region.is_ready else " · limited data"),
                "raw_output": {
                    "city": city["id"],
                    "h3_resolution": city["h3_resolution"],
                    "cells": city["cell_count"],
                    "population": city["population"],
                    "data_layers": city["data_layers"],
                    "readiness": region.readiness,
                    "data_limitations": city.get("data_limitations", []),
                },
                "map_action": {"type": "fly_to", "target": city["center"], "zoom": city["zoom"]},
            },
        )

    def permit_step(item):
        return run.step(
            "check_permit",
            f"check_permit(KBLI {item['permit']['kbli_code']})",
            lambda: {
                "summary": f"{item['permit']['license_summary'].split(' — ')[0]} · RDTR zoning not available",
                "raw_output": dict(item["permit"]),
            },
        )

    def similar_step(item):
        ca = item["comparable_areas"]
        return run.step(
            "get_similar_areas",
            f"get_similar_areas(cell={_short(item['h3_index'])}, {item['business_id']})",
            lambda: {
                "summary": f"{ca['peer_count']} peer areas avg {ca['peer_avg_existing']:.1f} vs "
                f"{item['scores']['existing_count']} actual",
                "raw_output": {
                    "h3_index": item["h3_index"],
                    "business_id": item["business_id"],
                    "expected_count": item["scores"]["expected_count"],
                    "existing_count": item["scores"]["existing_count"],
                    "gap": item["scores"]["gap"],
                    "peers": [
                        {"h3_index": p["h3_index"], "area_name": p["area_name"], "existing_count": p["existing"]}
                        for p in ca["peer_cells"]
                    ],
                    "factors": ca["top_factors"],
                },
                "map_action": {
                    "type": "show_peers",
                    "target": item["centroid"],
                    "h3_cells": [p["h3_index"] for p in ca["peer_cells"]],
                },
            },
        )

    def break_even_step(item):
        d = item["break_even_defaults"]
        per_day = required_customers_per_day(d)
        residents = d["catchment_population"]
        # No residents mapped (industrial estate, port): a share of residents is meaningless, so report none.
        share = per_day / residents * 100 if residents > 0 else None
        reach = (
            f"{share:.2f}% of {residents:,} residents"
            if share is not None
            else f"no residents mapped within {item['catchment_radius_m']} m (workers or passing trade only)"
        )
        return run.step(
            "required_customers",
            f"required_customers({item['business_id']}, {_short(item['h3_index'])}, "
            f"{fmt_idr(d['initial_capital_idr']).replace('IDR ', '')})",
            lambda: {
                "summary": f"{int(-(-per_day // 1))} customers/day · {reach}",
                "raw_output": {
                    "required_customers_per_day": round(per_day, 1),
                    "share_of_catchment_pct": round(share, 2) if share is not None else None,
                    "inputs": d,
                },
            },
        )

    # ------------------------------------------------------------------ M3: inspect a point
    if req.mode == "inspect_point":
        point = req.point or tuple(city["center"])
        cell = h3.latlng_to_cell(point[1], point[0], city["h3_resolution"])
        any_frame = next(iter(region.scores.values()))
        if cell not in any_frame.index:
            yield {
                "type": "result",
                "data": {
                    **_base(run),
                    "heatmap_business_id": None,
                    "recommendations": [],
                    "avoid": [],
                    "synthesis": None,
                    "inspected_point": {
                        "h3_index": cell,
                        "centroid": point,
                        "area_name": "Outside pilot area",
                        "in_coverage": False,
                    },
                    "empty": {
                        "reason": f"That point is outside the {city['name']} pilot grid (or has no buildings), so "
                        "there is no data to score it.",
                        "suggestions": [
                            "Click a point inside the city boundary.",
                            "Use “Jump to area” to start from a district.",
                        ],
                    },
                },
            }
            return
        row = any_frame.loc[cell]
        centroid = (round(row["lon"], 6), round(row["lat"], 6))
        area = row["area_name"]
        demand = engine.demand_context(region, cell)
        people = demand["people"]
        youth = people["youth_15_24_share_pct"]

        async for ev in run.step(
            "get_demand",
            f"get_demand(cell={_short(cell)})",
            lambda: {
                "summary": f"{people['residents_500m']:,} residents within 500 m"
                + (f" · {youth:.0f}% aged 15–24" if youth is not None else " · non-residential area"),
                "raw_output": {"h3_index": cell, "area_name": area, **demand},
                "map_action": {"type": "fly_to", "target": centroid, "zoom": 14.2},
            },
        ):
            yield ev

        near = engine.anchors_near(region, cell)
        async for ev in run.step(
            "get_anchors",
            f"get_anchors(cell={_short(cell)}, radius=1km)",
            lambda: {
                "summary": engine.anchor_summary(near),
                "raw_output": {
                    "h3_index": cell,
                    "radius_m": 1000,
                    "h3_ring": engine.ANCHOR_RING,
                    "counts": engine.anchor_counts(near),
                    "largest": {t: names[:5] for t, names in near.items() if names},
                },
            },
        ):
            yield ev

        counts = {bid: int(round(f.loc[cell, "existing_count"])) for bid, f in region.scores.items()}
        async for ev in run.step(
            "get_competitors",
            f"get_competitors(all, cell={_short(cell)})",
            lambda: {
                "summary": f"{sum(counts.values())} existing businesses across {len(counts)} categories in catchment",
                "raw_output": {"h3_index": cell, "existing_by_business": counts},
            },
        ):
            yield ev

        ranked = [engine.build_item(region, bid, cell, req.budget_idr, req.profile) for bid in types]
        ranked = sorted(
            [r for r in ranked if r], key=lambda r: (FIT_ORDER[r["user_fit"]["level"]], -engine.relative_gap(r))
        )
        positive = [dict(r, rank=i + 1) for i, r in enumerate([r for r in ranked if r["scores"]["gap"] > 0.25][:5])]
        avoid = [
            {
                "id": f"avoid:{r['id']}",
                "business_id": r["business_id"],
                "business_name": r["business_name"],
                "area_name": r["area_name"],
                "h3_index": r["h3_index"],
                "centroid": r["centroid"],
                "expected_count": r["scores"]["expected_count"],
                "existing_count": r["scores"]["existing_count"],
                "gap": r["scores"]["gap"],
                "note": f"{r['scores']['existing_count']} already operate where similar areas support about "
                f"{r['scores']['expected_count']:.1f}.",
            }
            for r in sorted([r for r in ranked if r["scores"]["gap"] < -0.75], key=engine.relative_gap)[:3]
        ]

        async for ev in run.step(
            "score_locations",
            f"score_locations(point={_short(cell)}, all business types)",
            lambda: {
                "summary": (
                    f"{len(types)} business types ranked · top gap {fmt_signed(positive[0]['scores']['gap'])}"
                    if positive
                    else f"{len(types)} business types ranked · no open gap at this point"
                ),
                "raw_output": {
                    "h3_index": cell,
                    "ranking": [
                        {
                            "business_id": r["business_id"],
                            "feasibility": r["scores"]["feasibility"],
                            "expected_count": r["scores"]["expected_count"],
                            "existing_count": r["scores"]["existing_count"],
                            "gap": r["scores"]["gap"],
                            "user_fit": r["user_fit"]["level"],
                        }
                        for r in ranked
                    ],
                },
                "map_action": (
                    {"type": "highlight_cells", "h3_cells": [cell], "business_id": positive[0]["business_id"]}
                    if positive
                    else None
                ),
            },
        ):
            yield ev
        score_step = run.last

        inspected = {"h3_index": cell, "centroid": centroid, "area_name": area, "in_coverage": True}
        if not positive:
            yield {
                "type": "result",
                "data": {
                    **_base(run),
                    "heatmap_business_id": ranked[0]["business_id"] if ranked else None,
                    "recommendations": [],
                    "avoid": avoid,
                    "synthesis": None,
                    "inspected_point": inspected,
                    "empty": {
                        "reason": f"Every business type we track is already at or above what similar areas support "
                        f"around {area}.",
                        "suggestions": [
                            "Try a point a few blocks away — gaps change quickly between hexagons.",
                            "Switch to Recommend mode to find the nearest open gap.",
                        ],
                    },
                },
            }
            return

        top = positive[0]
        async for ev in permit_step(top):
            yield ev
        permit = run.last
        parts_text = [
            (
                f"At this point in {area}, {top['business_name'].lower()} has the largest share of its expected supply "
                f"still missing: similar areas support about {top['scores']['expected_count']:.1f}, and "
                f"{top['scores']['existing_count']} operate here (gap {fmt_signed(top['scores']['gap'])}).",
                score_step,
            ),
            (
                f"Licensing for it is {top['permit']['license_summary'].split(' — ')[0].lower()}; zoning could not be "
                "checked because RDTR data is not available.",
                permit,
            ),
        ]
        if avoid:
            parts_text.append(
                (
                    f"{avoid[0]['business_name']} is the most crowded option here (gap {fmt_signed(avoid[0]['gap'])}).",
                    score_step,
                )
            )
        if not region.is_ready:
            parts_text.insert(0, (_limited_sentence(region), score_step))
        yield {
            "type": "result",
            "data": {
                **_base(run),
                "heatmap_business_id": top["business_id"],
                "recommendations": positive,
                "avoid": avoid,
                "inspected_point": inspected,
                "synthesis": _template(parts_text),
            },
        }
        return

    # ------------------------------------------------------------------ M1 / M2: city-wide
    async for ev in city_step():
        yield ev
    city_profile = run.last

    home = req.home
    max_km = req.max_distance_km or 3
    within = (lambda lat, lng: engine.haversine_km(lat, lng, home[1], home[0]) <= max_km) if home else None
    is_find = req.mode == "find_location"
    if is_find:
        scoped = [bid for bid in types if bid == req.business_id]
    else:
        scoped = [bid for bid, bt in types.items() if bt["capital_idr"]["min"] <= req.budget_idr]

    pool = []
    for bid in scoped:
        for cell in engine.top_cells(
            region, bid, limit=5 if is_find else 2, min_sep_km=1.5 if is_find else 1.2, within=within
        ):
            item = engine.build_item(region, bid, cell, req.budget_idr, req.profile)
            if item:
                pool.append(item)
    if is_find:
        pool.sort(key=lambda r: -r["scores"]["gap"])
    else:
        pool.sort(key=lambda r: (FIT_ORDER[r["user_fit"]["level"]], -engine.relative_gap(r)))
    recommendations = [dict(r, rank=i + 1) for i, r in enumerate(pool[:5])]
    avoid = [] if is_find else engine.saturated(region, within)
    n_cells = len(next(iter(region.scores.values())))
    evaluated = n_cells * len(scoped)

    filters = {
        "mode": req.mode,
        "budget_idr": req.budget_idr,
        "business_id": req.business_id if is_find else "all within budget",
        "home": home,
        "max_distance_km": max_km if home else None,
        "feasibility_threshold": f"top {100 - engine.FEASIBILITY_THRESHOLD_PCT}% of city",
        "cross_type_ranking": None if is_find else "share of expected supply that is missing",
    }
    label = (
        f"score_locations(business={req.business_id})"
        if is_find
        else f"score_locations(budget={fmt_idr(req.budget_idr).replace('IDR ', '')}"
        f"{f', radius={max_km}km' if home else ''})"
    )
    async for ev in run.step(
        "score_locations",
        label,
        lambda: {
            "summary": (
                f"{evaluated:,} cell × business pairs scored · top gap "
                f"{fmt_signed(recommendations[0]['scores']['gap'])}"
                if recommendations
                else f"{evaluated:,} cell × business pairs scored · nothing passed the filters"
            ),
            "raw_output": {
                "filters": filters,
                "business_types_in_budget": scoped,
                "evaluated_pairs": evaluated,
                "top": [
                    {
                        "rank": r["rank"],
                        "business_id": r["business_id"],
                        "area_name": r["area_name"],
                        "h3_index": r["h3_index"],
                        "feasibility": r["scores"]["feasibility"],
                        "expected_count": r["scores"]["expected_count"],
                        "existing_count": r["scores"]["existing_count"],
                        "gap": r["scores"]["gap"],
                        "user_fit": r["user_fit"]["level"],
                    }
                    for r in recommendations
                ],
            },
            "map_action": (
                {
                    "type": "highlight_cells",
                    "h3_cells": [r["h3_index"] for r in recommendations],
                    "business_id": recommendations[0]["business_id"],
                }
                if recommendations
                else None
            ),
        },
    ):
        yield ev
    score_step = run.last

    if not recommendations:
        cheapest = min(types.values(), key=lambda b: b["capital_idr"]["min"])
        suggestions = []
        if not is_find and not scoped:
            suggestions.append(
                f"Raise the budget to at least {fmt_idr(cheapest['capital_idr']['min'])} — the lowest "
                f"entry point ({cheapest['short_name']})."
            )
        if home:
            suggestions.append(f"Widen the distance from home beyond {max_km} km, or remove the home pin.")
        if is_find:
            suggestions.append("Try another business type — this one has no open gap in a high-feasibility area.")
        if not suggestions:
            suggestions.append("Loosen a filter and run again.")
        yield {
            "type": "result",
            "data": {
                **_base(run),
                "heatmap_business_id": req.business_id if is_find else None,
                "recommendations": [],
                "avoid": avoid,
                "synthesis": None,
                "empty": {
                    "reason": (
                        f"No tracked business type starts at {fmt_idr(req.budget_idr)} or less."
                        if not is_find and not scoped
                        else "No area passed the feasibility, gap and distance filters."
                    ),
                    "suggestions": suggestions,
                },
            },
        }
        return

    top = recommendations[0]
    async for ev in similar_step(top):
        yield ev
    similar = run.last

    nearest = engine.nearest_competitors(region, top["business_id"], top["h3_index"], top["catchment_radius_m"])
    async for ev in run.step(
        "get_competitors",
        f"get_competitors({top['business_id']}, cell={_short(top['h3_index'])})",
        lambda: {
            "summary": (
                f"{top['scores']['existing_count']} within {top['catchment_radius_m']} m · nearest "
                f"{nearest[0]['name']} at {nearest[0]['distance_m']} m"
                if nearest
                else f"None mapped within {top['catchment_radius_m']} m"
            ),
            "raw_output": {
                "h3_index": top["h3_index"],
                "business_id": top["business_id"],
                "radius_m": top["catchment_radius_m"],
                "existing_count": top["scores"]["existing_count"],
                "nearest": nearest,
            },
        },
    ):
        yield ev
    competitors = run.last

    saturated_step = None
    if not is_find:
        async for ev in run.step(
            "get_saturated",
            f"get_saturated({city['name']}{f', within {max_km}km' if home else ''})",
            lambda: {
                "summary": (
                    f"Most saturated: {avoid[0]['business_name']} · {avoid[0]['area_name']} "
                    f"({fmt_signed(avoid[0]['gap'])})"
                    if avoid
                    else "No strongly saturated business type in this area"
                ),
                "raw_output": {
                    "saturated": [
                        {
                            "business_id": a["business_id"],
                            "area_name": a["area_name"],
                            "expected_count": a["expected_count"],
                            "existing_count": a["existing_count"],
                            "gap": a["gap"],
                        }
                        for a in avoid
                    ]
                },
            },
        ):
            yield ev
        saturated_step = run.last

    async for ev in permit_step(top):
        yield ev
    permit = run.last
    async for ev in break_even_step(top):
        yield ev
    break_even = run.last
    per_day = required_customers_per_day(top["break_even_defaults"])
    ca = top["comparable_areas"]
    parts_text = [
        (
            f"The strongest lead is {top['business_name'].lower()} in {top['area_name']}: "
            f"{ca['peer_count']} similar areas average {ca['peer_avg_existing']:.1f} of them, and "
            f"{top['scores']['existing_count']} operate here "
            f"(gap {fmt_signed(top['scores']['gap'])}).",
            similar,
        ),
        (
            f"It ranks in the top {max(1, 100 - top['scores']['feasibility_percentile'])}% of the city for feasibility "
            f"({top['scores']['feasibility']}/100).",
            score_step,
        ),
        (
            f"To pay back {fmt_idr(top['break_even_defaults']['initial_capital_idr'])} in "
            f"{top['break_even_defaults']['payback_months']} months it needs about {int(-(-per_day // 1))} "
            "customers a day under the default assumptions"
            + (
                "."
                if top["break_even_defaults"]["catchment_population"] > 0
                else ", and no residents are mapped nearby, so they would have to be workers or passing trade."
            ),
            break_even,
        ),
        (
            f"Licensing is {top['permit']['license_summary'].split(' — ')[0].lower()}; zoning is unverified "
            "because RDTR data is not available.",
            permit,
        ),
    ]
    if nearest:
        parts_text.insert(
            1,
            (
                f"The closest existing one is {nearest[0]['name']}, about {nearest[0]['distance_m']} m from the "
                "cell centre.",
                competitors,
            ),
        )
    if not region.is_ready:
        parts_text.insert(0, (_limited_sentence(region), city_profile))
    if saturated_step and avoid:
        parts_text.append(
            (
                f"Avoid {avoid[0]['business_name'].lower()} around {avoid[0]['area_name']} "
                f"(gap {fmt_signed(avoid[0]['gap'])}).",
                saturated_step,
            )
        )
    yield {
        "type": "result",
        "data": {
            **_base(run),
            "heatmap_business_id": top["business_id"],
            "recommendations": recommendations,
            "avoid": avoid,
            "synthesis": _template(parts_text),
        },
    }
