import asyncio
import json
import time
import traceback

from backend.config import settings
from backend.execution.capture import run_live
from backend.model_catalog import select_model
from backend.observation import publish_run
from backend.stages import models, processing, response
from backend.stages.registry import Context, algorithms
from backend.store import Store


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
        try:
            events_by_id = {event.event_id: event for event in self.store.events(job["run_id"])}
            events = [events_by_id[event_id] for event_id in job["input_event_ids"]]
            context = Context(self.store, self.store.get("runs", job["run_id"]), job, events, directory,
                              f"{settings.gateway_base_url}/api/model/{job['run_id']}/{job['id']}/v1")
            (directory / "job_input.json").write_text(json.dumps({"stage": job["stage"], "algorithm": job["algorithm"],
                                                                  "params": job["params"], "event_ids": job["input_event_ids"]}, ensure_ascii=False, indent=2))
            if job["stage"] == "observe":
                output = await asyncio.to_thread(publish_run, self.store, job["run_id"])
            elif job["stage"] == "execute":
                output = await run_live(context, job["params"])
            else:
                output = await algorithms[job["algorithm"]].execute(context, job["params"])
            (directory / "job_output.json").write_text(json.dumps(output, ensure_ascii=False, indent=2))
            self.store.finish_job(job["id"], output, None, time.monotonic() - started)
            if settings.opik_url and job["stage"] != "observe":
                self.store.queue_observation(job["run_id"])
        except Exception:
            error = traceback.format_exc()
            (directory / "error.txt").write_text(error)
            self.store.finish_job(job["id"], None, error, time.monotonic() - started)
            if job["stage"] == "execute":
                self.store.update_run(job["run_id"], "failed", "unknown", {"error": error})

    def submit(self, run_id: str, stage: str, algorithm_id: str, params: dict, input_job_id=None):
        algorithm = algorithms[algorithm_id]
        if algorithm.stage != stage:
            raise ValueError("所选方法与处理环节不一致")
        defaults = algorithm.parameters
        event_ids = [event.event_id for event in self.store.events(run_id) if event.payload.get("purpose") != "analysis"]
        if input_job_id:
            previous = self.store.get("jobs", input_job_id)
            if previous["run_id"] != run_id or previous["state"] != "succeeded":
                raise ValueError("输入结果必须来自同一次执行中的已完成环节")
            event_ids = previous["output"]["event_ids"]
        validated = algorithm.parameter_model.model_validate({**defaults, **params}).model_dump()
        if algorithm.needs_model:
            select_model()
        return self.store.create_job(run_id, stage, algorithm_id, validated, event_ids)
