import asyncio
import json
import sqlite3
import socket
from collections import Counter
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal
from uuid import UUID, uuid4

import httpx
import pandas as pd
from fastapi import FastAPI, File, Form, Query, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from opik.rest_api.core.api_error import ApiError as OpikApiError

from backend.config import ROOT, settings
from backend.collection import SCENARIOS, TOOLS, archive_collection, collection_quality, enqueue_batch, prepare_run
from backend.datasets import import_dataset, read_replay_source, replay_case, replay_record
from backend.execution.resources import resource_samples, summarize_resources
from backend.jobs import JobWorker
from backend.model_catalog import (
    PROVIDERS, create_custom_model, deepseek, delete_custom_model, discard_finished_credentials, model_for_run, select_model,
)
from backend.observation import dashboard_data, dashboard_trace, read_observation
from backend.schemas import ArchiveRequest, BatchRequest, CaseUpdate, CollectionBatchRequest, DatasetImport, Event, RunCreate, StageRequest
from backend.stages.registry import STAGES, algorithms
from backend.store import Store, encode, now


store = Store(settings.data_dir)
worker = JobWorker(store)


@asynccontextmanager
async def lifespan(application: FastAPI):
    store.initialize()
    with store.connect() as db:
        models = db.execute("""SELECT json_extract(r.config, '$.model_id') FROM runs r JOIN jobs j ON j.run_id=r.id
                               WHERE j.stage='execute' AND j.state='queued'""").fetchall()
    discard_finished_credentials({row[0] for row in models if row[0]})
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


@app.exception_handler(OpikApiError)
async def opik_read_failed(request: Request, error: OpikApiError):
    status = error.status_code
    if status == 404:
        return JSONResponse(status_code=404, content={"detail": "Opik 中未找到对应的追踪或项目，可重新同步后读取。"})
    return JSONResponse(status_code=502, content={"detail": f"Opik 读取失败（状态码 {status}）。"})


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


@app.get("/api/observation/dashboard")
def observation_dashboard():
    return dashboard_data()


@app.get("/api/observation/traces/{trace_id}")
def observation_trace(trace_id: UUID, page: int = Query(1, ge=1), page_size: int = Query(50, ge=1, le=50)):
    return dashboard_trace(str(trace_id), page, page_size)


@app.get("/api/models")
async def models():
    return [deepseek().public()]


@app.get("/api/collection/options")
def collection_options():
    return {"scenarios": SCENARIOS, "tools": TOOLS, "max_batch_size": 300,
            "providers": {provider: label for provider, (label, _) in PROVIDERS.items()}}


@app.post("/api/collection/batches")
def create_collection_batch(body: CollectionBatchRequest):
    return enqueue_batch(store, body)


@app.get("/api/collection/batches")
def collection_batches():
    with store.connect() as db:
        rows = db.execute("SELECT id, title, created_at FROM batches WHERE stage='execute' ORDER BY created_at DESC LIMIT 30").fetchall()
    return [dict(row) for row in rows]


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
async def upload_dataset(file: UploadFile = File(), name: str = Form(), source: str = Form(), version: str = Form(), format: str = Form(),
                        origin: Literal["公开数据", "项目自建"] = Form("项目自建")):
    destination = settings.data_dir / "imports" / f"{uuid4().hex}{Path(file.filename).suffix}"
    with destination.open("wb") as output:
        while content := await file.read(1024 * 1024):
            output.write(content)
    body = DatasetImport(name=name, source=source, version=version, format=format, path=str(destination),
                         metadata={"origin": origin})
    return await asyncio.to_thread(import_dataset, store, body)


@app.get("/api/cases")
async def cases(dataset_id: str | None = None, outcome: str | None = None, fault_type: str | None = None,
                task_type: str | None = None, search: str | None = None, limit: int = 100, offset: int = 0,
                audit_domain: Literal["security", "reliability", "task_input", "unclassified"] | None = None,
                category_field: str | None = None, category_value: str | None = None,
                dataset_origin: Literal["open", "project"] | None = None):
    return store.list_cases(dataset_id, outcome, fault_type, task_type, search, limit, offset, audit_domain,
                            category_field, category_value, dataset_origin)


@app.get("/api/datasets/{dataset_id}/categories")
def dataset_categories(dataset_id: str):
    return store.dataset_categories(dataset_id)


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
    if body.custom_model is not None and body.execution_mode != "agent":
        raise ValueError("自填 API 仅用于模型 Agent 执行")
    plan = await asyncio.to_thread(prepare_run, store, body)
    custom_id = None
    if body.custom_model:
        model = await create_custom_model(body.custom_model)
        custom_id = model.id
        plan["config"].update(model=model.name, model_id=model.id, model_provider=model.label)
    queued = None
    try:
        queued = store.enqueue_live_runs([plan])[0]
    finally:
        if queued is None:
            delete_custom_model(custom_id)
    return {**store.get("runs", queued["id"]), **queued}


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
def run_resources(run_id: str):
    run = store.get("runs", run_id)
    recorded = store.events(run_id, kind="resource_sample")
    if recorded:
        return summarize_resources([event.payload for event in recorded])
    directory = capture_directory(run)
    if directory is None:
        return summarize_resources([])
    execution = next((job for job in store.jobs(directory.name) if job["stage"] == "execute" and job["state"] == "succeeded"), None)
    if execution is None or not execution["output"].get("agentsight_database"):
        return summarize_resources([])
    database = settings.data_dir / "jobs" / execution["id"] / "agentsight.db"
    return summarize_resources(resource_samples(database))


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
        if archive.parent.parent == store.directory / "runs":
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


@app.get("/api/runs/{run_id}/collection-quality")
def capture_quality(run_id: str):
    run = store.get("runs", run_id)
    directory = capture_directory(run)
    if directory is None:
        raise KeyError("只有现场采集记录及其回放可以检查采集质量")
    source_run = store.get("runs", directory.name)
    if source_run["state"] not in {"completed", "failed", "interrupted"}:
        raise ValueError("任务结束后可以检查采集质量")
    recorded = [event for event in store.events(source_run["id"]) if event.payload.get("purpose") != "analysis"]
    case_id = run["case_id"] if run["mode"] == "replay" else store.latest_collection_case(run_id)
    labels = store.get("cases", case_id)["labels"] if case_id else {}
    return collection_quality(source_run, recorded, directory, labels)


@app.post("/api/runs/{run_id}/stages")
async def start_stage(run_id: str, body: StageRequest):
    store.get("runs", run_id)
    return worker.submit(run_id, body.stage, body.algorithm, body.params, body.input_job_id, body.evidence_scope)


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
    return store.queue_observation(run_id, manual=True)


@app.get("/api/runs/{run_id}/observation")
def observation_details(run_id: str, page: int = Query(1, ge=1), page_size: int = Query(50, ge=1, le=50)):
    return read_observation(store, run_id, page, page_size)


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
def archive_run(run_id: str, body: ArchiveRequest):
    run = store.get("runs", run_id)
    case = archive_collection(store, run, body)
    if settings.opik_url and run["config"].get("publish_observation", True):
        store.queue_observation(run_id, after_archive=True)
    return case


@app.get("/api/runs/{run_id}/comparison")
def comparison(run_id: str):
    run = store.get("runs", run_id)
    case = store.get("cases", run["case_id"]) if run["case_id"] else None
    dataset = store.get("datasets", case["dataset_id"]) if case else None
    records = store.events(run_id, kind="model_response")
    with store.connect() as db:
        sources = dict(db.execute("SELECT id, source FROM events WHERE run_id=?", (run_id,)).fetchall())
    results = []
    for job in store.jobs(run_id):
        responses = [event.payload["response"] for event in records if event.payload["job_id"] == job["id"]]
        usages = [response["usage"] for response in responses if response.get("usage") is not None]
        input_sources = Counter(sources[event_id] for event_id in job["input_event_ids"])
        algorithm = algorithms.get(job["algorithm"])
        results.append({**job, "input_sources": dict(input_sources), "model_calls": len(responses), "usage_available_calls": len(usages),
                        "total_tokens": sum(usage["total_tokens"] for usage in usages) if usages else None,
                        "comparison_spec": {
                            "dataset": dataset["name"] if dataset else run["config"].get("source_name"),
                            "dataset_version": dataset["version"] if dataset else run["config"].get("input_source", {}).get("version"),
                            "case_id": case["id"] if case else None,
                            "model": run["config"].get("model"),
                            "model_version": run["config"].get("model_id"),
                            "method": job["algorithm"],
                            "method_version": algorithm.version if algorithm else None,
                            "method_source": algorithm.source if algorithm else None,
                            "evidence_scope": job["params"].get("evidence_scope", "all"),
                            "event_count": len(job["input_event_ids"]),
                            "input_sources": dict(input_sources),
                            "label_revision": case["updated_at"] if case else None,
                            "compared_at": now(),
                        }})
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
    with store.connect() as db:
        rows = db.execute("""SELECT j.* FROM batches b JOIN json_each(b.job_ids) e
                           JOIN jobs j ON j.id=e.value WHERE b.id=? ORDER BY e.key""", (batch_id,)).fetchall()
    jobs = [store.decode(dict(row)) for row in rows]
    return {**batch, "jobs": jobs, "total": len(jobs), "succeeded": sum(job["state"] == "succeeded" for job in jobs),
            "failed": sum(job["state"] == "failed" for job in jobs),
            "interrupted": sum(job["state"] == "interrupted" for job in jobs)}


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
    if job["state"] != "running":
        raise ValueError("该任务当前未在运行")
    endpoint = model_for_run(store.get("runs", run_id)) if job["stage"] == "execute" else select_model()
    incoming = await request.json()
    body = {key: value for key, value in incoming.items() if key not in {"chat_template_kwargs", "repetition_penalty"}}
    body.update(model=endpoint.name, stream=False)
    if endpoint.provider == "deepseek":
        body["thinking"] = {"type": "disabled"}
    body.setdefault("max_tokens", settings.model_max_tokens)
    purpose = "execution" if job["stage"] == "execute" else "analysis"
    call_id = uuid4().hex
    store.add_event(run_id, Event(source="model", kind="model_request", actor=endpoint.name, call_id=call_id,
                                 content=json.dumps(body["messages"], ensure_ascii=False), timestamp=now(),
                                 payload={"request": body, "job_id": job_id, "purpose": purpose}))
    async with httpx.AsyncClient(timeout=90, trust_env=False) as client:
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
