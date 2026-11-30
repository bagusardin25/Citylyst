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

    citylyst_data_dir: Path = Path("./data/processed")
    citylyst_artifact_version: str = ""
    # Hide regions whose data readiness is "limited_data" (e.g. Lumajang) from every endpoint.
    citylyst_hide_limited_regions: bool = False
    cors_origins: str = "http://localhost:3000,http://localhost:3001,http://localhost:3002"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
