from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="OBS_", env_file=ROOT / ".env", extra="ignore")

    data_dir: Path = ROOT / "runtime"
    deepseek_api_key: SecretStr = SecretStr("")
    deepseek_model: str = "deepseek-flash"
    model_max_tokens: int = 4096
    agent_max_turns: int = 8
    agentsight_binary: str = ""
    gateway_base_url: str = "http://127.0.0.1:8765"
    opik_url: str = ""
    opik_project: str = "agent-observatory"
    opik_public_url: str = "http://127.0.0.1:18766"
    public_url: str = "http://127.0.0.1:18765"


settings = Settings()

