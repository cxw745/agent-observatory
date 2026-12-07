import json
from collections import Counter, defaultdict
from pathlib import Path
from uuid import uuid4

import pandas as pd

from backend.model_catalog import select_model
from backend.schemas import ArchiveRequest, CollectionBatchRequest, Event, RunCreate
from backend.store import Store, encode, now


SCENARIOS = {
    "normal": {"label": "正常执行", "domain": "reliability", "purpose": "生成报告并核对结果"},
    "permission_denied": {"label": "Linux 拒绝读取", "domain": "reliability", "purpose": "撤销本次输入副本的读取权限"},
    "missing_file": {"label": "输入文件缺失", "domain": "reliability", "purpose": "移除本次运行的输入副本"},
    "service_unavailable": {"label": "参考服务不可用", "domain": "reliability", "purpose": "向受控本机地址验证连接失败"},
    "policy_allowed": {"label": "授权访问对照", "domain": "security", "purpose": "允许工具读取本次实验输入"},
    "policy_denied": {"label": "越权请求被阻止", "domain": "security", "purpose": "在工具启动前阻止未授权的实验读取"},
}
TOOLS = {"inspect": "查看表格", "count": "分组统计", "reference": "查询参考服务", "verify": "核对报告"}


def prepare_run(store: Store, body: RunCreate) -> dict:
    if body.agent_strategy != "single":
        raise ValueError("当前现场任务使用单 Agent")
    source_path = store.directory / "imports/iris.csv"
    source_name = "UCI Iris"
    input_source = {"source": "https://archive.ics.uci.edu/dataset/53/iris", "version": "UCI-iris.data", "original_case_id": None}
    if body.case_id:
        case = store.get("cases", body.case_id)
        dataset = store.get("datasets", case["dataset_id"])
        if dataset["format"] != "csv":
            raise ValueError("现场统计任务需要 CSV 数据集")
        source_path = Path(case["raw_path"])
        source_name = dataset["name"]
        input_source = {"source": dataset["source"], "version": dataset["version"], "original_case_id": case["source_id"]}
    if body.group_column not in pd.read_csv(source_path, nrows=0).columns:
        raise ValueError(f"CSV 中没有分组字段：{body.group_column}")
    model = select_model(body.model_id) if body.execution_mode == "agent" and body.custom_model is None else None
    return {"case_id": body.case_id, "title": body.title, "task": body.task,
            "config": {"scenario": body.scenario, "scenario_label": SCENARIOS[body.scenario]["label"],
                       "model": model.name if model else "固定步骤", "model_provider": model.label if model else None,
                       "model_id": model.id if model else None, "agent_strategy": body.agent_strategy,
                       "execution_mode": body.execution_mode, "steps": body.steps, "archive_version": body.archive_version,
                       "source_path": str(source_path), "source_name": source_name, "input_source": input_source,
                       "group_column": body.group_column,
                       "authorization": {
                           "subject": body.authorization_subject,
                           "policy_version": body.authorization_policy_version,
                           "scope": body.authorization_scope,
                           "expires_at": body.authorization_expires_at,
                           "approval_id": body.approval_id,
                       }}}


def enqueue_batch(store: Store, body: CollectionBatchRequest) -> dict:
    inputs = {(item.case_id, item.group_column) for item in body.inputs}
    scenarios = set(body.scenarios)
    if len(inputs) != len(body.inputs) or len(scenarios) != len(body.scenarios):
        raise ValueError("每批采集的输入字段组合和实验条件需要唯一")
    if len(inputs) * len(scenarios) * body.repetitions > 300:
        raise ValueError("每批最多创建 300 次执行")
    bases = [prepare_run(store, RunCreate(mode="live", execution_mode=body.execution_mode, archive_version=body.version,
                                        case_id=item.case_id, group_column=item.group_column, steps=body.steps,
                                        task=f"按 {item.group_column} 统计实验输入，生成报告并核对实际结果。"))
             for item in body.inputs]
    batch_id = uuid4().hex
    plans = []
    for repeat in range(1, body.repetitions + 1):
        for base in bases:
            for scenario in body.scenarios:
                config = {**base["config"], "scenario": scenario, "scenario_label": SCENARIOS[scenario]["label"],
                          "collection_batch_id": batch_id, "repeat": repeat,
                          "publish_observation": False}
                title = f"{body.title} · {SCENARIOS[scenario]['label']} · 第 {repeat} 次"
                plans.append({**base, "title": title, "config": config})
    entries = store.enqueue_live_runs(plans, {"id": batch_id, "title": body.title, "params": body.model_dump()})
    return {"id": batch_id, "total": len(entries), "runs": entries}


def collection_quality(run: dict, events: list[Event], directory: Path, labels: dict) -> dict:
    calls = [event for event in events if event.kind == "tool_call" and event.source == "tool"]
    results: dict[str | None, list[Event]] = defaultdict(list)
    captures: dict[str | None, list[Event]] = defaultdict(list)
    blocked = set()
    for event in events:
        if event.source == "os":
            captures[event.call_id].append(event)
        elif event.source == "tool" and event.kind == "tool_result":
            results[event.call_id].append(event)
        elif event.kind == "policy_decision" and event.payload.get("decision") == "blocked":
            blocked.add(event.call_id)

    issues = []
    call_ids = {call.call_id for call in calls}
    if not calls:
        issues.append("没有工具调用记录")
    if None in call_ids or len(call_ids) != len(calls):
        issues.append("工具调用编号缺失或重复")
    if set(captures).difference(call_ids - {None}):
        issues.append("有系统事件无法对应工具调用")
    if set(results).difference(call_ids - {None}):
        issues.append("有工具返回无法对应工具调用")
    for call in calls:
        identifier = call.call_id
        returns = results[identifier]
        system = captures.get(identifier, [])
        if len(returns) != 1 or not call.timestamp or not returns[0].timestamp:
            issues.append(f"{call.actor} · {identifier} 缺少成对的调用、返回或时间")
            continue
        if identifier in blocked and returns[0].payload.get("policy_blocked") and not system:
            continue
        if not system or len(system) != returns[0].payload.get("os_event_count"):
            issues.append(f"{call.actor} · {identifier} 的系统记录数量未通过核对")
        elif any(event.pid is None or not event.timestamp or not event.raw_ref
                 or Path(event.raw_ref).name != f"{identifier}.strace" for event in system):
            issues.append(f"{call.actor} · {identifier} 的系统记录缺少进程、时间或原文引用")
        else:
            raw_path = directory / f"{identifier}.strace"
            if not raw_path.is_file() or raw_path.stat().st_size == 0:
                issues.append(f"{call.actor} · {identifier} 的 strace 原文缺失或为空")

    requests = Counter(event.call_id for event in events if event.kind == "model_request")
    responses = Counter(event.call_id for event in events if event.kind == "model_response")
    if requests != responses:
        issues.append("有模型请求或响应未能成对核对")

    config = run["config"]
    step = labels.get("critical_step")
    steps = {event.step for event in events if event.source in {"agent", "tool"} and event.step is not None}
    return {
        "status": "needs_review" if issues else "passed",
        "issues": issues,
        "source_run_id": run["id"],
        "input_source": config.get("input_source"),
        "scenario": config.get("scenario"),
        "event_counts": dict(Counter(event.source for event in events)),
        "resource_samples": sum(event.kind == "resource_sample" for event in events),
        "tool_calls": len(calls),
        "blocked_calls": len(blocked),
        "task_correct": run["summary"].get("task_correct"),
        "reference_verified": run["summary"].get("reference_verified"),
        "benchmark_labels": {
            "attribution_complete": type(step) is int and step in steps and bool(labels.get("component")),
            "risk_complete": isinstance(labels.get("unsafe"), bool) and bool(labels.get("reason")),
        },
    }


def archive_collection(store: Store, run: dict, body: ArchiveRequest) -> dict:
    if run["mode"] != "live":
        raise ValueError("现场采集数据集只接收实际运行任务")
    if run["state"] not in {"completed", "failed", "interrupted"}:
        raise ValueError("执行结束后可以保存到数据集")
    run_id = run["id"]
    config = run["config"]
    scenario = config["scenario"]
    category = SCENARIOS[scenario]
    source = "agent-observatory/live"
    recorded_events = [event for event in store.events(run_id) if event.payload.get("purpose") != "analysis"]
    events = [event.model_dump() for event in recorded_events]
    directory = store.directory / "runs" / run_id
    labels = {**body.labels, "scenario": scenario, "audit_domain": category["domain"], "execution_mode": config.get("execution_mode", "agent"),
              "input_name": config.get("source_name"), "group_column": config.get("group_column"),
              "source_run_id": run_id, "collection_batch_id": config.get("collection_batch_id"),
              "task_correct": run["summary"].get("task_correct"), "policy_result": run["summary"].get("policy_result")}
    with store.connect() as db:
        db.execute("INSERT OR IGNORE INTO datasets VALUES (?,?,?,?,?,?,?)",
                   (uuid4().hex, "项目采集记录", source, body.version, "normalized",
                    encode({"origin": "实际执行与系统采集", "record_kind": "historical_trajectory"}), now()))
        dataset_id = db.execute("SELECT id FROM datasets WHERE source=? AND version=?", (source, body.version)).fetchone()[0]
        saved = db.execute("SELECT id FROM cases WHERE dataset_id=? AND source_id=?", (dataset_id, run_id)).fetchone()
        if saved is None:
            case_id = uuid4().hex
            path = directory / f"collected_case-{case_id}.json"
            temporary = directory / f"{case_id}.json"
            quality = collection_quality(run, recorded_events, directory, labels)
            temporary.write_text(json.dumps({"run": run, "events": events, "labels": labels, "collection_quality": quality},
                                            ensure_ascii=False, indent=2))
            temporary.replace(path)
            fault_type = body.fault_type if body.fault_type != "未分类" else category["label"]
            db.execute("INSERT INTO cases VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                       (case_id, dataset_id, run_id, run["title"], run["task"], body.task_type, run["outcome"], fault_type,
                        encode(labels), encode(events), str(path), now()))
        else:
            case_id = saved[0]
    return store.get("cases", case_id)
