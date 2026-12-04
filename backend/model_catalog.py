from dataclasses import dataclass

from backend.config import settings


@dataclass(frozen=True)
class ModelEndpoint:
    id: str
    label: str
    name: str
    url: str
    api_key: str
    provider: str = "vllm"

    @property
    def configured(self) -> bool:
        return bool(self.name and self.url and self.api_key)

    def public(self) -> dict:
        return {"id": self.id, "label": self.label, "name": self.name, "configured": self.configured}


def model_endpoints() -> dict[str, ModelEndpoint]:
    endpoints = (
        ModelEndpoint("default", settings.model_name, settings.model_name, settings.model_base_url, settings.model_api_key),
        ModelEndpoint("a40-121-14b", "A40-121 · 千问 14B", settings.a40_121_qwen_14b_model, settings.a40_121_qwen_14b_url, "local"),
        ModelEndpoint("a40-121-359b", "A40-121 · 千问 3.59B", settings.a40_121_qwen_359b_model, settings.a40_121_qwen_359b_url, "local"),
        ModelEndpoint("a40-121-small", "A40-121 · 千问小模型", settings.a40_121_qwen_small_model, settings.a40_121_qwen_small_url, "local"),
        ModelEndpoint("deepseek", "DeepSeek API", settings.deepseek_model, "https://api.deepseek.com/v1",
                      settings.deepseek_api_key.get_secret_value(), "deepseek"),
    )
    return {endpoint.id: endpoint for endpoint in endpoints}


def select_model(model_id: str) -> ModelEndpoint:
    endpoint = model_endpoints().get(model_id)
    if endpoint is None or not endpoint.configured:
        raise ValueError("所选模型尚未配置")
    return endpoint


def model_for_run(run: dict) -> ModelEndpoint:
    endpoint = select_model(run["config"].get("model_id", "default"))
    saved_name = run["config"].get("model")
    if "model_id" in run["config"] and saved_name != endpoint.name:
        raise ValueError("模型配置与本次执行登记的版本不一致")
    return endpoint
