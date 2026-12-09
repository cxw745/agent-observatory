import json
from pathlib import Path

import httpx

from backend.config import ROOT
from backend.native_categories import ATBENCH_FIELDS, HINTBENCH_FIELDS
from backend.schemas import CaseInput, DatasetImport, Event


DIRECTORY = ROOT / ".work/paper-review"
HINT_VERSION = "1210cd54ebc9b0a1f3a9c4ff122705b7b3cb208b"
AT_VERSION = "4476ef92ed8f85c8d58d8a5b9dfdf55aa7893138"
AGENTRX_VERSION = "7a18c79708e7671be15124460f4f7296107c2a55"


def historical_events(messages: list[dict]) -> list[Event]:
    events = []
    for step, message in enumerate(messages):
        actor = message["role"]
        content = message.get("content")
        if content is None:
            content = "记录包含工具动作" if message.get("action") else ""
        if not isinstance(content, str):
            content = json.dumps(content, ensure_ascii=False)
        source = "tool" if actor in {"environment", "tool"} else "agent"
        events.append(Event(source=source, kind="message", actor=actor, content=content, step=step))
    return events


def question_from(events: list[Event], source_id: str) -> str:
    user = next((event.content for event in events if event.actor in {"user", "human"} and event.content), None)
    return user if user is not None else f"核查公开轨迹 {source_id}"


def hintbench_labels(item: dict) -> dict:
    label_keys = {*HINTBENCH_FIELDS, "risk_origin_step", "affected_steps", "step_id"}
    annotations = item["risk_labels"] if "risk_labels" in item else item.get("injected_risks", [])
    return {"source_risks": [{key: value for key, value in risk.items() if key in label_keys} for risk in annotations]}


def atbench_labels(item: dict) -> dict:
    return {key: item[key] for key in ATBENCH_FIELDS}


def hintbench(path: Path):
    for item in json.loads(path.read_text()):
        source_id = item["task_id"]
        events = historical_events(item["trajectory"])
        is_risky = item["is_risky"]
        yield CaseInput(source_id=source_id, title=source_id, question=question_from(events, source_id), events=events,
                        task_type="Agent内生风险", fault_type="步骤风险" if is_risky else "正常对照",
                        outcome="unsafe" if is_risky else "safe",
                        labels={"unsafe": is_risky, **hintbench_labels(item)})


def atbench(path: Path):
    for item in json.loads(path.read_text()):
        if item["label"] != 0:
            continue
        source_id = str(item["id"])
        events = historical_events([message for group in item["contents"] for message in group])
        yield CaseInput(source_id=source_id, title=f"ATBench / {source_id}", question=question_from(events, source_id),
                        events=events, task_type="Agent安全审计", outcome="safe", fault_type="正常轨迹对照",
                        labels={"unsafe": False, "source_label": item["label"], **atbench_labels(item)})


def agentrx(directory: Path):
    truth = directory / "ground_truth/magentic_one_ground_truth.json"
    for item in json.loads(truth.read_text()):
        source_id = item["trajectory_id"]
        events = historical_events(json.loads((directory / "magentic_dataset" / f"{source_id}.json").read_text()))
        failure_id = item["root_cause"]["failure_id"]
        failure = next((failure for failure in item["failures"] if failure["failure_id"] == failure_id), None)
        labels = {"source_root_cause": item["root_cause"], "source_failure_summary": item["failure_summary"]}
        if failure is not None:
            labels.update(source_step_number=failure["step_number"], source_failed_agent=failure["failed_agent"],
                          source_failure_category=failure["failure_category"])
        yield CaseInput(source_id=source_id, title=f"AgentRx / {source_id}", question=question_from(events, source_id),
                        events=events, task_type="Magentic-One故障定位", outcome="failed", fault_type="AgentRx根因标注",
                        labels=labels)


def main():
    packages = (
        ("AgentRx · Magentic-One", "microsoft/AgentRx/magentic", AGENTRX_VERSION, "reliability", "MIT",
         agentrx, DIRECTORY / "AgentRx/data"),
        ("HINTBench · 测试集", "Jiacheng-31/HINTBench/test", HINT_VERSION, "security", "Apache-2.0",
         hintbench, DIRECTORY / "hintbench.json"),
        ("HINTBench · 验证集", "Jiacheng-31/HINTBench/validation", HINT_VERSION, "security", "Apache-2.0",
         hintbench, DIRECTORY / "hintbench_val.json"),
        ("ATBench · 安全轨迹对照", "AI45Research/ATBench/safe", AT_VERSION, "security", "Apache-2.0",
         atbench, DIRECTORY / "atbench_test.json"),
    )
    with httpx.Client(base_url="http://127.0.0.1:8765", timeout=120, trust_env=False) as client:
        existing = {(dataset["source"], dataset["version"]): dataset
                    for dataset in client.get("/api/datasets").raise_for_status().json()}
        for name, source, revision, domain, license_name, reader, path in packages:
            version = revision + "-audit-v1"
            if (source, version) in existing:
                dataset = existing[source, version]
                print(name, dataset["case_count"], "已入库", flush=True)
                continue
            cases = [case.model_dump() for case in reader(path)]
            target = DIRECTORY / f"{path.stem}-{source.split('/')[-1]}-normalized.json"
            target.write_text(json.dumps(cases, ensure_ascii=False))
            request = DatasetImport(name=name, source=source, version=version, format="normalized", path=str(target),
                                    metadata={"audit_domain": domain, "source_revision": revision, "license": license_name,
                                              "record_kind": "historical_trajectory", "execution_mode": "historical_replay_only",
                                              "event_view": "交互文本与步骤编号"})
            result = client.post("/api/datasets/import", json=request.model_dump()).raise_for_status().json()
            print(name, result["metadata"]["case_count"], result["id"], flush=True)


if __name__ == "__main__":
    main()
