"""Personal inputs beyond skills/time/risk: own assets, payback target and the owner's income target.

They only filter, annotate and change the break-even; Feasibility and Gap never depend on them.
"""

import json

import h3
import pytest
from fastapi.testclient import TestClient

from app import engine
from app.main import app
from app.schemas import UserProfile
from app.store import get_regions

pytestmark = pytest.mark.skipif("surabaya" not in get_regions(), reason="Surabaya artefacts not built")


@pytest.fixture(scope="module")
def region():
    return get_regions()["surabaya"]


def _centroid(cell: str) -> tuple[float, float]:
    lat, lng = h3.cell_to_latlng(cell)
    return (lng, lat)


def _cell(region, business_id: str = "laundry") -> str:
    return engine.candidates(region, business_id).index[0]


def test_payback_and_income_targets_drive_the_break_even(region):
    cell = _cell(region)
    base = engine.build_item(region, "laundry", cell, 50_000_000, UserProfile())
    mine = engine.build_item(
        region, "laundry", cell, 50_000_000, UserProfile(payback_months=12, income_target_idr=5_000_000)
    )
    b, m = base["break_even_defaults"], mine["break_even_defaults"]
    assert b["payback_months"] == 18 and b["owner_income_idr"] == 0
    assert m["payback_months"] == 12 and m["owner_income_idr"] == 5_000_000
    assert m["assumptions_meta"]["payback_months"] == "your target"
    assert m["assumptions_meta"]["owner_income_idr"] == "your target"
    # The income target is a monthly cost like rent: exactly 5M more to cover each month.
    margin = b["avg_ticket_idr"] * b["gross_margin_pct"] / 100 * b["open_days_per_month"]
    extra = engine.required_customers_per_day(m) - engine.required_customers_per_day(b)
    assert extra == pytest.approx(50_000_000 / 12 / margin - 50_000_000 / 18 / margin + 5_000_000 / margin)
    assert any("IDR 5M a month" in r for r in mine["user_fit"]["reasons"])
    # Market scores never move with personal inputs.
    assert mine["scores"] == base["scores"]


def test_own_premises_drop_the_rent_only_at_the_home_cell(region):
    cell = _cell(region)
    other = next(c for c in engine.candidates(region, "laundry").index if c != cell)
    profile = UserProfile(assets=["owns_space"])
    home = _centroid(cell)
    at_home = engine.build_item(region, "laundry", cell, 50_000_000, profile, home=home)
    elsewhere = engine.build_item(region, "laundry", other, 50_000_000, profile, home=home)
    no_pin = engine.build_item(region, "laundry", cell, 50_000_000, profile)
    assert at_home["break_even_defaults"]["monthly_rent_idr"] == 0
    assert at_home["break_even_defaults"]["assumptions_meta"]["monthly_rent_idr"] == "your own premises"
    assert any("own premises" in r for r in at_home["user_fit"]["reasons"])
    assert elsewhere["break_even_defaults"]["monthly_rent_idr"] > 0
    assert no_pin["break_even_defaults"]["monthly_rent_idr"] > 0


def test_required_assets_shape_the_fit():
    bt = {
        "id": "kos",
        "capital_idr": {"min": 1, "max": 2},
        "skill": None,
        "time_need": None,
        "risk_class": None,
        "assets_required": ["owns_space"],
    }
    without = engine.user_fit(bt, UserProfile(), 10)
    with_space = engine.user_fit(bt, UserProfile(assets=["owns_space"]), 10)
    assert without["level"] == "conditional_fit" and any("premises" in r for r in without["reasons"])
    assert with_space["level"] == "good_fit" and any("already have" in r for r in with_space["reasons"])


def test_recommend_always_checks_own_premises(region):
    cell = _cell(region)
    body = {
        "mode": "recommend",
        "city": "surabaya",
        "budget_idr": 50_000_000,
        "home": list(_centroid(cell)),
        "max_distance_km": 3,
        "profile": {"skills": [], "time": None, "risk": None, "assets": ["owns_space"], "payback_months": 24},
    }
    events = []
    with TestClient(app).stream("POST", "/agent/run", json=body) as response:
        for line in response.iter_lines():
            if line.startswith("data:"):
                events.append(json.loads(line[5:]))
    score = next(e for e in events if e.get("tool") == "score_locations" and e.get("status") == "done")
    own = score["raw_output"]["filters"]["own_premises"]
    assert own["h3_index"] == cell and "laundry" in own["business_types_with_open_gap"]
    result = events[-1]
    assert all(r["break_even_defaults"]["payback_months"] == 24 for r in result["recommendations"])
    for r in result["recommendations"]:
        assert (r["break_even_defaults"]["monthly_rent_idr"] == 0) == (r["h3_index"] == cell)
    assert result["request"]["profile"]["assets"] == ["owns_space"]


def test_home_pin_never_reaches_the_llm(region):
    """The LLM prompt says a home pin is set, never where: not the coordinates, not the home cell."""
    import asyncio

    from app.agent import prompts, template
    from app.agent.run import Run
    from app.schemas import AgentRunRequest

    cell = _cell(region)
    home = _centroid(cell)
    req = AgentRunRequest(
        mode="recommend",
        city="surabaya",
        budget_idr=50_000_000,
        home=home,
        max_distance_km=3,
        profile=UserProfile(assets=["owns_space"]),
    )
    run = Run(region, req, pacing_s=0)

    async def drain() -> dict:
        events = [ev async for ev in template.stream(run)]
        return events[-1]["data"]

    result = asyncio.run(drain())
    message = prompts.user_message(run, result, follow_ups=0)
    assert f"{home[0]:.4f}"[:7] not in message and f"{home[1]:.4f}"[:7] not in message
    score = next(s for s in run.steps if s["tool"] == "score_locations")
    assert score["raw_output"]["filters"]["home"] == home  # the UI timeline keeps the full output
    redacted = prompts.step_block(score)["raw_output"]["filters"]
    assert redacted["home"] == "set (location withheld)" and "h3_index" not in redacted["own_premises"]


def test_profile_targets_are_validated():
    body = {"h3_index": "x", "business_id": "laundry", "budget_idr": 1, "profile": {"payback_months": 2}}
    assert TestClient(app).post("/cities/surabaya/dossier", json=body).status_code == 422


def test_fit_says_what_it_was_judged_on():
    bt = {
        "id": "laundry",
        "capital_idr": {"min": 10, "max": 20},
        "skill": None,
        "time_need": "full_time",
        "risk_class": "low",
        "assets_required": [],
    }
    # No profile: a good fit only means the start-up capital fits, and the result says so.
    budget_only = engine.user_fit(bt, UserProfile(), 100)
    assert budget_only["level"] == "good_fit" and budget_only["basis"] == "budget"
    assert any("Add your profile" in r for r in budget_only["reasons"])
    for profile in (UserProfile(time="full_time"), UserProfile(risk="low"), UserProfile(assets=["owns_motorbike"])):
        judged = engine.user_fit(bt, profile, 100)
        assert judged["basis"] == "profile"
        assert not any("Add your profile" in r for r in judged["reasons"])
