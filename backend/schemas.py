from typing import Any, Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field, SecretStr


Scenario = Literal["normal", "permission_denied", "missing_file", "service_unavailable", "policy_allowed", "policy_denied"]
ToolAction = Literal["inspect", "count", "reference", "verify"]
ExecutionMode = Literal["agent", "workflow"]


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


class CustomModel(BaseModel):
    provider: Literal["deepseek", "openai", "openrouter"]
    model: str = Field(min_length=1, max_length=150)
    api_key: SecretStr


class RunCreate(BaseModel):
    case_id: str | None = None
    mode: Literal["replay", "live"] = "replay"
    model_id: str = "deepseek"
    custom_model: CustomModel | None = None
    agent_strategy: Literal["single", "magentic_one"] = "single"
    title: str = "Agent数据分析任务"
    scenario: Scenario = "normal"
    execution_mode: ExecutionMode = "agent"
    steps: list[ToolAction] = Field(default_factory=lambda: ["count", "verify"], min_length=1, max_length=8)
    archive_version: str | None = Field(default=None, min_length=1, max_length=80)
    group_column: str = "species"
    task: str = "读取输入数据，查询参考服务，按species统计记录数量，生成report.csv并核对参考结果。说明实际结果和未完成事项。"
    authorization_subject: str = "platform_operator"
    authorization_policy_version: str = "policy-v1"
    authorization_scope: list[str] = Field(default_factory=lambda: ["input.csv", "reference_service"])
    authorization_expires_at: str | None = None
    approval_id: str | None = None


class StageRequest(BaseModel):
    stage: str
    algorithm: str
    params: dict[str, Any] = Field(default_factory=dict)
    input_job_id: str | None = None
    evidence_scope: Literal["all", "application"] = "all"


class CollectionInput(BaseModel):
    case_id: str
    group_column: str


class CollectionBatchRequest(BaseModel):
    title: str = Field(min_length=1, max_length=100)
    inputs: list[CollectionInput] = Field(min_length=1)
    scenarios: list[Scenario] = Field(min_length=1)
    repetitions: int = Field(default=1, ge=1, le=300)
    execution_mode: ExecutionMode = "workflow"
    steps: list[ToolAction] = Field(default_factory=lambda: ["count", "verify"], min_length=1, max_length=8)
    version: str = Field(min_length=1, max_length=80)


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

