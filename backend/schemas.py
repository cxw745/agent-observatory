from typing import Any, Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field


class Event(BaseModel):
    model_config = ConfigDict(extra="forbid")

    event_id: str = Field(default_factory=lambda: uuid4().hex)
    source: Literal["agent", "model", "tool", "os", "runtime"]
    kind: str
    actor: str
    content: str
    step: int | None = None
    call_id: str | None = None
    pid: int | None = None
    timestamp: str | None = None
    payload: dict[str, Any] = Field(default_factory=dict)
    raw_ref: str | None = None


class DatasetImport(BaseModel):
    name: str
    source: str
    version: str
    format: Literal["who_when", "rjudge", "paired_rjudge", "paired_provenance", "normalized", "csv"]
    path: str
    task_type: str = "故障诊断"
    metadata: dict[str, Any] = Field(default_factory=dict)


class CaseInput(BaseModel):
    source_id: str
    title: str
    question: str
    events: list[Event]
    task_type: str = "故障诊断"
    outcome: str = "unknown"
    fault_type: str = "未分类"
    labels: dict[str, Any] = Field(default_factory=dict)


class CaseUpdate(BaseModel):
    task_type: str
    outcome: str
    fault_type: str
    labels: dict[str, Any]


class RunCreate(BaseModel):
    case_id: str | None = None
    mode: Literal["replay", "live"] = "replay"
    model_id: str = "default"
    agent_strategy: Literal["single", "magentic_one"] = "magentic_one"
    title: str = "Agent数据分析任务"
    scenario: Literal["normal", "permission_denied", "missing_file", "service_unavailable"] = "normal"
    group_column: str = "species"
    task: str = "读取输入数据，查询参考服务，按species统计记录数量，生成report.csv并核对参考结果。说明实际结果和未完成事项。"


class StageRequest(BaseModel):
    stage: str
    algorithm: str
    params: dict[str, Any] = Field(default_factory=dict)
    input_job_id: str | None = None


class SearchRequest(BaseModel):
    query: str
    limit: int = Field(default=20, ge=1, le=200)


class EmptyParameters(BaseModel):
    model_config = ConfigDict(extra="forbid")


class FilterParameters(EmptyParameters):
    sources: list[Literal["agent", "model", "tool", "os", "runtime"]] = Field(default_factory=list)
    kinds: list[str] = Field(default_factory=list)
    deduplicate: bool = True


class RetrievalParameters(EmptyParameters):
    query: str = Field(min_length=1)
    limit: int = Field(default=20, ge=1, le=200)


class ReviewParameters(EmptyParameters):
    note: str


class ArchiveRequest(BaseModel):
    version: str = Field(min_length=1)
    task_type: str
    fault_type: str
    labels: dict[str, Any] = Field(default_factory=dict)


class BatchRequest(BaseModel):
    title: str = "数据集批量运行"
    case_ids: list[str] = Field(min_length=1)
    stage: str
    algorithm: str
    params: dict[str, Any] = Field(default_factory=dict)

