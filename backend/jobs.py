import asyncio
import json
import time
import traceback

from backend.config import settings
from backend.collection import archive_collection
from backend.execution.capture import run_live
from backend.model_catalog import delete_custom_model, select_model
from backend.observation import publish_run
from backend.schemas import ArchiveRequest
from backend.stages import models, processing, response
from backend.stages.registry import Context, algorithms
from backend.store import Store, now


class JobWorker:
    def __init__(self, store: Store):
        self.store = store
        self.stopping = asyncio.Event()

    async def work(self):
        while not self.stopping.is_set():
            job = self.store.next_job()
            if job is None:
                await asyncio.sleep(0.3)
                continue
            await self.execute(job)

    async def execute(self, job: dict):
        started = time.monotonic()
        directory = self.store.directory / "jobs" / job["id"]
        directory.mkdir()
        run = self.store.get("runs", job["run_id"])
        try:
            events_by_id = {event.event_id: event for event in self.store.events(job["run_id"])}
            events = [events_by_id[event_id] for event_id in job["input_event_ids"]]
            context = Context(self.store, run, job, events, directory,
                              f"{settings.gateway_base_url}/api/model/{job['run_id']}/{job['id']}/v1")
            (directory / "job_input.json").write_text(json.dumps({"stage": job["stage"], "algorithm": job["algorithm"],
                                                                  "params": job["params"], "event_ids": job["input_event_ids"]}, ensure_ascii=False, indent=2))
            if job["stage"] == "observe":
                output = await asyncio.to_thread(publish_run, self.store, job["run_id"])
            elif job["stage"] == "execute":
                output = await run_live(context, job["params"])
                version = run["config"].get("archive_version")
                if version:
                    request = ArchiveRequest(version=version, task_type="表格工具采集", fault_type="未分类")
                    completed_run = self.store.get("runs", run["id"])
                    archived = await asyncio.to_thread(archive_collection, self.store, completed_run, request)
                    output["archive_case_id"] = archived["id"]
                    output["archive_dataset_id"] = archived["dataset_id"]
            else:
                output = await algorithms[job["algorithm"]].execute(context, job["params"])
            if job["stage"] not in {"execute", "observe"}:
                case = self.store.get("cases", run["case_id"]) if run["case_id"] else None
                dataset = self.store.get("datasets", case["dataset_id"]) if case else None
                algorithm = algorithms[job["algorithm"]]
                output["comparison_spec"] = {
                    "dataset": dataset["name"] if dataset else run["config"].get("source_name"),
                    "dataset_version": dataset["version"] if dataset else run["config"].get("input_source", {}).get("version"),
                    "case_id": case["id"] if case else None,
                    "model": run["config"].get("model"),
                    "model_version": run["config"].get("model_id"),
                    "method": algorithm.id,
                    "method_version": algorithm.version,
                    "method_source": algorithm.source,
                    "event_count": len(job["input_event_ids"]),
                    "input_event_ids": job["input_event_ids"],
                    "compared_at": now(),
                }
            (directory / "job_output.json").write_text(json.dumps(output, ensure_ascii=False, indent=2))
            self.store.finish_job(job["id"], output, None, time.monotonic() - started)
        except Exception:
            error = traceback.format_exc()
            (directory / "error.txt").write_text(error)
            self.store.finish_job(job["id"], None, error, time.monotonic() - started)
            if job["stage"] == "execute" and self.store.get("runs", job["run_id"])["state"] != "completed":
                self.store.update_run(job["run_id"], "failed", "unknown", {"error": error})
        finally:
            if job["stage"] == "execute":
                delete_custom_model(run["config"].get("model_id"))
        if settings.opik_url and job["stage"] != "observe" and run["config"].get("publish_observation", True):
            self.store.queue_observation(job["run_id"])

    def submit(self, run_id: str, stage: str, algorithm_id: str, params: dict, input_job_id=None, evidence_scope="all"):
        algorithm = algorithms[algorithm_id]
        if algorithm.stage != stage:
            raise ValueError("所选方法与处理环节不一致")
        defaults = algorithm.parameters
        events = self.store.events(run_id)
        event_ids = [event.event_id for event in events if event.payload.get("purpose") != "analysis"
                     and (evidence_scope == "all" or event.source in {"agent", "model", "tool"})]
        if input_job_id:
            previous = self.store.get("jobs", input_job_id)
            if previous["run_id"] != run_id or previous["state"] != "succeeded":
                raise ValueError("输入结果必须来自同一次执行中的已完成环节")
            eligible = set(event_ids)
            event_ids = [event_id for event_id in previous["output"]["event_ids"] if event_id in eligible]
        validated = algorithm.parameter_model.model_validate({**defaults, **params}).model_dump()
        if algorithm.needs_model:
            select_model()
        return self.store.create_job(run_id, stage, algorithm_id, validated, event_ids)
