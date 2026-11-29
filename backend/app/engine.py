"""Request-time scoring: user fit, dossiers, ranking, saturation and break-even. Ported from the frontend
mock engine (frontend/src/lib/mock/engine.ts) so live and mock modes behave the same way."""

from __future__ import annotations

import json
import math
from collections.abc import Callable

import h3

from app.schemas import UserProfile
from app.store import RegionData
from pipeline.spatial import ring_for_radius
from pipeline.steps.features import ANCHOR_RING

FEASIBILITY_THRESHOLD_PCT = 75
PEER_COUNT = 12
GISTARU_URL = "https://gistaru.atrbpn.go.id/rdtrinteraktif/"
PAYBACK_MONTHS = 18
OPEN_DAYS = 30
MIN_GAP = 0.25
FIT_ORDER = {"good_fit": 0, "conditional_fit": 0, "low_fit": 1}
LICENSE_SUMMARY = {
    "low": "Low risk — a Business ID (NIB) from OSS is enough to operate.",
    "medium_low": "Medium-low risk — NIB plus a self-declared Standard Certificate.",
    "medium_high": "Medium-high risk — NIB plus a verified Standard Certificate before opening.",
    "high": "High risk — NIB plus a business licence approved before operating.",
}
SUBSTITUTE_LABELS = {
    "minimarket_chain": (
        "minimarket chain",
        "minimarket chains (Indomaret, Alfamart …)",
        "compete on price and opening hours",
    ),
    "fastfood_chain": ("fast-food chain", "fast-food chains", "pull the same lunch crowd"),
    "drugstore": ("drugstore", "drugstores (toko obat)", "sell over-the-counter medicine more cheaply"),
}
STUDENT_DRIVEN = {"laundry", "coffee_shop", "print_copy", "barbershop", "eatery"}
# Same anchor types and ring as the features, so tool counts match the "within 1 km" numbers in `top_factors`.
ANCHOR_TYPES = (
    "campus",
    "school",
    "hospital",
    "clinic",
    "puskesmas",
    "market",
    "mall",
    "office",
    "station",
    "hotel",
    "attraction",
)


def fmt_idr(value: float) -> str:
    if abs(value) >= 1e9:
        return f"IDR {value / 1e9:.2f}".rstrip("0").rstrip(".") + "B"
    if abs(value) >= 1e6:
        return f"IDR {value / 1e6:.1f}".rstrip("0").rstrip(".") + "M"
    return f"IDR {round(value):,}"


def fmt_signed(value: float, digits: int = 1) -> str:
    rounded = round(value, digits)
    if rounded == 0:
        return f"{0:.{digits}f}"
    return f"{'+' if rounded > 0 else '−'}{abs(rounded):.{digits}f}"


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lng2 - lng1) / 2) ** 2
    return 12742 * math.asin(math.sqrt(a))


def required_customers_per_day(d: dict) -> float:
    monthly_target = (
        d["initial_capital_idr"] / d["payback_months"] + d["monthly_rent_idr"] + d["other_monthly_costs_idr"]
    )
    profit_per_customer = d["avg_ticket_idr"] * (d["gross_margin_pct"] / 100)
    return monthly_target / (profit_per_customer * d["open_days_per_month"])


def business_type_out(bt: dict) -> dict:
    return {
        "id": bt["id"],
        "name": bt["name"],
        "short_name": bt["short_name"],
        "kbli_code": bt["kbli"]["code"],
        "competition_pattern": bt["pattern"]["initial"],
        "catchment_radius_m": bt["catchment_m"]["initial"],
        "capital_min_idr": bt["capital_idr"]["min"],
        "capital_max_idr": bt["capital_idr"]["max"],
        "segment_label": bt["segment_label"],
    }


def user_fit(bt: dict, profile: UserProfile, budget_idr: float) -> dict:
    reasons: list[str] = []
    tier = 0
    cap_min = bt["capital_idr"]["min"]
    if budget_idr > 0:
        if cap_min > budget_idr:
            tier = 2
            reasons.append(f"Typical start-up capital starts at {fmt_idr(cap_min)} — above your budget.")
        elif cap_min > budget_idr * 0.8:
            reasons.append("Fits your budget, but uses most of it — little buffer left.")
        else:
            reasons.append("Start-up capital fits your budget.")

    skill = bt.get("skill")
    has_skill = bool(skill) and skill["id"] in profile.skills
    if bt["id"] == "pharmacy":
        tier = max(tier, 1)
        reasons.append(
            "Requires a licensed pharmacist in charge — your health background helps, the licence is still mandatory."
            if has_skill
            else "Requires a licensed pharmacist in charge — you would need to hire one."
        )
    elif skill:
        if has_skill:
            reasons.append(f"Matches your {skill['label']} background.")
        elif profile.skills:
            tier = max(tier, 1)
            reasons.append(f"Needs {skill['label']} skills — plan for training or a skilled hire.")

    need = bt.get("time_need")
    if profile.time and need:
        if profile.time == "passive" and need == "full_time":
            tier = 2
            reasons.append("Needs hands-on, full-time running — not suited to a passive owner.")
        elif profile.time == "passive" and need == "part_time":
            tier = max(tier, 1)
            reasons.append("Needs a few hours a day — passive only with a trusted operator.")
        elif profile.time == "part_time" and need == "full_time":
            tier = max(tier, 1)
            reasons.append("Runs full-time — workable part-time only with staff.")
        else:
            reasons.append(f"Works with a {profile.time.replace('_', '-')} schedule.")

    order = {"low": 0, "medium": 1, "high": 2}
    if profile.risk and bt.get("risk_class"):
        diff = order[bt["risk_class"]] - order[profile.risk]
        if diff >= 2:
            tier = max(tier, 1)
            reasons.append("Earnings swing more than a low-risk profile usually accepts.")
        elif diff > 0:
            reasons.append("Slightly riskier than your stated tolerance.")

    if not profile.time and not profile.risk and not profile.skills:
        reasons.append("Add your profile for a personal fit check.")
    return {"level": ("good_fit", "conditional_fit", "low_fit")[tier], "reasons": reasons}


def count_in_catchment(region: RegionData, cls: str, cell: str, k: int) -> int:
    counts = region.poi_counts.get(cls, {})
    return sum(counts.get(c, 0) for c in h3.grid_disk(cell, k))


def anchors_near(region: RegionData, cell: str, ring: int = ANCHOR_RING) -> dict[str, list[str]]:
    """Anchors within the same H3 ring the features use (≈1 km), largest first, for every anchor type.

    Same set and same ring as `top_factors`, so "14 offices within 1 km" in one tool can never meet
    "no anchors within 1 km" in another.
    """
    near: dict[str, list[str]] = {t: [] for t in ANCHOR_TYPES}
    found = [a for c in h3.grid_disk(cell, ring) for a in region.anchors_by_cell.get(c, [])]
    for anchor_type, name, *_ in sorted(found, key=lambda a: -a[2]):
        near.setdefault(anchor_type, []).append(name if isinstance(name, str) else "Unnamed")
    return near


def anchor_counts(near: dict[str, list[str]]) -> dict[str, int]:
    return {t: len(names) for t, names in near.items() if names}


def anchor_summary(near: dict[str, list[str]]) -> str:
    plural = {"campus": "campuses", "puskesmas": "puskesmas"}
    parts = [f"{n} {t if n == 1 else plural.get(t, t + 's')}" for t, n in anchor_counts(near).items()]
    return f"{' · '.join(parts)} within 1 km" if parts else "No demand anchors within 1 km"


def _num(value, digits: int = 1):
    """Rounded number, or None for a missing value (NaN), so JSON never carries NaN."""
    if value is None or (isinstance(value, float) and math.isnan(value)):
        return None
    value = float(value)
    if math.isnan(value):
        return None
    return round(value, digits) if digits else round(value)


def demand_context(region: RegionData, cell: str) -> dict | None:
    """Everything the `get_demand` tool reports for one cell: people, built form, roads, and the external
    context layers. Shares are None where nobody is mapped (industrial or port cells), never a fake 0 %."""
    if cell not in region.cells.index:
        return None
    c = region.cells.loc[cell]
    r500, r800 = float(c["residents_500m"]), float(c["residents_800m"])

    def share(column: str, base: float) -> float | None:
        return round(100 * float(c[column]) / base, 1) if base > 0 else None

    def get(column: str, digits: int = 1):
        return _num(c[column], digits) if column in c.index else None

    return {
        "kelurahan": c.get("kelurahan"),
        "kecamatan": c.get("kecamatan"),
        "people": {
            "residents_500m": round(r500),
            "residents_800m": round(r800),
            "youth_15_24_share_pct": share("youth_15_24_500m", r500),
            "children_0_4_share_pct": share("children_0_4_500m", r500),
            "women_share_pct": share("women_500m", r500),
            "elderly_60_plus_800m": round(float(c["elderly_60_plus_800m"])),
            "elderly_60_plus_share_pct": share("elderly_60_plus_800m", r800),
        },
        "built_form": {
            "buildings_500m": get("buildings_500m", 0),
            "avg_building_m2_500m": get("avg_building_m2_500m"),
            "main_road_km_500m": _num(float(c["main_road_m_500m"]) / 1000, 2),
            "local_street_km_500m": _num(float(c["local_street_m_500m"]) / 1000, 2),
            "industrial_cells_1km": get("industrial_cells_1km", 0),
            "mapped_businesses_800m": get("mapped_businesses_800m", 0),
            "mapped_businesses_per_1k_residents": get("mapped_businesses_per_1k_residents", 2),
        },
        "trends_and_context": {
            "population_growth_2015_2025_800m": get("population_growth_2015_2025_800m", 3),
            "built_up_growth_2015_2025_800m": get("built_up_growth_2015_2025_800m", 3),
            "cropland_share_800m": get("cropland_share_800m", 3),
            "tree_share_800m": get("tree_share_800m", 3),
            "water_share_800m": get("water_share_800m", 3),
            "relative_wealth_index": get("relative_wealth_index", 3),
            "fixed_download_mbps": get("fixed_download_mbps"),
            "mobile_download_mbps": get("mobile_download_mbps"),
            "note": "Growth is GHSL 2025 ÷ 2015 (1.10 = +10 %). Relative wealth (CC BY-NC) and Ookla speeds "
            "(CC BY-NC-SA) are research-only layers.",
        },
    }


def nearest_competitors(region: RegionData, business_id: str, cell: str, radius_m: float, limit: int = 5) -> list[dict]:
    """Closest existing businesses of one type to the cell centre, within its catchment ring."""
    k = ring_for_radius(radius_m)
    disk = set(h3.grid_disk(cell, k))
    poi = region.poi[(region.poi["business_id"] == business_id) & region.poi["h3_index"].isin(disk)]
    lat, lon = h3.cell_to_latlng(cell)
    rows = [
        {
            "poi_id": p.poi_id,
            "name": p.name if isinstance(p.name, str) else "Unnamed",
            "distance_m": round(haversine_km(lat, lon, p.lat, p.lon) * 1000),
            "sources": p.sources,
        }
        for p in poi.itertuples(index=False)
    ]
    return sorted(rows, key=lambda r: r["distance_m"])[:limit]


def compare(
    region: RegionData, business_id: str, cell_a: str, cell_b: str, budget_idr: float, profile: UserProfile
) -> dict | None:
    """Side-by-side numbers for one business type at two cells (the `compare` agent tool)."""
    a = build_item(region, business_id, cell_a, budget_idr, profile)
    b = build_item(region, business_id, cell_b, budget_idr, profile)
    if a is None or b is None:
        return None

    def side(item: dict) -> dict:
        s, d = item["scores"], item["break_even_defaults"]
        return {
            "h3_index": item["h3_index"],
            "area_name": item["area_name"],
            **s,
            "confidence_level": item["confidence"]["level"],
            "catchment_residents": d["catchment_population"],
            "required_customers_per_day": round(required_customers_per_day(d), 1),
        }

    left, right = side(a), side(b)
    numeric = ("feasibility", "expected_count", "existing_count", "gap", "catchment_residents")
    return {
        "business_id": business_id,
        "a": left,
        "b": right,
        "difference_b_minus_a": {k: round(right[k] - left[k], 2) for k in numeric},
    }


def build_item(
    region: RegionData, business_id: str, cell: str, budget_idr: float, profile: UserProfile, rank: int = 0
) -> dict | None:
    bt = region.business_types.get(business_id)
    frame = region.scores.get(business_id)
    if bt is None or frame is None or cell not in frame.index:
        return None
    row = frame.loc[cell]
    radius = bt["catchment_m"]["initial"]
    k = ring_for_radius(radius)
    short = bt["short_name"].lower()
    pattern = bt["pattern"]["initial"]
    existing = int(round(row["existing_count"]))
    near = anchors_near(region, cell)
    residents = round(float(row["catchment_residents"]))

    risks: list[str] = []
    if not region.is_ready:
        reasons = " ".join(region.readiness.get("reasons", []))
        risks.append(
            f"Limited data for {region.city['name']}: treat this as an indication, not a recommendation. {reasons}"
        )
    if residents == 0:
        risks.append(
            f"No residents are mapped within {radius} m (industrial or non-residential area): customers would "
            "have to come from workers or passing traffic, so the break-even share of residents does not apply."
        )
    if existing > 0:
        risks.append(
            f"Shares its catchment with {existing} existing {short} business{'' if existing == 1 else 'es'} "
            f"within {radius} m."
        )
    elif pattern == "dispersed":
        risks.append(
            f"No {short} mapped within {radius} m. Open data under-counts small businesses — walk the area "
            "before committing."
        )
    for sub in bt.get("substitutes") or []:
        if sub in SUBSTITUTE_LABELS:
            n = count_in_catchment(region, f"sub:{sub}", cell, k)
            if n > 0:
                one, many, verb = SUBSTITUTE_LABELS[sub]
                risks.append(f"{n} {one if n == 1 else many} within {radius} m {verb}.")
    cell_ctx = region.cells.loc[cell] if cell in region.cells.index else None
    if business_id in STUDENT_DRIVEN and near["campus"] and cell_ctx is not None:
        youth = cell_ctx["youth_15_24_500m"] / max(cell_ctx["residents_500m"], 1)
        if youth > 0.2:
            risks.append("Demand follows the academic calendar — expect quieter weeks during semester breaks.")
    if near["mall"] or near["office"]:
        place = (near["mall"] or near["office"])[0]
        risks.append(f"Rent near {place} often runs above the default assumption — adjust the rent slider.")
    if row["confidence_level"] == "low":
        risks.append("Data confidence is low here: treat the gap as a lead to verify, not a finding.")
    risks.append(
        "Herd effect: if many people act on the same recommendation, this gap closes and nearby small "
        "businesses feel it too."
    )

    peer_cells = []
    for p in list(row["peer_cells"])[:PEER_COUNT]:
        if p in frame.index:
            pr = frame.loc[p]
            peer_cells.append(
                {
                    "h3_index": p,
                    "area_name": pr["area_name"],
                    "existing": float(round(pr["existing_count"])),
                    "centroid": (round(pr["lon"], 6), round(pr["lat"], 6)),
                }
            )

    cap_min, cap_max = bt["capital_idr"]["min"], bt["capital_idr"]["max"]
    capital = min(max(budget_idr, cap_min), cap_max) if budget_idr > 0 else cap_min
    money = bt["money"]
    return {
        "id": f"{business_id}:{cell}",
        "rank": rank,
        "business_id": business_id,
        "business_name": bt["name"],
        "area_name": row["area_name"],
        "h3_index": cell,
        "centroid": (round(row["lon"], 6), round(row["lat"], 6)),
        "catchment_radius_m": radius,
        "competition_pattern": pattern,
        "scores": {
            "feasibility": round(float(row["feasibility"])),
            "feasibility_percentile": round(float(row["feasibility_percentile"])),
            "expected_count": round(float(row["expected_count"]), 2),
            "existing_count": existing,
            "gap": round(float(row["gap"]), 2),
        },
        "confidence": {"level": row["confidence_level"], "reason": row["confidence_reason"]},
        "user_fit": user_fit(bt, profile, budget_idr),
        "comparable_areas": {
            "peer_count": len(peer_cells),
            # Averaged over the peers actually listed, so the narrative and the chart always agree.
            "peer_avg_existing": round(sum(p["existing"] for p in peer_cells) / len(peer_cells), 2)
            if peer_cells
            else 0.0,
            "peer_cells": peer_cells,
            "top_factors": json.loads(row["top_factors"]),
        },
        "risks": risks,
        "permit": {
            "kbli_code": bt["kbli"]["code"],
            "kbli_title": bt["kbli"]["title"],
            "risk_level": bt["permit_risk"],
            "license_summary": LICENSE_SUMMARY[bt["permit_risk"]],
            "special_requirements": [
                {"text": t} if isinstance(t, str) else t for t in bt.get("special_requirements") or []
            ],
            "zoning_status": "not_available",
            "gistaru_url": GISTARU_URL,
        },
        "break_even_defaults": {
            "catchment_population": residents,
            "initial_capital_idr": capital,
            "monthly_rent_idr": money["monthly_rent_idr"],
            "other_monthly_costs_idr": money["other_monthly_costs_idr"],
            "avg_ticket_idr": money["avg_ticket_idr"],
            "gross_margin_pct": money["gross_margin_pct"],
            "payback_months": PAYBACK_MONTHS,
            "open_days_per_month": OPEN_DAYS,
            "assumptions_meta": {
                "catchment_population": "Meta HRSL 2020, BPS-calibrated",
                "initial_capital_idr": "your budget" if budget_idr > 0 else "assumption",
                "monthly_rent_idr": "assumption",
                "other_monthly_costs_idr": "assumption",
                "avg_ticket_idr": "assumption",
                "gross_margin_pct": "assumption",
                "payback_months": "assumption",
                "open_days_per_month": "assumption",
            },
        },
        "citations": region.citations,
    }


def top_cells(
    region: RegionData,
    business_id: str,
    limit: int,
    min_sep_km: float,
    within: Callable[[float, float], bool] | None = None,
) -> list[str]:
    bt = region.business_types[business_id]
    frame = region.scores[business_id]
    cand = frame[frame["eligible"] & (frame["gap"] > MIN_GAP)]
    if bt["pattern"]["initial"] == "clustered":
        cand = cand[cand["existing_count"] >= 1]
    if within:
        cand = cand[[within(lat, lng) for lat, lng in zip(cand["lat"], cand["lon"], strict=True)]]
    picked: list[tuple[str, float, float]] = []
    for cell, r in cand.sort_values("gap", ascending=False).iterrows():
        if len(picked) >= limit:
            break
        if any(haversine_km(r["lat"], r["lon"], la, ln) < min_sep_km for _, la, ln in picked):
            continue
        picked.append((cell, r["lat"], r["lon"]))
    return [c for c, _, _ in picked]


def relative_gap(item: dict) -> float:
    """Share of the expected supply that is missing, so business types with very different counts compare."""
    s = item["scores"]
    return s["gap"] / max(s["expected_count"], 1.0)


def saturated(region: RegionData, within: Callable[[float, float], bool] | None = None) -> list[dict]:
    items = []
    for bid, frame in region.scores.items():
        f = frame
        if within:
            f = f[[within(lat, lng) for lat, lng in zip(f["lat"], f["lon"], strict=True)]]
        if f.empty:
            continue
        cell = (f["gap"] / f["expected_count"].clip(lower=1.0)).idxmin()
        r = f.loc[cell]
        if r["gap"] > -1:
            continue
        bt = region.business_types[bid]
        items.append(
            {
                "id": f"avoid:{bid}:{cell}",
                "business_id": bid,
                "business_name": bt["name"],
                "area_name": r["area_name"],
                "h3_index": cell,
                "centroid": (round(r["lon"], 6), round(r["lat"], 6)),
                "expected_count": round(float(r["expected_count"]), 2),
                "existing_count": int(round(r["existing_count"])),
                "gap": round(float(r["gap"]), 2),
                "note": f"{int(round(r['existing_count']))} already operate where similar areas support about "
                f"{r['expected_count']:.1f}.",
                "_rel": float(r["gap"] / max(r["expected_count"], 1.0)),
            }
        )
    items.sort(key=lambda i: i["_rel"])
    for i in items:
        i.pop("_rel")
    return items[:3]
