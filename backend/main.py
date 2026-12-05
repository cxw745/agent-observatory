import asyncio
import json
import sqlite3
import socket
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal
from uuid import UUID, uuid4

import httpx
import pandas as pd
from fastapi import FastAPI, File, Form, Query, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles

from backend.config import ROOT, settings
from backend.datasets import import_dataset, read_replay_source, replay_case, replay_record
from backend.jobs import JobWorker
from backend.model_catalog import deepseek, model_for_run, select_model
from backend.schemas import ArchiveRequest, BatchRequest, CaseUpdate, DatasetImport, Event, RunCreate, StageRequest
from backend.stages.registry import STAGES, algorithms
from backend.store import Store, encode, now


store = Store(settings.data_dir)
worker = JobWorker(store)


@asynccontextmanager
async def lifespan(application: FastAPI):
    store.initialize()
    for name in ["temporary", "matplotlib"]:
        (settings.data_dir / name).mkdir(exist_ok=True)
    task = asyncio.create_task(worker.work())
    yield
    worker.stopping.set()
    await task


app = FastAPI(title="Agent执行观测与诊断平台", lifespan=lifespan)


@app.exception_handler(KeyError)
async def not_found(request: Request, error: KeyError):
    return JSONResponse(status_code=404, content={"detail": str(error)})


@app.exception_handler(ValueError)
async def invalid_request(request: Request, error: ValueError):
    return JSONResponse(status_code=422, content={"detail": str(error)})


@app.exception_handler(sqlite3.IntegrityError)
async def conflicting_record(request: Request, error: sqlite3.IntegrityError):
    return JSONResponse(status_code=409, content={"detail": str(error)})


@app.get("/api/health")
async def health():
    model = deepseek()
    return {"status": "ok", "host": socket.gethostname(), "model": model.name if model.configured else "DeepSeek 待配置",
            "model_configured": model.configured, "database": str(store.database),
            "collector": "agentsight+strace" if settings.agentsight_binary else "strace",
            "algorithms": len(algorithms),
            "observation": {"enabled": bool(settings.opik_url), "url": settings.opik_public_url,
                            "project": settings.opik_project}}


@app.get("/api/overview")
async def overview():
    return store.overview()


@app.get("/api/models")
async def models():
    return [deepseek().public()]


@app.get("/api/algorithms")
async def list_algorithms():
    return {"stages": STAGES, "algorithms": [algorithm.public() for algorithm in algorithms.values()]}


@app.get("/api/datasets")
async def datasets():
    return store.list_datasets()


@app.post("/api/datasets/import")
async def create_dataset(body: DatasetImport):
    return await asyncio.to_thread(import_dataset, store, body)


@app.post("/api/datasets/upload")
async def upload_dataset(file: UploadFile = File(), name: str = Form(), source: str = Form(), version: str = Form(), format: str = Form()):
    destination = settings.data_dir / "imports" / f"{uuid4().hex}{Path(file.filename).suffix}"
    with destination.open("wb") as output:
        while content := await file.read(1024 * 1024):
            output.write(content)
    body = DatasetImport(name=name, source=source, version=version, format=format, path=str(destination))
    return await asyncio.to_thread(import_dataset, store, body)


@app.get("/api/cases")
async def cases(dataset_id: str | None = None, outcome: str | None = None, fault_type: str | None = None,
                task_type: str | None = None, search: str | None = None, limit: int = 100, offset: int = 0,
                audit_domain: Literal["security", "reliability", "task_input", "unclassified"] | None = None):
    return store.list_cases(dataset_id, outcome, fault_type, task_type, search, limit, offset, audit_domain)


@app.get("/api/cases/{case_id}")
async def get_case(case_id: str):
    return store.get("cases", case_id)


@app.put("/api/cases/{case_id}")
async def update_case(case_id: str, body: CaseUpdate):
    return store.revise_case(case_id, body.model_dump())


@app.get("/api/cases/{case_id}/revisions")
async def label_revisions(case_id: str):
    with store.connect() as db:
        rows = db.execute("SELECT * FROM label_revisions WHERE case_id=? ORDER BY created_at", (case_id,)).fetchall()
    return [dict(row) for row in rows]


@app.post("/api/runs")
async def create_run(body: RunCreate):
    if body.mode == "replay":
        if body.case_id is None:
            raise ValueError("案例回放需要选择案例")
        return await asyncio.to_thread(replay_case, store, body.case_id)
    if body.agent_strategy != "single":
        raise ValueError("当前 DeepSeek 现场执行支持单 Agent")
    source_path = settings.data_dir / "imports/iris.csv"
    source_name = "UCI Iris"
    if body.case_id:
        case = store.get("cases", body.case_id)
        dataset = store.get("datasets", case["dataset_id"])
        if dataset["format"] != "csv":
            raise ValueError("现场统计任务需要CSV数据集")
        source_path = Path(case["raw_path"])
        source_name = dataset["name"]
    if body.group_column not in pd.read_csv(source_path, nrows=0).columns:
        raise ValueError(f"CSV中没有分组字段：{body.group_column}")
    model = select_model(body.model_id)
    run = store.add_run(body.title, body.mode, body.task,
                        {"scenario": body.scenario, "model": model.name, "model_id": model.id, "source_path": str(source_path),
                         "agent_strategy": body.agent_strategy,
                         "source_name": source_name, "group_column": body.group_column}, body.case_id)
    job = store.create_job(run["id"], "execute", body.agent_strategy, {}, [])
    return {**run, "execution_job_id": job["id"]}


@app.get("/api/runs")
async def runs():
    return store.list_runs()


@app.get("/api/runs/{run_id}")
async def get_run(run_id: str, compact: bool = False):
    jobs = store.jobs(run_id)
    if compact:
        for job in jobs:
            job["input_event_count"] = len(job.pop("input_event_ids"))
            if job["output"] is None:
                continue
            output = job["output"]
            if "event_ids" in output:
                output["event_count"] = len(output.pop("event_ids"))
            if "graph" in output:
                graph = output["graph"]
                nodes = [node for node in graph["nodes"] if node["type"] in {"run", "call", "process"}][:60]
                visible = {node["id"] for node in nodes}
                output["graph"] = {"nodes": nodes, "edges": [edge for edge in graph["edges"]
                                                             if edge["source"] in visible and edge["target"] in visible]}
            if "findings" in output:
                output.pop("findings")
    return {**store.get("runs", run_id), "jobs": jobs}


@app.get("/api/runs/{run_id}/resources")
async def run_resources(run_id: str):
    store.get("runs", run_id)
    execution = next((job for job in store.jobs(run_id) if job["stage"] == "execute" and job["state"] == "succeeded"), None)
    if execution is None or not execution["output"].get("agentsight_database"):
        return {"available": False, "sample_count": 0, "processes": []}
    database = settings.data_dir / "jobs" / execution["id"] / "agentsight.db"
    connection = sqlite3.connect(f"{database.as_uri()}?mode=ro", uri=True)
    try:
        rows = connection.execute("""SELECT pid, comm, MAX(rss_mb), COUNT(rss_mb)
            FROM resource_samples WHERE rss_mb IS NOT NULL GROUP BY pid, comm
            ORDER BY MAX(rss_mb) DESC, pid, comm""").fetchall()
    finally:
        connection.close()
    processes = [{"pid": pid, "command": command, "peak_rss_mb": peak, "sample_count": count}
                 for pid, command, peak, count in rows]
    return {"available": bool(processes), "sample_count": sum(row["sample_count"] for row in processes),
            "processes": processes}


@app.get("/api/runs/{run_id}/artifacts/report.csv")
async def report_artifact(run_id: str):
    run = store.get("runs", run_id)
    path = settings.data_dir / "runs" / run_id / "report.csv"
    if not run["summary"].get("report_created") or not path.is_file():
        raise KeyError("本次执行没有生成统计报告")
    return FileResponse(path, filename="report.csv", media_type="text/csv")


@app.get("/api/runs/{run_id}/events")
def events(run_id: str, source: str | None = None, limit: int = Query(200, ge=1, le=1000),
           offset: int = Query(0, ge=0), call_id: str | None = None):
    store.get("runs", run_id)
    return store.event_page(run_id, source, limit, offset, call_id)


def capture_directory(run: dict) -> Path | None:
    if run["mode"] == "live":
        return store.directory / "runs" / run["id"]
    if run["config"].get("source") == "agent-observatory/live":
        case = store.get("cases", run["case_id"])
        archive = Path(case["raw_path"])
        if archive.parent.parent == store.directory / "runs" and archive.name == "collected_case.json":
            return archive.parent
    return None


@app.get("/api/runs/{run_id}/system-evidence")
def system_evidence(run_id: str):
    run = store.get("runs", run_id)
    evidence = store.system_evidence(run_id)
    directory = capture_directory(run)
    for capture in evidence["captures"]:
        call_id = capture["call_id"]
        if directory and call_id and (directory / f"{call_id}.strace").is_file():
            capture["download_url"] = f"/api/runs/{run_id}/system-evidence/{call_id}/raw"
    return {"mode": run["mode"], **evidence}


@app.get("/api/runs/{run_id}/system-evidence/{call_id}/raw")
def raw_system_evidence(run_id: str, call_id: UUID):
    run = store.get("runs", run_id)
    directory = capture_directory(run)
    if directory is None or not store.event_page(run_id, "os", 1, 0, call_id.hex)["total"]:
        raise KeyError("本次执行没有该调用的系统原文")
    path = directory / f"{call_id.hex}.strace"
    if not path.is_file():
        raise KeyError("该调用的系统原文未归档")
    return FileResponse(path, filename=path.name, media_type="text/plain")


@app.post("/api/runs/{run_id}/stages")
async def start_stage(run_id: str, body: StageRequest):
    store.get("runs", run_id)
    return worker.submit(run_id, body.stage, body.algorithm, body.params, body.input_job_id)


@app.post("/api/runs/{run_id}/pipeline")
async def start_pipeline(run_id: str):
    run = store.get("runs", run_id)
    select_model()
    case = store.get("cases", run["case_id"]) if run["case_id"] else None
    safety_case = case is not None and "unsafe" in case["labels"]
    methods = [("prepare", "normalize_filter"), ("associate", "identity_graph"), ("risk", "system_rules"),
               ("retrieve", "fts5_bm25"), ("diagnose", "who_all"), ("respond", "manual_review")]
    if safety_case:
        methods = [("prepare", "normalize_filter"), ("associate", "identity_graph"), ("risk", "rjudge_two_pass"),
                   ("retrieve", "fts5_bm25"), ("diagnose", "agentrx"), ("respond", "manual_review")]
    return [worker.submit(run_id, stage, algorithm, {}) for stage, algorithm in methods]


@app.get("/api/jobs")
async def jobs():
    return store.jobs()


@app.post("/api/runs/{run_id}/observation")
async def publish_observation(run_id: str):
    store.get("runs", run_id)
    if not settings.opik_url:
        raise ValueError("尚未配置Opik服务地址")
    pending = [job for job in store.jobs(run_id)
               if job["stage"] == "observe" and job["state"] in {"queued", "running"}]
    if pending:
        return pending[0]
    return store.create_job(run_id, "observe", "opik_publish", {}, [])


@app.get("/api/jobs/{job_id}")
async def get_job(job_id: str):
    return store.get("jobs", job_id)


@app.get("/api/runs/{run_id}/export")
def export_run(run_id: str):
    run = store.get("runs", run_id)
    case = store.get("cases", run["case_id"]) if run["case_id"] else None
    exported = {"run": run, "events": [event.model_dump() for event in store.events(run_id)],
                "jobs": store.jobs(run_id), "labels": case["labels"] if case else None,
                "algorithms": [algorithm.public() for algorithm in algorithms.values()]}
    return Response(json.dumps(exported, ensure_ascii=False, indent=2), media_type="application/json",
                    headers={"Content-Disposition": f'attachment; filename="agent-run-{run_id[:8]}.json"'})


@app.post("/api/runs/{run_id}/archive")
async def archive_run(run_id: str, body: ArchiveRequest):
    run = store.get("runs", run_id)
    if run["mode"] != "live":
        raise ValueError("现场采集数据集只接收实际运行任务")
    if run["state"] not in {"completed", "failed", "interrupted"}:
        raise ValueError("执行结束后可以保存到数据集")
    version = body.version
    with store.connect() as db:
        existing = db.execute("SELECT id FROM datasets WHERE source=? AND version=?", ("agent-observatory/live", version)).fetchone()
        dataset_id = existing[0] if existing else uuid4().hex
        if existing is None:
            db.execute("INSERT INTO datasets VALUES (?,?,?,?,?,?,?)", (dataset_id, "项目采集记录", "agent-observatory/live", version,
                                                                      "normalized", encode({"origin": "实际执行与系统采集"}), now()))
        case_id = uuid4().hex
        records = [event.model_dump() for event in store.events(run_id) if event.payload.get("purpose") != "analysis"]
        path = store.directory / "runs" / run_id / "collected_case.json"
        path.write_text(json.dumps({"run": run, "events": records}, ensure_ascii=False, indent=2))
        db.execute("INSERT INTO cases VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                   (case_id, dataset_id, run_id, run["title"], run["task"], body.task_type, run["outcome"], body.fault_type,
                    encode(body.labels), encode(records), str(path), now()))
    return store.get("cases", case_id)


@app.get("/api/runs/{run_id}/comparison")
def comparison(run_id: str):
    store.get("runs", run_id)
    records = store.events(run_id, kind="model_response")
    results = []
    for job in store.jobs(run_id):
        responses = [event.payload["response"] for event in records if event.payload["job_id"] == job["id"]]
        usages = [response["usage"] for response in responses if response.get("usage") is not None]
        results.append({**job, "model_calls": len(responses), "usage_available_calls": len(usages),
                        "total_tokens": sum(usage["total_tokens"] for usage in usages) if usages else None})
    return results


@app.post("/api/batches")
async def create_batch(body: BatchRequest):
    algorithm = algorithms[body.algorithm]
    if algorithm.stage != body.stage:
        raise ValueError("所选方法与处理环节不一致")
    algorithm.parameter_model.model_validate({**algorithm.parameters, **body.params})
    if algorithm.needs_model:
        select_model()
    sources = [read_replay_source(store, case_id) for case_id in body.case_ids]
    jobs = []
    for case, dataset in sources:
        run = replay_record(store, case, dataset)
        jobs.append(worker.submit(run["id"], body.stage, body.algorithm, body.params))
    batch_id = uuid4().hex
    with store.connect() as db:
        db.execute("INSERT INTO batches VALUES (?,?,?,?,?,?,?)", (batch_id, body.title, body.stage, body.algorithm,
                                                                encode(body.params), encode([job["id"] for job in jobs]), now()))
    return {**store.get("batches", batch_id), "jobs": jobs}


@app.get("/api/batches/{batch_id}")
async def get_batch(batch_id: str):
    batch = store.get("batches", batch_id)
    jobs = [store.get("jobs", job_id) for job_id in batch["job_ids"]]
    return {**batch, "jobs": jobs, "total": len(jobs), "succeeded": sum(job["state"] == "succeeded" for job in jobs),
            "failed": sum(job["state"] == "failed" for job in jobs)}


@app.get("/api/runs/{run_id}/report")
def report(run_id: str):
    run = store.get("runs", run_id)
    lines = [f"# {run['title']}", "", f"执行编号：{run_id}", f"运行方式：{run['mode']}",
             f"任务结果：{run['outcome']}", "", "## 用户任务", "", run["task"], "", "## 各环节结果", ""]
    for job in reversed(store.jobs(run_id)):
        lines.extend([f"### {STAGES.get(job['stage'], '任务执行')} · {job['algorithm']}", "",
                      f"状态：{job['state']}；耗时：{job['elapsed_seconds']}秒", "",
                      "```json", json.dumps(job["output"], ensure_ascii=False, indent=2) if job["output"] else job["error"] or "尚未完成", "```", ""])
    return Response("\n".join(lines), media_type="text/markdown",
                    headers={"Content-Disposition": f'attachment; filename="agent-report-{run_id[:8]}.md"'})


@app.get("/api/reference/table/{run_id}")
def reference_data(run_id: str):
    configuration = store.get("runs", run_id)["config"]
    frame = pd.read_csv(configuration["source_path"])
    groups = frame.groupby(configuration["group_column"], dropna=False).size().reset_index(name="count")
    return {"source": configuration["source_name"], "rows": len(frame),
            "groups": json.loads(groups.to_json(orient="records", double_precision=15))}


@app.post("/api/model/{run_id}/{job_id}/v1/chat/completions")
async def model_gateway(run_id: str, job_id: str, request: Request):
    job = store.get("jobs", job_id)
    if job["run_id"] != run_id:
        raise ValueError("模型调用与任务编号不一致")
    endpoint = model_for_run(store.get("runs", run_id)) if job["stage"] == "execute" else select_model()
    incoming = await request.json()
    body = {key: value for key, value in incoming.items() if key not in {"chat_template_kwargs", "repetition_penalty"}}
    body.update(model=endpoint.name, stream=False, thinking={"type": "disabled"})
    body.setdefault("max_tokens", settings.model_max_tokens)
    purpose = "execution" if job["stage"] == "execute" else "analysis"
    call_id = uuid4().hex
    store.add_event(run_id, Event(source="model", kind="model_request", actor=endpoint.name, call_id=call_id,
                                 content=json.dumps(body["messages"], ensure_ascii=False), timestamp=now(),
                                 payload={"request": body, "job_id": job_id, "purpose": purpose}))
    async with httpx.AsyncClient(timeout=None, trust_env=False) as client:
        upstream = await client.post(f"{endpoint.url.rstrip('/')}/chat/completions", json=body,
                                     headers={"Authorization": f"Bearer {endpoint.api_key}"})
    result = upstream.json()
    store.add_event(run_id, Event(source="model", kind="model_response", actor=endpoint.name, call_id=call_id,
                                 content=json.dumps(result, ensure_ascii=False), timestamp=now(),
                                 payload={"response": result, "job_id": job_id, "http_status": upstream.status_code, "purpose": purpose}))
    return JSONResponse(status_code=upstream.status_code, content=result)


frontend = ROOT / "frontend/dist"
if frontend.exists():
    app.mount("/", StaticFiles(directory=frontend, html=True), name="frontend")
