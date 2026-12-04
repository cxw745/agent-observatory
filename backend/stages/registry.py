from dataclasses import dataclass
from pathlib import Path
from typing import Callable

from pydantic import BaseModel

from backend.schemas import EmptyParameters, Event
from backend.store import Store


STAGES = {
    "prepare": "数据整理与筛选",
    "associate": "跨层关联",
    "risk": "风险与异常检测",
    "retrieve": "证据检索",
    "diagnose": "故障归因与定位",
    "respond": "响应处置",
}


@dataclass
class Context:
    store: Store
    run: dict
    job: dict
    events: list[Event]
    directory: Path
    model_base_url: str


@dataclass
class Algorithm:
    id: str
    stage: str
    name: str
    description: str
    version: str
    source: str
    needs_model: bool
    parameters: dict
    parameter_model: type[BaseModel]
    execute: Callable

    def public(self):
        return {**{key: value for key, value in self.__dict__.items() if key not in {"execute", "parameter_model"}},
                "parameters_schema": self.parameter_model.model_json_schema()}


algorithms: dict[str, Algorithm] = {}


def register(*, id: str, stage: str, name: str, description: str, version: str, source: str,
             needs_model: bool = False, parameters: dict | None = None, parameter_model: type[BaseModel] = EmptyParameters):
    def decorate(function):
        if id in algorithms:
            raise ValueError(f"方法编号重复：{id}")
        algorithms[id] = Algorithm(id, stage, name, description, version, source, needs_model, parameters or {}, parameter_model, function)
        return function
    return decorate

