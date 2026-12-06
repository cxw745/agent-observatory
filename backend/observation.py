import json
from collections import Counter, defaultdict, deque
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from urllib.parse import quote, urlsplit, urlunsplit
from zoneinfo import ZoneInfo

from opik import Opik
from opik.rest_api.types import ErrorInfo, TracePublic
from opik.url_helpers import get_dataset_url_by_id, get_experiment_url_by_id, get_project_url_by_id, get_project_url_by_trace_id

from backend.config import settings
from backend.store import Store, encode, now


def create_client() -> Opik:
    if not settings.opik_url:
        raise ValueError("尚未配置Opik服务地址")
    return Opik(host=settings.opik_url, project_name=settings.opik_project, workspace="default", batching=False)


def publish_run(store: Store, run_id: str) -> dict:
    publisher = ObservationPublisher(store)
    try:
        return publisher.publish_run(run_id)
    finally:
        publisher.client.end(timeout=60)


@contextmanager
def read_client():
    client = create_client()
    try:
        yield client
    finally:
        client.end(timeout=10)


def configured_project(client: Opik):
    projects = client.rest_client.projects.find_projects(name=settings.opik_project)
    project = next((entry for entry in projects.content if entry.name == settings.opik_project), None)
    if project is None:
        raise KeyError("Opik 中没有此项目")
    return project


def trace_summary(trace) -> dict:
    metadata = trace.metadata if isinstance(trace.metadata, dict) else {}
    output = trace.output if isinstance(trace.output, dict) else {}
    return {"id": trace.id, "name": trace.name, "start_time": trace.start_time, "duration_ms": trace.duration,
            "tokens": (trace.usage or {}).get("total_tokens"), "span_count": trace.span_count,
            "llm_span_count": trace.llm_span_count, "error": trace.error_info is not None,
            "run_id": metadata.get("source_run_id"), "mode": metadata.get("mode"), "outcome": output.get("outcome"),
            "latest_update": trace.last_updated_at}


def dashboard_data() -> dict:
    with read_client() as client:
        project = configured_project(client)
        traces = client.rest_client.traces.get_traces_by_project(project_id=project.id, size=30, truncate=True)
        stats = client.rest_client.traces.get_trace_stats(project_id=project.id)
        values = {item["name"]: item["value"] for item in stats.model_dump(mode="json")["stats"]}
        zone = ZoneInfo("Asia/Shanghai")
        end = datetime.now(zone)
        start = end.replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=6)
        series = client.rest_client.projects.get_project_metrics(project.id, metric_type="TRACE_COUNT", interval="HOURLY",
                                                                 interval_start=start.astimezone(timezone.utc),
                                                                 interval_end=end.astimezone(timezone.utc))
        daily = Counter()
        for result in series.results:
            for point in result.data:
                day = point.time.astimezone(zone).date()
                daily[day] += point.value
        duration = values.get("duration")
        return {"project_name": project.name, "project_url": get_project_url_by_id(settings.opik_public_url, project.id, "default"),
                "trace_count": traces.total, "total_tokens": values.get("usage_sum.total_tokens"),
                "duration_p90_ms": duration.get("p90") if isinstance(duration, dict) else None,
                "root_error_count": values.get("error_count"),
                "daily": [{"time": day.isoformat(), "value": value} for day, value in sorted(daily.items())],
                "traces": [trace_summary(trace) for trace in traces.content]}


def trace_detail(client: Opik, trace: TracePublic, page: int, page_size: int) -> dict:
    spans = client.rest_client.spans.get_spans_by_project(
        project_id=trace.project_id, trace_id=trace.id, page=page, size=page_size, truncate=False,
    )
    ordered = sorted(spans.content, key=lambda span: span.start_time)
    return {
        "raw_trace": trace.model_dump(mode="json", exclude_none=True),
        "page": page,
        "page_size": page_size,
        "total": spans.total,
        "spans": [span.model_dump(mode="json") for span in ordered],
    }


def dashboard_trace(trace_id: str, page: int, page_size: int) -> dict:
    with read_client() as client:
        project = configured_project(client)
        trace = client.get_trace_content(trace_id)
        if trace.project_id != project.id:
            raise KeyError("该追踪不在当前 Opik 项目中")
        trace_url = get_project_url_by_trace_id(trace_id, settings.opik_public_url.rstrip("/") + "/api/")
        return {"trace": trace_summary(trace), "trace_url": trace_url, **trace_detail(client, trace, page, page_size)}


def read_observation(store: Store, run_id: str, page: int, page_size: int) -> dict:
    store.get("runs", run_id)
    job = next((item for item in store.jobs(run_id) if item["stage"] == "observe" and item["state"] == "succeeded"), None)
    if job is None:
        return {"available": False, "spans": [], "total": 0}
    links = job["output"]
    with read_client() as client:
        trace = client.get_trace_content(links["trace_id"])
        if trace.metadata.get("source_run_id") != run_id:
            raise ValueError("Opik 追踪对应的执行编号与当前记录不一致")
        return {"available": True, "name": trace.name, "links": links, **trace_detail(client, trace, page, page_size)}


class ObservationPublisher:
    def __init__(self, store: Store):
        self.store = store
        self.client = create_client()
        self.destination = f"{settings.opik_url}|{settings.opik_project}"
        self.span_errors: dict[str, dict[str, str]] = {}

    def link(self, kind: str, source_id: str) -> dict:
        return self.store.observation_link(self.destination, kind, source_id)

    def update_link(self, kind: str, source_id: str, metadata: dict):
        self.store.update_observation_link(self.destination, kind, source_id, metadata)

    def publish_case(self, case_id: str) -> dict:
        case = self.store.get("cases", case_id)
        source = self.store.get("datasets", case["dataset_id"])
        dataset = self.client.get_or_create_dataset(
            name=f"{source['name']} @ {source['version']}",
            description=f"来源：{source['source']}；原始案例与平台编号分别保存。",
            project_name=settings.opik_project,
        )
        link = self.link("case", case_id)
        item = {
            "id": link["remote_id"],
            "input": {"task": case["question"], "events": [event for event in case["events"]
                                                              if event["source"] in {"agent", "tool"}]},
            "expected": case["labels"],
            "metadata": {
                "source_case_id": case_id,
                "original_case_id": case["source_id"],
                "source": source["source"],
                "source_version": source["version"],
                "task_type": case["task_type"],
                "fault_type": case["fault_type"],
                "outcome": case["outcome"],
                "updated_at": case["updated_at"],
                "source_event_counts": dict(Counter(event["source"] for event in case["events"])),
            },
        }
        if not link["metadata"]:
            dataset.insert([item], num_threads=1)
        elif link["metadata"]["revision"] != case["updated_at"]:
            dataset.update([item])
        result = {
            "dataset_id": dataset.id,
            "dataset_name": dataset.name,
            "item_id": link["remote_id"],
            "revision": case["updated_at"],
        }
        self.update_link("case", case_id, result)
        return result

    def publish_run(self, run_id: str) -> dict:
        run = self.store.get("runs", run_id)
        events = self.store.events(run_id)
        jobs = [job for job in self.store.jobs(run_id) if job["stage"] != "observe"]
        case = self.publish_case(run["case_id"]) if run["case_id"] else None
        collection_case_id = self.store.latest_collection_case(run_id) if run["mode"] == "live" else None
        collection_case = self.publish_case(collection_case_id) if collection_case_id else None
        trace_id = self.link("run", run_id)["remote_id"]
        source_counts = dict(Counter(event.source for event in events))
        recorded_times = [run["created_at"], run["updated_at"]]
        recorded_times.extend(event.timestamp for event in events if event.timestamp)
        recorded_times.extend(job["finished_at"] for job in jobs if job["finished_at"])
        timestamps = [datetime.fromisoformat(value) for value in recorded_times]
        start_time = min(timestamps)
        end_time = max(timestamps)
        history = [event.model_dump() for event in events if event.source in {"agent", "tool"}]
        evidence_url = f"{settings.public_url}/#page=workspace&run={run_id}"
        trace_data = {
            "name": run["title"],
            "end_time": end_time,
            "input": {"task": run["task"], "recorded_execution_events": history},
            "output": {"outcome": run["outcome"], "summary": run["summary"]},
            "metadata": {
                "source_run_id": run_id,
                "mode": run["mode"],
                "source_counts": source_counts,
                "evidence_url": evidence_url,
                "imported_at": now(),
                "duration_basis": "原始记录及后续分析的时间范围；单项耗时查看对应处理任务",
                "history_timing": "原始事件没有时间时，仅按记录中的步骤顺序展示",
            },
            "tags": [run["mode"], run["outcome"]],
        }
        self.client.trace(id=trace_id, start_time=start_time, **trace_data)
        job_spans = self.publish_jobs(trace_id, jobs)
        execution_span = next((job_spans[job["id"]] for job in jobs
                               if job["stage"] == "execute" and job["id"] in job_spans), None)
        tool_count = self.publish_tools(trace_id, events, execution_span, run["mode"])
        model_count = self.publish_models(trace_id, events, job_spans)
        model_by_job = {event.payload["job_id"]: event.actor for event in events if event.kind == "model_request"}
        experiment_ids = self.publish_experiments(run, jobs, case, model_by_job) if case else []
        if not self.client.flush(timeout=60):
            raise TimeoutError("Opik记录发送未在60秒内完成")
        for span_id, error in self.span_errors.items():
            self.client.rest_client.spans.update_span(id=span_id, trace_id=trace_id, project_name=settings.opik_project,
                                                      error_info=ErrorInfo(**error))
        self.client.rest_client.traces.update_trace(id=trace_id, project_name=settings.opik_project, **trace_data)
        remote = self.client.get_trace_content(trace_id)
        if remote.metadata["source_run_id"] != run_id:
            raise ValueError("Opik读回的执行编号与原始记录不一致")
        spans = self.client.rest_client.spans.get_spans_by_project(project_id=remote.project_id, trace_id=trace_id, size=1)
        expected_spans = len(job_spans) + tool_count + model_count
        if spans.total != expected_spans:
            raise ValueError(f"Opik 读回 {spans.total} 条调用，本次同步预期 {expected_spans} 条")
        workspace = self.client.rest_client.check.get_workspace_name().workspace_name
        base_url = settings.opik_public_url
        dataset_url = get_dataset_url_by_id(base_url, workspace, remote.project_id, case["dataset_id"]) if case else None
        collection_dataset_url = (
            get_dataset_url_by_id(base_url, workspace, remote.project_id, collection_case["dataset_id"]) if collection_case else None
        )
        experiment_url = None
        if experiment_ids:
            comparison = urlsplit(get_experiment_url_by_id(case["dataset_id"], experiment_ids[0], base_url, workspace))
            selection = quote(json.dumps(experiment_ids, separators=(",", ":")))
            experiment_url = urlunsplit(comparison._replace(query=f"experiments={selection}"))
        result = {
            "trace_id": trace_id,
            "project_url": get_project_url_by_id(settings.opik_public_url, remote.project_id, workspace),
            "trace_url": get_project_url_by_trace_id(trace_id, settings.opik_public_url.rstrip("/") + "/api/"),
            "dataset_url": dataset_url,
            "collection_dataset_url": collection_dataset_url,
            "experiment_url": experiment_url,
            "evidence_url": evidence_url,
            "source_counts": source_counts,
            "job_spans": len(job_spans),
            "tool_spans": tool_count,
            "model_spans": model_count,
            "experiments": len(experiment_ids),
            "case": case,
            "collection_case": collection_case,
            "verified_at": now(),
        }
        self.update_link("run", run_id, result)
        return result

    def publish_jobs(self, trace_id: str, jobs: list[dict]) -> dict[str, str]:
        identifiers = {}
        for job in jobs:
            if job["state"] not in {"succeeded", "failed"}:
                continue
            identifier = self.link("job", job["id"])["remote_id"]
            identifiers[job["id"]] = identifier
            error = job["error"]
            error_info = {"exception_type": "JobExecutionError", "message": error.strip().splitlines()[-1],
                          "traceback": error} if error else None
            if error_info:
                self.span_errors[identifier] = error_info
            self.client.span(
                id=identifier,
                trace_id=trace_id,
                name=f"{job['stage']} / {job['algorithm']}",
                start_time=datetime.fromisoformat(job["started_at"]),
                end_time=datetime.fromisoformat(job["finished_at"]),
                input={"params": job["params"], "event_ids": job["input_event_ids"]},
                output={
                    "result": {key: value for key, value in (job["output"] or {}).items()
                               if isinstance(value, (str, int, float, bool)) or value is None
                               or key in {"evaluation", "evidence_ids", "agentsight_event_counts"}},
                    "error": error,
                    "full_result_url": f"{settings.public_url}/api/jobs/{job['id']}",
                },
                metadata={"source_job_id": job["id"], "state": job["state"], "elapsed_seconds": job["elapsed_seconds"]},
                error_info=error_info,
            )
        return identifiers

    def publish_tools(self, trace_id: str, events: list, execution_span: str | None, mode: str) -> int:
        calls = {event.call_id: event for event in events
                 if event.source == "tool" and event.kind == "tool_call" and event.call_id and event.timestamp}
        results = {event.call_id: event for event in events
                   if event.source == "tool" and event.kind == "tool_result" and event.call_id and event.timestamp}
        os_events = defaultdict(list)
        for event in events:
            if event.source == "os":
                os_events[event.call_id].append(event)
        for call_id, call in calls.items():
            result = results.get(call_id)
            related = os_events[call_id]
            errors = [event for event in related if event.payload.get("errno")]
            identifier = self.link("tool", f"{trace_id}:{call_id}" if mode == "replay" else call_id)["remote_id"]
            error_info = None
            if result and result.payload["return_code"] != 0:
                blocked = result.payload.get("policy_blocked", False)
                error_info = {"exception_type": "PolicyBlocked" if blocked else "ProcessExitError",
                              "message": "工作台规则阻止调用" if blocked else f"退出码：{result.payload['return_code']}",
                              "traceback": result.payload["stderr"]}
                self.span_errors[identifier] = error_info
            self.client.span(
                id=identifier,
                trace_id=trace_id,
                parent_span_id=execution_span,
                name=call.actor,
                type="tool",
                start_time=datetime.fromisoformat(call.timestamp),
                end_time=datetime.fromisoformat(result.timestamp) if result else None,
                input={"arguments": json.loads(call.content)},
                output=result.payload if result else None,
                metadata={
                    "call_id": call_id,
                    "step": call.step,
                    "os_event_count": len(related),
                    "os_error_count": len(errors),
                    "error_event_ids": [event.event_id for event in errors],
                    "raw_ref": result.raw_ref if result else call.raw_ref,
                },
                error_info=error_info,
            )
        return len(calls)

    def publish_models(self, trace_id: str, events: list, job_spans: dict) -> int:
        requests = defaultdict(deque)
        count = 0
        for event in events:
            if event.source != "model":
                continue
            job_id = event.payload["job_id"]
            request_key = event.call_id or job_id
            if event.kind == "model_request":
                requests[request_key].append(event)
            elif event.kind == "model_response":
                request = requests[request_key].popleft()
                body = request.payload["request"]
                response = event.payload["response"]
                self.client.span(
                    id=self.link("model", request.event_id)["remote_id"],
                    trace_id=trace_id,
                    parent_span_id=job_spans.get(job_id),
                    name=f"model / {request.actor}",
                    type="llm",
                    start_time=datetime.fromisoformat(request.timestamp),
                    end_time=datetime.fromisoformat(event.timestamp),
                    input={"messages": body["messages"]},
                    output=response,
                    model=body["model"],
                    usage=response.get("usage"),
                    metadata={"source_event_id": request.event_id, "purpose": request.payload["purpose"],
                              "source_job_id": job_id, "pairing_basis": "call_id" if event.call_id else "record_order"},
                )
                count += 1
        return count

    def publish_experiments(self, run: dict, jobs: list[dict], case: dict, model_by_job: dict[str, str]) -> list[str]:
        experiment_ids = []
        for job in jobs:
            if job["state"] != "succeeded" or job["stage"] not in {"diagnose", "risk"}:
                continue
            published = self.link("experiment_result", job["id"])
            if published["metadata"]:
                experiment_ids.append(published["metadata"]["experiment_id"])
                continue
            evaluation = job["output"].get("evaluation", {})
            model_name = model_by_job.get(job["id"], "rules")
            scores = [{"name": key, "value": float(evaluation[key]), "source": "sdk"}
                      for key in ["step_correct", "component_correct", "step_within_one", "correct"]
                      if key in evaluation]
            source_key = encode({"dataset": case["dataset_id"], "algorithm": job["algorithm"],
                                 "algorithm_version": job["output"].get("source", "未记录"),
                                 "input_scope": job["output"].get("input_scope", "原始事件"),
                                 "model": model_name, "params": job["params"]})
            experiment_id = self.link("experiment", source_key)["remote_id"]
            item = {
                "dataset_item_id": case["item_id"],
                "trace": {
                    "id": published["remote_id"],
                    "name": job["algorithm"],
                    "start_time": job["started_at"],
                    "end_time": job["finished_at"],
                    "input": {"task": run["task"]},
                    "output": job["output"],
                    "metadata": {"source_job_id": job["id"], "source_run_id": run["id"], "algorithm": job["algorithm"]},
                },
                "feedback_scores": scores,
            }
            self.client.rest_client.experiments.experiment_items_bulk(
                experiment_id=experiment_id,
                experiment_name=f"{job['algorithm']} / {model_name}",
                dataset_name=case["dataset_name"],
                project_name=settings.opik_project,
                items=[item],
            )
            self.update_link("experiment_result", job["id"], {"experiment_id": experiment_id, "published_at": now()})
            experiment_ids.append(experiment_id)
        return list(dict.fromkeys(experiment_ids))
