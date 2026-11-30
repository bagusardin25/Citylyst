from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime settings read from the environment or backend/.env."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    openai_api_key: str = ""
    openrouter_api_key: str = ""
    llm_primary: str = "openai"
    llm_primary_model: str = ""
    llm_fallback: str = "openrouter"
    llm_fallback_model: str = ""
    # Sent as `reasoning_effort` when non-empty. gpt-6-luna needs "none" to accept function tools on
    # /chat/completions; leave the fallback empty unless its model documents the parameter.
    llm_primary_reasoning_effort: str = "none"
    llm_fallback_reasoning_effort: str = ""
    llm_timeout_s: float = 25.0

    # Agent. With the LLM off (or no key) every run uses the deterministic template narration.
    agent_llm_enabled: bool = True
    agent_llm_budget_s: float = 45.0  # wall-clock budget for all LLM calls in one run
    agent_llm_runs_per_hour: int = 30  # per client IP; beyond it runs fall back to the template
    agent_cache_size: int = 256  # identical requests on the same artefacts reuse the LLM narrative

    citylyst_data_dir: Path = Path("./data/processed")
    citylyst_artifact_version: str = ""
    # Optional: tarball of data/processed/<region>/api/ fetched at startup when the data folder is empty.
    citylyst_artifacts_url: str = ""
    citylyst_artifacts_sha256: str = ""
    # Hide regions whose data readiness is "limited_data" (e.g. Lumajang) from every endpoint.
    citylyst_hide_limited_regions: bool = False
    cors_origins: str = "http://localhost:3000,http://localhost:3001,http://localhost:3002"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
