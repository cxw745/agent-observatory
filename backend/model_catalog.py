import json
from dataclasses import dataclass, field
from pathlib import Path
from tempfile import NamedTemporaryFile
from uuid import UUID, uuid4

import httpx

from backend.config import settings
from backend.schemas import CustomModel


DEEPSEEK_URL = "https://api.deepseek.com"
PROVIDERS = {
    "deepseek": ("DeepSeek", DEEPSEEK_URL),
    "openai": ("OpenAI", "https://api.openai.com/v1"),
    "openrouter": ("OpenRouter", "https://openrouter.ai/api/v1"),
}


@dataclass(frozen=True)
class ModelEndpoint:
    id: str
    label: str
    name: str
    url: str
    api_key: str = field(repr=False)
    provider: str = "deepseek"

    @property
    def configured(self) -> bool:
        return bool(self.name and self.url and self.api_key)

    def public(self) -> dict:
        return {"id": self.id, "label": self.label, "name": self.name, "configured": self.configured}


def deepseek() -> ModelEndpoint:
    credential = settings.data_dir / "deepseek.key"
    api_key = credential.read_text().strip() if credential.is_file() else settings.deepseek_api_key.get_secret_value()
    return ModelEndpoint("deepseek", "DeepSeek API", settings.deepseek_model, DEEPSEEK_URL, api_key)


async def save_deepseek_credential(api_key: str) -> dict:
    api_key = api_key.strip()
    if not api_key:
        raise ValueError("请输入 DeepSeek API Key")
    await verify_model(ModelEndpoint("deepseek", "DeepSeek API", settings.deepseek_model, DEEPSEEK_URL, api_key))
    with NamedTemporaryFile(mode="w", dir=settings.data_dir, prefix=".deepseek-", delete=False) as credential:
        credential.write(api_key + "\n")
    Path(credential.name).replace(settings.data_dir / "deepseek.key")
    return deepseek().public()


def check_provider_response(response: httpx.Response, label: str):
    if response.status_code in {401, 403}:
        raise ValueError(f"{label} 未接受此 API Key")
    if not response.is_success:
        raise ValueError(f"{label} 验证返回 HTTP {response.status_code}")


async def verify_model(endpoint: ModelEndpoint):
    headers = {"Authorization": f"Bearer {endpoint.api_key}"}
    async with httpx.AsyncClient(timeout=15, trust_env=False) as client:
        if endpoint.provider == "openrouter":
            authenticated = await client.get(f"{endpoint.url}/key", headers=headers)
            check_provider_response(authenticated, endpoint.label)
        response = await client.get(f"{endpoint.url}/models", headers=headers)
    check_provider_response(response, endpoint.label)
    if endpoint.name not in {model["id"] for model in response.json()["data"]}:
        raise ValueError(f"{endpoint.label} 未返回模型 {endpoint.name}")


async def create_custom_model(request: CustomModel) -> ModelEndpoint:
    api_key = request.api_key.get_secret_value().strip()
    if not api_key:
        raise ValueError("请输入此任务使用的 API Key")
    label, url = PROVIDERS[request.provider]
    credential_id = uuid4().hex
    endpoint = ModelEndpoint(f"custom:{credential_id}", label, request.model.strip(), url, api_key, request.provider)
    await verify_model(endpoint)
    directory = settings.data_dir / "model-credentials"
    directory.mkdir(mode=0o700, exist_ok=True)
    with NamedTemporaryFile(mode="w", dir=directory, prefix=".credential-", delete=False) as credential:
        json.dump({"provider": endpoint.provider, "model": endpoint.name, "api_key": endpoint.api_key}, credential)
    Path(credential.name).replace(directory / f"{credential_id}.json")
    return endpoint


def delete_custom_model(model_id: str | None):
    if model_id and model_id.startswith("custom:"):
        credential_id = UUID(model_id.split(":", 1)[1]).hex
        (settings.data_dir / "model-credentials" / f"{credential_id}.json").unlink(missing_ok=True)


def discard_finished_credentials(active_ids: set[str]):
    directory = settings.data_dir / "model-credentials"
    for path in directory.glob("*.json"):
        if f"custom:{path.stem}" not in active_ids:
            path.unlink()


def select_model(model_id: str = "deepseek") -> ModelEndpoint:
    if model_id not in {"deepseek", "default"}:
        raise ValueError("当前测试使用 DeepSeek API")
    endpoint = deepseek()
    if not endpoint.configured:
        raise ValueError("服务器尚未配置 DeepSeek 凭据")
    return endpoint


def model_for_run(run: dict) -> ModelEndpoint:
    model_id = run["config"].get("model_id", "deepseek")
    if model_id is None:
        raise ValueError("此执行使用固定工具步骤")
    if model_id.startswith("custom:"):
        credential_id = UUID(model_id.split(":", 1)[1]).hex
        data = json.loads((settings.data_dir / "model-credentials" / f"{credential_id}.json").read_text())
        label, url = PROVIDERS[data["provider"]]
        endpoint = ModelEndpoint(model_id, label, data["model"], url, data["api_key"], data["provider"])
    else:
        endpoint = select_model(model_id)
    saved_name = run["config"].get("model")
    if "model_id" in run["config"] and saved_name != endpoint.name:
        raise ValueError("模型配置与本次执行登记的版本不一致")
    return endpoint
