"""LLM providers behind one call: OpenAI first, OpenRouter as fallback (both through the `openai` SDK).

Model names live in the environment (LLM_PRIMARY_MODEL, LLM_FALLBACK_MODEL), never in code. A provider
that errors or times out is skipped for that call and the next one is tried with the same messages, so
a run that started on OpenAI can finish on OpenRouter.
"""

from __future__ import annotations

import asyncio
import logging
import time
from dataclasses import dataclass, field
from functools import lru_cache

import openai
from openai import AsyncOpenAI

from app.config import Settings, get_settings

log = logging.getLogger("citylyst.agent")

BASE_URLS = {"openai": None, "openrouter": "https://openrouter.ai/api/v1"}


class LLMUnavailable(RuntimeError):
    """Every configured provider failed for this call."""


@dataclass
class ToolCall:
    id: str
    name: str
    arguments: str


@dataclass
class Completion:
    content: str
    tool_calls: list[ToolCall]
    provider: str
    model: str
    latency_ms: int
    prompt_tokens: int = 0
    completion_tokens: int = 0

    def as_message(self) -> dict:
        """The assistant turn to append to the conversation (OpenAI chat format)."""
        message: dict = {"role": "assistant", "content": self.content or None}
        if self.tool_calls:
            message["tool_calls"] = [
                {"id": c.id, "type": "function", "function": {"name": c.name, "arguments": c.arguments}}
                for c in self.tool_calls
            ]
        return message


@dataclass
class Provider:
    name: str
    model: str
    client: AsyncOpenAI
    timeout_s: float
    extra: dict = field(default_factory=dict)
    down_until: float = 0.0  # circuit breaker: skipped until this monotonic time after a failure


# A wrong model name or key will not fix itself between calls; an outage or timeout might.
_CONFIG_ERRORS = (openai.NotFoundError, openai.AuthenticationError, openai.PermissionDeniedError)
COOLDOWN_CONFIG_S = 600.0
COOLDOWN_TRANSIENT_S = 60.0


class LLM:
    def __init__(self, providers: list[Provider]):
        if not providers:
            raise ValueError("at least one provider is required")
        self.providers = providers

    @property
    def label(self) -> str:
        return " → ".join(f"{p.name}:{p.model}" for p in self.providers)

    def _order(self) -> list[Provider]:
        """Healthy providers first, in configured order; tripped ones last so a full outage still retries."""
        now = time.monotonic()
        return [p for p in self.providers if p.down_until <= now] + [p for p in self.providers if p.down_until > now]

    async def complete(
        self,
        messages: list[dict],
        tools: list[dict] | None = None,
        tool_choice: str | None = None,
        deadline: float | None = None,
    ) -> Completion:
        errors = []
        for p in self._order():
            timeout = p.timeout_s
            if deadline is not None:
                timeout = min(timeout, deadline - time.monotonic())
                if timeout < 2:
                    errors.append(f"{p.name}: no time left")
                    break
            kwargs: dict = {"model": p.model, "messages": messages, "timeout": timeout, **p.extra}
            if tools:
                kwargs["tools"] = tools
                if tool_choice:
                    kwargs["tool_choice"] = tool_choice
            started = time.perf_counter()
            try:
                # wait_for enforces wall-clock time: the SDK timeout is per read, and OpenRouter keeps slow
                # requests alive with whitespace, so it alone never fires.
                response = await asyncio.wait_for(p.client.chat.completions.create(**kwargs), timeout)
            except (TimeoutError, openai.APIError, openai.APITimeoutError, openai.APIConnectionError) as exc:
                errors.append(f"{p.name}: {type(exc).__name__}: {str(exc)[:200]}")
                if not isinstance(exc, openai.BadRequestError):  # a bad request is about this call, not the provider
                    cooldown = COOLDOWN_CONFIG_S if isinstance(exc, _CONFIG_ERRORS) else COOLDOWN_TRANSIENT_S
                    p.down_until = time.monotonic() + cooldown
                log.warning("llm provider %s failed: %s", p.name, errors[-1])
                continue
            p.down_until = 0.0
            if not response.choices:
                errors.append(f"{p.name}: empty response")
                continue
            msg = response.choices[0].message
            usage = response.usage
            return Completion(
                content=(msg.content or "").strip(),
                tool_calls=[
                    ToolCall(id=c.id, name=c.function.name, arguments=c.function.arguments or "{}")
                    for c in (msg.tool_calls or [])
                    if getattr(c, "function", None)
                ],
                provider=p.name,
                model=p.model,
                latency_ms=round((time.perf_counter() - started) * 1000),
                prompt_tokens=getattr(usage, "prompt_tokens", 0) or 0,
                completion_tokens=getattr(usage, "completion_tokens", 0) or 0,
            )
        raise LLMUnavailable("; ".join(errors) or "no provider answered")


def _provider(settings: Settings, name: str, model: str, effort: str) -> Provider | None:
    key = {"openai": settings.openai_api_key, "openrouter": settings.openrouter_api_key}.get(name, "")
    if not key or not model or name not in BASE_URLS:
        return None
    extra: dict = {}
    if effort:
        # gpt-6-luna only accepts function tools on /chat/completions with reasoning_effort="none".
        extra["reasoning_effort"] = effort
    if name == "openai":
        extra["max_completion_tokens"] = 1500
        client = AsyncOpenAI(api_key=key, max_retries=1)
    else:
        extra["max_tokens"] = 3000  # reasoning models spend part of it before the answer
        # Route only to providers that support every parameter we send (tools, tool_choice).
        extra["extra_body"] = {"provider": {"require_parameters": True}}
        client = AsyncOpenAI(
            api_key=key, base_url=BASE_URLS[name], max_retries=1, default_headers={"X-Title": "Citylyst"}
        )
    return Provider(name=name, model=model, client=client, timeout_s=settings.llm_timeout_s, extra=extra)


@lru_cache
def get_llm() -> LLM | None:
    """The configured provider chain, or None when the agent should use template narration only."""
    s = get_settings()
    if not s.agent_llm_enabled:
        return None
    chain = [
        _provider(s, s.llm_primary, s.llm_primary_model, s.llm_primary_reasoning_effort),
        _provider(s, s.llm_fallback, s.llm_fallback_model, s.llm_fallback_reasoning_effort),
    ]
    providers = [p for p in chain if p is not None]
    return LLM(providers) if providers else None
