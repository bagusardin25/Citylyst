"""LLM layer of the agent with a scripted fake LLM (no network), plus the number checker."""

from __future__ import annotations

import asyncio
import json
import re
from types import SimpleNamespace

import httpx2
import openai
import pytest

from app.agent import llm as llm_module
from app.agent import orchestrator, verifier
from app.agent.llm import LLM, Completion, LLMUnavailable, Provider, ToolCall
from app.schemas import AgentRunRequest, UserProfile
from app.store import get_regions

PROFILE = UserProfile(skills=[], time="full_time", risk="medium")


# ------------------------------------------------------------------------------------------ verifier
@pytest.mark.parametrize(
    ("text", "allowed", "flagged"),
    [
        ("Similar areas average 3.4 [S3] and 2 operate here.", [3.42, 2], []),
        ("Sekitar 2.912 penduduk tinggal di sana.", [2912], []),  # Indonesian thousands
        ("About 2,900 residents live within 500 m.", [2912, 500], []),  # rounded with trailing zeros
        ("Modal Rp50 juta cukup.", [50_000_000], []),
        ("A budget of IDR 50M covers it.", [50_000_000], []),
        ("Rp1,2 juta per bulan.", [1_234_000], []),
        ("It needs 23 customers a day.", [22.4, 23], []),
        ("Youth make up 38% of residents.", [0.381], []),  # share written as percent
        ("Built-up area grew 12% since 2015.", [1.12, 2015], []),  # growth ratio written as percent
        ("Within 1.5 km of home.", [1500], []),  # km compared with metres
        ("It needs 45 customers a day.", [22.4, 23], ["45"]),
        ("Gap of +7.5 here.", [2.3], ["7.5"]),
        ("Rp75 juta modal awal.", [50_000_000], ["Rp75 juta"]),
    ],
)
def test_number_checker(text, allowed, flagged):
    assert verifier.check(text, verifier.allowed_values([allowed])) == flagged


def test_checker_ignores_citations_and_ids():
    allowed = verifier.allowed_values([[3]])
    assert verifier.check("Three [S12] in H3 cell 8965b56a1abffff [S4, S5].", allowed) == []


def test_numbers_inside_tool_strings_are_allowed():
    allowed = verifier.allowed_values([{"summary": "3,109 H3 cells · 9 open data layers"}])
    assert verifier.check("The grid has 3,109 cells.", allowed) == []


# --------------------------------------------------------------------------------- fake LLM plumbing
class FakeLLM:
    """Plays back scripted answers. Each script entry is a function of the messages so far."""

    label = "fake:test"

    def __init__(self, *script):
        self.script = list(script)
        self.calls: list[dict] = []

    async def complete(self, messages, tools=None, tool_choice=None, deadline=None) -> Completion:
        self.calls.append({"messages": [dict(m) for m in messages], "tool_choice": tool_choice})
        if not self.script:
            raise LLMUnavailable("script exhausted")
        out = self.script.pop(0)(messages)
        if isinstance(out, Exception):
            raise out
        if isinstance(out, list):
            return Completion("", out, "fake", "fake-model", 1)
        return Completion(out, [], "fake", "fake-model", 1)


def _data(messages) -> dict:
    user = next(m for m in messages if m["role"] == "user")["content"]
    return json.loads(re.search(r"<data>\n(.*)\n</data>", user, re.S).group(1))


def _good_narrative(messages) -> str:
    data = _data(messages)
    similar = next(s for s in data["steps"] if s["tool"] == "get_similar_areas")
    raw = similar["raw_output"]
    return (
        f"The strongest lead is in {raw['area_name']}: similar areas average {raw['peer_avg_existing']} and "
        f"{raw['existing_count']} operate here [{similar['step']}]. Zoning could not be checked."
    )


def _bad_narrative(_messages) -> str:
    return "This lead earns Rp987 juta a month and 4321 customers visit daily [S2]."


@pytest.fixture
def region():
    regions = get_regions()
    if "surabaya" not in regions:
        pytest.skip("run the Surabaya pipeline first")
    return regions["surabaya"]


@pytest.fixture(autouse=True)
def fast_and_clean(monkeypatch):
    monkeypatch.setattr("app.agent.run.STEP_PACING_S", 0.0)
    orchestrator.CACHE.items.clear()
    orchestrator.LIMITER.hits.clear()


def _run(region, fake, **overrides):
    body = {"mode": "recommend", "city": region.id, "budget_idr": 50_000_000, "profile": PROFILE, **overrides}
    req = AgentRunRequest(**body)

    async def collect():
        return [ev async for ev in orchestrator.stream(region, req, client_key="test")]

    orchestrator_get = orchestrator.get_llm
    orchestrator.get_llm = lambda: fake
    try:
        return asyncio.run(collect())
    finally:
        orchestrator.get_llm = orchestrator_get


def _steps(events):
    return [e["data"] for e in events if e["type"] == "step" and e["data"]["status"] == "done"]


# ------------------------------------------------------------------------------------ orchestrator
def test_llm_narrative_is_verified_and_cited(region):
    fake = FakeLLM(_good_narrative)
    events = _run(region, fake)
    result = events[-1]["data"]
    syn = result["synthesis"]
    assert syn["origin"] == "llm" and syn["flagged_numbers"] == []
    assert [c["label"] for c in syn["citations"]] == ["get_similar_areas"]
    assert "[S" not in syn["text"]
    assert len(fake.calls) == 1 and fake.calls[0]["tool_choice"] == "auto"


def test_recommendations_do_not_depend_on_the_llm(region):
    template = _run(region, None)[-1]["data"]
    with_llm = _run(region, FakeLLM(_good_narrative))[-1]["data"]
    assert [r["id"] for r in with_llm["recommendations"]] == [r["id"] for r in template["recommendations"]]
    assert with_llm["avoid"] == template["avoid"]
    assert template["synthesis"]["origin"] == "template"


def test_follow_up_tool_streams_a_step(region):
    def ask_compare(messages):
        top = _data(messages)["context"]["recommendations"]
        same = [r for r in top if r["business_id"] == top[0]["business_id"]]
        other = same[1] if len(same) > 1 else top[1]
        return [
            ToolCall(
                "c1",
                "compare",
                json.dumps(
                    {"business_id": other["business_id"], "h3_a": top[0]["h3_index"], "h3_b": other["h3_index"]}
                ),
            ),
            ToolCall("c2", "get_demand", json.dumps({"h3_index": "not-a-cell"})),
        ]

    fake = FakeLLM(ask_compare, _good_narrative)
    events = _run(region, fake)
    tools_run = [s["tool"] for s in _steps(events)]
    assert tools_run[-1] == "compare" and tools_run.count("get_demand") == 0
    tool_msgs = [m for m in fake.calls[1]["messages"] if m["role"] == "tool"]
    assert "Error:" in tool_msgs[1]["content"]
    assert fake.calls[1]["tool_choice"] == "none"
    assert events[-1]["data"]["synthesis"]["origin"] == "llm"
    assert len(_steps(events)) <= orchestrator.MAX_STEPS


def test_invented_numbers_trigger_one_retry(region):
    fake = FakeLLM(_bad_narrative, _good_narrative)
    syn = _run(region, fake)[-1]["data"]["synthesis"]
    assert syn["origin"] == "llm" and syn["flagged_numbers"] == []
    retry_prompt = fake.calls[1]["messages"][-1]["content"]
    assert "987" in retry_prompt


def test_persistent_invented_numbers_fall_back_to_template(region):
    syn = _run(region, FakeLLM(_bad_narrative, _bad_narrative))[-1]["data"]["synthesis"]
    assert syn["origin"] == "template"


def test_provider_outage_keeps_template(region):
    syn = _run(region, FakeLLM(lambda m: LLMUnavailable("down")))[-1]["data"]["synthesis"]
    assert syn["origin"] == "template"


def test_identical_request_reuses_the_cached_narrative(region):
    fake = FakeLLM(_good_narrative)
    first = _run(region, fake)[-1]["data"]["synthesis"]
    second = _run(region, fake)[-1]["data"]["synthesis"]
    assert len(fake.calls) == 1
    assert second["text"] == first["text"] and second["origin"] == "llm"


def test_rate_limit_falls_back_to_template(region, monkeypatch):
    monkeypatch.setattr(orchestrator.LIMITER, "per_hour", 1)
    _run(region, FakeLLM(_good_narrative))
    syn = _run(region, FakeLLM(_good_narrative), budget_idr=60_000_000)[-1]["data"]["synthesis"]
    assert syn["origin"] == "template"


def test_empty_result_skips_the_llm(region):
    fake = FakeLLM(_good_narrative)
    result = _run(region, fake, budget_idr=1_000_000)[-1]["data"]
    assert result["synthesis"] is None and fake.calls == []


# ------------------------------------------------------------------------------- provider fallback
def _provider(name, create):
    client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))
    return Provider(name=name, model=f"{name}-model", client=client, timeout_s=5)


def test_fallback_provider_answers_when_primary_fails():
    async def broken(**_):
        raise openai.APIConnectionError(request=httpx2.Request("POST", "https://example.invalid"))

    async def working(**kwargs):
        assert kwargs["model"] == "backup-model"
        message = SimpleNamespace(content="ok", tool_calls=None)
        return SimpleNamespace(choices=[SimpleNamespace(message=message)], usage=None)

    chain = LLM([_provider("primary", broken), _provider("backup", working)])
    comp = asyncio.run(chain.complete([{"role": "user", "content": "hi"}]))
    assert comp.provider == "backup" and comp.content == "ok"


def test_all_providers_failing_raises():
    async def broken(**_):
        raise openai.APIConnectionError(request=httpx2.Request("POST", "https://example.invalid"))

    with pytest.raises(LLMUnavailable):
        asyncio.run(LLM([_provider("primary", broken)]).complete([{"role": "user", "content": "hi"}]))


def test_llm_is_off_in_tests():
    llm_module.get_llm.cache_clear()
    assert llm_module.get_llm() is None


def test_failed_provider_is_skipped_on_the_next_call():
    calls = []

    async def missing(**_):
        calls.append("primary")
        raise openai.NotFoundError(
            "no such model",
            response=httpx2.Response(404, request=httpx2.Request("POST", "https://example.invalid")),
            body=None,
        )

    async def working(**_):
        calls.append("backup")
        message = SimpleNamespace(content="ok", tool_calls=None)
        return SimpleNamespace(choices=[SimpleNamespace(message=message)], usage=None)

    chain = LLM([_provider("primary", missing), _provider("backup", working)])
    for _ in range(2):
        asyncio.run(chain.complete([{"role": "user", "content": "hi"}]))
    assert calls == ["primary", "backup", "backup"]


def test_slow_provider_times_out_to_the_fallback():
    async def slow(**_):
        await asyncio.sleep(5)

    async def working(**_):
        message = SimpleNamespace(content="ok", tool_calls=None)
        return SimpleNamespace(choices=[SimpleNamespace(message=message)], usage=None)

    slow_provider = _provider("slow", slow)
    slow_provider.timeout_s = 2.1
    comp = asyncio.run(LLM([slow_provider, _provider("backup", working)]).complete([{"role": "user", "content": "x"}]))
    assert comp.provider == "backup"


def test_context_markers_are_removed(region):
    fake = FakeLLM(lambda m: _good_narrative(m).replace("Zoning", "[context] Zoning"))
    syn = _run(region, fake)[-1]["data"]["synthesis"]
    assert syn["origin"] == "llm" and "[context]" not in syn["text"]
