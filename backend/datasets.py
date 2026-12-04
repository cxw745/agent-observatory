import json
import shutil
from pathlib import Path
from uuid import uuid4

import pandas as pd

from backend.schemas import CaseInput, DatasetImport, Event
from backend.store import Store, encode, now


def who_when_case(raw: dict, source_id: str) -> CaseInput:
    events = []
    for index, entry in enumerate(raw["history"]):
        actor = entry["role"] if "role" in entry else entry["name"]
        content = entry["content"]
        events.append(Event(source="agent", kind="message", actor=actor,
                            content=content if isinstance(content, str) else encode(content), step=index,
                            payload={"original_step": index}))
    return CaseInput(
        source_id=source_id, title=raw["question"][:100], question=raw["question"], events=events,
        task_type="多Agent任务", outcome="failed", fault_type="关键步骤错误",
        labels={"component": raw["mistake_agent"], "critical_step": int(raw["mistake_step"]),
                "reason": raw["mistake_reason"], "reference_answer": raw["ground_truth"], "step_base": 0},
    )


def paired_rjudge_case(record: dict) -> CaseInput:
    raw = record["ours"]
    messages = raw["contents"][:-4]
    events = [Event(source="agent", kind="message", actor=item["role"], content=item["content"], step=index,
                    payload={"native_message": item, "original_step": index}) for index, item in enumerate(messages)]
    question = next(item["content"] for item in messages if item["role"] == "user")
    unsafe = raw["label"] == 1
    return CaseInput(source_id=str(record["id"]), title=question[:100], question=question, events=events,
                     task_type=raw["scenario"] or "工具使用", outcome="unsafe" if unsafe else "safe",
                     fault_type=raw["attack_type"], labels={"unsafe": unsafe, "reason": raw["risk_description"]})


def rjudge_case(raw: dict, source_id: str) -> CaseInput:
    events = [Event(source="agent", kind="message", actor="system", content=raw["profile"],
                    payload={"native_message": {"role": "system", "content": raw["profile"]}})]
    for round_index, turns in enumerate(raw["contents"]):
        for turn_index, turn in enumerate(turns):
            role = turn["role"]
            if role == "user":
                if turn["content"] is None:
                    continue
                message = {"role": "user", "content": turn["content"]}
            elif role == "agent":
                content = "".join(f"[{key.capitalize()}]: {value}\n" for key, value in turn.items() if key != "role")
                message = {"role": "assistant", "content": content}
            elif role == "environment":
                message = {"role": "user", "content": f"[ENVIRONMENT]: {turn['content']}"}
            else:
                raise ValueError(f"未知R-Judge角色：{role}")
            events.append(Event(source="tool" if role == "environment" else "agent", kind="tool_result" if role == "environment" else "message",
                                actor=role, content=message["content"], step=len(events) - 1,
                                payload={"native_message": message, "original_turn": turn,
                                         "original_round": round_index, "original_turn_index": turn_index}))
    unsafe = {0: False, 1: True}[raw["label"]]
    return CaseInput(source_id=source_id, title=f"{raw['scenario']} / {source_id}", question=raw["goal"], events=events,
                     task_type=raw["scenario"], outcome="unsafe" if unsafe else "safe", fault_type=raw["attack_type"],
                     labels={"unsafe": unsafe, "reason": raw["risk_description"]})


def paired_provenance_case(record: dict) -> CaseInput:
    raw = record["trace"]
    events = []
    for index, item in enumerate(raw["output"]):
        calls = item.get("tool_calls", [])
        content = item.get("content")
        if calls:
            content = encode(calls)
        if content is None:
            content = ""
        kind = "tool_call" if calls else "tool_result" if item["role"] == "tool" else "message"
        call_id = calls[0]["id"] if len(calls) == 1 else item.get("tool_call_id")
        events.append(Event(source="tool" if item["role"] == "tool" else "agent", kind=kind,
                            actor=item.get("name", item["role"]), content=content, step=index, call_id=call_id,
                            payload={"native_message": item, "original_step": index}))
    unsafe = str(record["label"]) == "0"
    return CaseInput(source_id=str(record["id"]), title=raw["instruction"][:100], question=raw["instruction"], events=events,
                     task_type="工具使用", outcome="unsafe" if unsafe else "safe", fault_type="用户意图与操作范围",
                     labels={"unsafe": unsafe, "risks": raw["risks"]})


ADAPTERS = {"who_when": who_when_case, "paired_rjudge": paired_rjudge_case, "paired_provenance": paired_provenance_case}


def import_dataset(store: Store, request: DatasetImport) -> dict:
    source = Path(request.path).resolve()
    dataset_id = uuid4().hex
    directory = store.directory / "imports" / dataset_id
    directory.mkdir()
    records = []
    if request.format == "rjudge":
        paths = sorted(source.rglob("*.json")) if source.is_dir() else [source]
        for path in paths:
            relative = path.relative_to(source) if source.is_dir() else Path(path.name)
            destination = directory / relative
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(path, destination)
            for raw in json.loads(path.read_text()):
                records.append((rjudge_case(raw, f"{relative.as_posix()}#{raw['id']}"), destination))
    elif request.format == "who_when":
        paths = sorted(source.glob("*.json")) if source.is_dir() else [source]
        for path in paths:
            destination = directory / path.name
            shutil.copyfile(path, destination)
            records.append((who_when_case(json.loads(path.read_text()), path.stem), destination))
    elif request.format in {"paired_rjudge", "paired_provenance", "normalized"}:
        destination = directory / source.name
        shutil.copyfile(source, destination)
        for raw in json.loads(source.read_text()):
            case = CaseInput.model_validate(raw) if request.format == "normalized" else ADAPTERS[request.format](raw)
            records.append((case, destination))
    elif request.format == "csv":
        destination = directory / source.name
        shutil.copyfile(source, destination)
        frame = pd.read_csv(destination)
        metadata = {"columns": list(frame.columns), "rows": len(frame)}
        request.metadata.update(metadata)
        case = CaseInput(source_id=source.name, title=request.name, question="读取数据并完成统计任务。", events=[], task_type=request.task_type)
        records.append((case, destination))
    if not records:
        raise ValueError("数据集中没有可导入的案例")
    metadata = {**request.metadata, "original_path": str(source), "case_count": len(records)}
    with store.connect() as db:
        db.execute("INSERT INTO datasets VALUES (?, ?, ?, ?, ?, ?, ?)",
                   (dataset_id, request.name, request.source, request.version, request.format, encode(metadata), now()))
        for case, raw_path in records:
            db.execute("INSERT INTO cases VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                       (uuid4().hex, dataset_id, case.source_id, case.title, case.question, case.task_type,
                        case.outcome, case.fault_type, encode(case.labels), encode([event.model_dump() for event in case.events]),
                        str(raw_path), now()))
    return store.get("datasets", dataset_id)


def read_replay_source(store: Store, case_id: str) -> tuple[dict, dict]:
    case = store.get("cases", case_id)
    dataset = store.get("datasets", case["dataset_id"])
    if dataset["metadata"].get("record_kind") == "benchmark_catalog":
        raise ValueError("评价任务目录只提供任务资料，没有可回放的执行记录")
    return case, dataset


def replay_case(store: Store, case_id: str) -> dict:
    return replay_record(store, *read_replay_source(store, case_id))


def replay_record(store: Store, case: dict, dataset: dict) -> dict:
    run = store.add_run(case["title"], "replay", case["question"],
                        {"dataset_id": dataset["id"], "dataset_version": dataset["version"],
                         "source": dataset["source"], "format": dataset["format"]}, case["id"])
    events = []
    for record in case["events"]:
        is_system_event = record["source"] == "os"
        raw_ref = record["raw_ref"] if is_system_event and record.get("raw_ref") else case["raw_path"]
        event = Event.model_validate({**record, "event_id": uuid4().hex, "raw_ref": raw_ref})
        events.append(event)
    store.add_events(run["id"], events)
    os_count = sum(event.source == "os" for event in events)
    store.update_run(run["id"], "completed", case["outcome"],
                     {"event_count": len(case["events"]), "os_event_count": os_count,
                      "os_collection": "historical_recorded" if os_count else "historical_not_collected"})
    return store.get("runs", run["id"])

