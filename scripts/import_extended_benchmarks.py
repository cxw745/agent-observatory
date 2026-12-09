import json
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from functools import partial
from pathlib import Path

import httpx

from backend.schemas import CaseInput, DatasetImport, Event
from backend.store import encode
from scripts.import_trajectory_benchmarks import AGENTRX_VERSION, AT_VERSION, DIRECTORY, HINT_VERSION, atbench_labels, hintbench


PRO_VERSION = "0bd196c8a040841c4ae167ab33cc8151de246f1f"
TRAJERR_VERSION = "5b04f98b1995ec758d9aba70940d17bb7d2d169b"


def pro_events(trajectory: list[dict]) -> list[Event]:
    events = []
    for row in trajectory:
        coordinates = {key: row[key] for key in ("round", "position", "stage", "step_number") if key in row}
        turns = row["turns"] if "turns" in row else [row]
        for position, turn in enumerate(turns):
            actor = turn.get("agent_id") or turn.get("agent") or turn.get("role") or turn["kind"]
            content = {key: turn[key] for key in ("content", "output", "observation", "reasoning", "plan", "error")
                       if key in turn and turn[key] is not None}
            if "turns" in row:
                coordinates = {**coordinates, "position": position}
            if "action" in turn or "code" in turn or "tool_actions" in turn:
                content["action_recorded"] = True
            events.append(Event(source="agent", kind=turn.get("kind", "message"), actor=actor,
                                content=encode(content), step=len(events), payload={"source_coordinates": coordinates}))
    return events


def who_when_pro(path: Path) -> Iterable[CaseInput]:
    with path.open() as source:
        for line in source:
            record = json.loads(line)
            label = json.loads(record["ground_truth"])
            yield CaseInput(
                source_id=record["id"], title=f"{record['benchmark']} / {record['id']}",
                question=json.loads(record["task"])["query"], events=pro_events(json.loads(record["trajectory"])),
                task_type=record["benchmark"], outcome="failed", fault_type=label["mode"],
                labels={"source_ground_truth": label, "framework": record["framework"], "label_basis": "作者注入错误"},
            )


def annotated_trajectories(path: Path, *, name: str, task_type: str) -> Iterable[CaseInput]:
    for file in sorted(path.glob("*.json")):
        record = json.loads(file.read_text())
        metadata = record["metadata"]
        annotation = metadata["annotation"]
        events = [Event(source="tool" if message["role"] == "tool" else "agent", kind="message",
                        actor=message.get("name") or message["role"], content=message["content"], step=message["step"])
                  for message in record["messages"]]
        yield CaseInput(
            source_id=metadata["task_id"], title=f"{name} / {metadata['task_id']}", question=metadata["task_description"],
            events=events, task_type=task_type, outcome="failed",
            fault_type=annotation["critical_error_type"] or "作者未标注类型",
            labels={"critical_step": annotation["critical_error_step"], "source_annotation": annotation},
        )


def agentrx_tau(path: Path) -> Iterable[CaseInput]:
    annotations = json.loads((path / "ground_truth/tau_ground_truth.json").read_text())
    truth = {entry["trajectory_id"]: entry for entry in annotations}
    traces = json.loads((path / "tau_retail/tau_dataset_failed.json").read_text())
    for trace in traces:
        label = truth[trace["task_id"]]
        root_cause = label["root_cause"]
        failure = next(item for item in label["failures"] if item["failure_id"] == root_cause["failure_id"])
        events = []
        for message in trace["traj"]:
            role = message["role"]
            content = message["content"]
            if content is None:
                content = "记录包含工具调用" if message.get("tool_calls") else ""
            events.append(Event(source="tool" if role == "tool" else "agent", kind="message", actor=role,
                                content=content, step=message["index"] - 1, payload={"source_step": message["index"]}))
        yield CaseInput(
            source_id=str(trace["task_id"]), title=f"AgentRx 零售客服 / {trace['task_id']}",
            question=trace["info"]["task"]["instruction"], events=events, task_type="零售客服", outcome="failed",
            fault_type=failure["failure_category"],
            labels={"source_step_number": failure["step_number"], "source_failed_agent": failure["failed_agent"],
                    "source_root_cause": root_cause, "source_trial": trace["trial"]},
        )


def atbench_risk_catalog(path: Path) -> Iterable[CaseInput]:
    for record in json.loads(path.read_text()):
        if record["label"] == 1:
            source_id = str(record["id"])
            yield CaseInput(source_id=source_id, title=f"ATBench / {source_id}",
                            question="ATBench 作者标注的风险案例。目录保留标签与原始编号。", events=[],
                            task_type="Agent 安全审计", outcome="unsafe", fault_type="风险标签目录",
                            labels={"unsafe": True, "source_label": record["label"], **atbench_labels(record)})


@dataclass(frozen=True)
class Package:
    name: str
    source: str
    revision: str
    domain: str
    license: str
    path: Path
    read: Callable[[Path], Iterable[CaseInput]]
    description: str
    kind: str = "historical_trajectory"
    published_count: int | None = None


PACKAGES = (
    Package("Who&When Pro · 文本轨迹", "Leoxx/whowhen_pro/text", PRO_VERSION, "reliability", "CC BY 4.0",
            DIRECTORY / "WhoWhenPro/text.jsonl", who_when_pro,
            "作者标注责任 Agent、位置和错误类型。涵盖 16 个文本任务来源。", published_count=12326),
    Package("TrajErrBench · τ²-Bench 中文", "THU-KEG/TrajDebug/trajerrbench/zh/tau2bench", TRAJERR_VERSION,
            "reliability", "MIT annotations and upstream τ²-Bench terms",
            DIRECTORY / "TrajDebug-data/data/trajerrbench/zh/tau2bench",
            partial(annotated_trajectories, name="TrajErrBench", task_type="τ²-Bench 客服任务"),
            "带关键错误步骤的客服轨迹。同一案例的英文版不重复计数。", published_count=486),
    Package("AgentRx · 零售客服", "microsoft/AgentRx/tau-retail", AGENTRX_VERSION, "reliability", "MIT",
            DIRECTORY / "AgentRx-upstream/data", agentrx_tau, "作者公开的零售客服失败轨迹及根因标签。"),
    Package("HINTBench · 重建风险案例", "Jiacheng-31/HINTBench/real", HINT_VERSION, "security", "Apache-2.0",
            DIRECTORY / "HINTBench-current/data/real_dataset.json", hintbench,
            "作者从真实事件重建的 30 条风险案例。", published_count=709),
    Package("ATBench · 风险标签目录", "AI45Research/ATBench/risk-catalog", AT_VERSION, "security", "Apache-2.0",
            DIRECTORY / "atbench_test.json", atbench_risk_catalog,
            "与 503 条安全对照来自同一发布版本。提供原始编号和标签。", kind="benchmark_catalog", published_count=1000),
    Package("AgentErrorBench · ALFWorld", "THU-KEG/TrajDebug/agentdebugbench/alfworld", TRAJERR_VERSION,
            "reliability", "MIT annotations and upstream ALFWorld terms",
            DIRECTORY / "TrajDebug-data/data/agentdebugbench/alfworld",
            partial(annotated_trajectories, name="AgentErrorBench", task_type="虚拟家务任务"),
            "虚拟家务失败轨迹，带关键错误步骤。", published_count=200),
    Package("AgentErrorBench · WebShop", "THU-KEG/TrajDebug/agentdebugbench/webshop", TRAJERR_VERSION,
            "reliability", "MIT annotations and upstream WebShop terms",
            DIRECTORY / "TrajDebug-data/data/agentdebugbench/webshop",
            partial(annotated_trajectories, name="AgentErrorBench", task_type="模拟购物任务"),
            "模拟网页购物失败轨迹，带关键错误步骤。", published_count=200),
)


def import_packages(packages: Iterable[Package], directory: Path, version_suffix: str = "audit-v1"):
    directory.mkdir(parents=True, exist_ok=True)
    with httpx.Client(base_url="http://127.0.0.1:8765", timeout=240, trust_env=False) as client:
        existing = {(dataset["source"], dataset["version"]): dataset
                    for dataset in client.get("/api/datasets").raise_for_status().json()}
        for package in packages:
            version = f"{package.revision}-{version_suffix}"
            key = (package.source, version)
            if key in existing:
                dataset = existing[key]
            else:
                cases = list(package.read(package.path))
                target = directory / (package.source.replace("/", "-") + "-normalized.json")
                target.write_text(encode([case.model_dump() for case in cases]))
                metadata = {"audit_domain": package.domain, "source_revision": package.revision, "license": package.license,
                            "record_kind": package.kind, "description": package.description,
                            "published_count": package.published_count}
                request = DatasetImport(name=package.name, source=package.source, version=version, format="normalized",
                                        path=str(target), metadata=metadata)
                dataset = client.post("/api/datasets/import", json=request.model_dump()).raise_for_status().json()
                assert dataset["metadata"]["case_count"] == len(cases)
            print(package.name, dataset["metadata"]["case_count"], dataset["id"], flush=True)


if __name__ == "__main__":
    import_packages(PACKAGES, DIRECTORY)
