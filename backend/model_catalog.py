from dataclasses import dataclass, field

from backend.config import settings


@dataclass(frozen=True)
class ModelEndpoint:
    id: str
    label: str
    name: str
    url: str
    api_key: str = field(repr=False)

    @property
    def configured(self) -> bool:
        return bool(self.name and self.url and self.api_key)

    def public(self) -> dict:
        return {"id": self.id, "label": self.label, "name": self.name, "configured": self.configured}


def deepseek() -> ModelEndpoint:
    return ModelEndpoint("deepseek", "DeepSeek API", settings.deepseek_model, "https://api.deepseek.com",
                         settings.deepseek_api_key.get_secret_value())


def select_model(model_id: str = "deepseek") -> ModelEndpoint:
    if model_id not in {"deepseek", "default"}:
        raise ValueError("当前测试使用 DeepSeek API")
    endpoint = deepseek()
    if not endpoint.configured:
        raise ValueError("服务器尚未配置 DeepSeek 凭据")
    return endpoint


def model_for_run(run: dict) -> ModelEndpoint:
    endpoint = select_model(run["config"].get("model_id", "deepseek"))
    saved_name = run["config"].get("model")
    if "model_id" in run["config"] and saved_name != endpoint.name:
        raise ValueError("模型配置与本次执行登记的版本不一致")
    return endpoint
