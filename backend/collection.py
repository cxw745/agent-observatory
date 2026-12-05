import json
from pathlib import Path
from uuid import uuid4

import pandas as pd

from backend.model_catalog import select_model
from backend.schemas import ArchiveRequest, CollectionBatchRequest, RunCreate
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
    if body.case_id:
        case = store.get("cases", body.case_id)
        dataset = store.get("datasets", case["dataset_id"])
        if dataset["format"] != "csv":
            raise ValueError("现场统计任务需要 CSV 数据集")
        source_path = Path(case["raw_path"])
        source_name = dataset["name"]
    if body.group_column not in pd.read_csv(source_path, nrows=0).columns:
        raise ValueError(f"CSV 中没有分组字段：{body.group_column}")
    model = select_model(body.model_id) if body.execution_mode == "agent" and body.custom_model is None else None
    return {"case_id": body.case_id, "title": body.title, "task": body.task,
            "config": {"scenario": body.scenario, "scenario_label": SCENARIOS[body.scenario]["label"],
                       "model": model.name if model else "固定步骤", "model_provider": model.label if model else None,
                       "model_id": model.id if model else None, "agent_strategy": body.agent_strategy,
                       "execution_mode": body.execution_mode, "steps": body.steps, "archive_version": body.archive_version,
                       "source_path": str(source_path), "source_name": source_name, "group_column": body.group_column}}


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
    events = [event.model_dump() for event in store.events(run_id) if event.payload.get("purpose") != "analysis"]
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
            directory = store.directory / "runs" / run_id
            path = directory / "collected_case.json"
            temporary = directory / f"{case_id}.json"
            temporary.write_text(json.dumps({"run": run, "events": events, "labels": labels}, ensure_ascii=False, indent=2))
            temporary.replace(path)
            fault_type = body.fault_type if body.fault_type != "未分类" else category["label"]
            db.execute("INSERT INTO cases VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                       (case_id, dataset_id, run_id, run["title"], run["task"], body.task_type, run["outcome"], fault_type,
                        encode(labels), encode(events), str(path), now()))
        else:
            case_id = saved[0]
    return store.get("cases", case_id)
