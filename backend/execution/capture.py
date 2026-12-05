import asyncio
import json
import os
import sqlite3
import sys
from datetime import datetime, timezone

from backend.config import ROOT, settings
from backend.execution.resources import resource_samples
from backend.schemas import Event
from backend.stages.registry import Context


async def run_live(context: Context, params: dict):
    command = [sys.executable, "-m", "backend.execution.live_runner", context.job["id"]]
    database = context.directory / "agentsight.db"
    if settings.agentsight_binary:
        command = ["sudo", "-n", "env", f"TMPDIR={settings.data_dir / 'temporary'}", f"PYTHONPATH={ROOT}",
                   settings.agentsight_binary, "record", "--no-server", "--db", str(database), "--", *command]
    environment = {**os.environ, "PYTHONPATH": str(ROOT), "TMPDIR": str(settings.data_dir / "temporary")}
    with (context.directory / "agent_execution.log").open("w") as log:
        process = await asyncio.create_subprocess_exec(*command, cwd=ROOT, env=environment, stdout=log, stderr=log)
        return_code = await process.wait()
    if return_code != 0:
        raise RuntimeError((context.directory / "agent_execution.log").read_text()[-16000:])
    result_path = context.directory / "live_result.json"
    if not result_path.exists():
        raise RuntimeError((context.directory / "agent_execution.log").read_text())
    result = json.loads(result_path.read_text())
    if settings.agentsight_binary:
        connection = sqlite3.connect(f"file:{database}?mode=ro", uri=True)
        tables = connection.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
        counts = {name: connection.execute(f'SELECT COUNT(*) FROM "{name}"').fetchone()[0]
                  for (name,) in tables}
        connection.close()
        result["agentsight_database"] = str(database)
        result["agentsight_tables"] = [table[0] for table in tables]
        result["agentsight_event_counts"] = counts
        result["agentsight_log"] = str(context.directory / "agent_execution.log")
        samples = resource_samples(database)
        context.store.add_events(context.run["id"], [
            Event(source="runtime", kind="resource_sample", actor="AgentSight", pid=sample["pid"],
                  content=f"{sample['comm']} · RSS {sample['rss_mb']} MiB",
                  timestamp=datetime.fromtimestamp(sample["timestamp_ms"] / 1000, timezone.utc).isoformat(),
                  payload={**sample, "purpose": "execution"}, raw_ref=str(database))
            for sample in samples
        ])
        result["resource_sample_count"] = len(samples)
    context.store.update_run(context.run["id"], "completed", "succeeded" if result["task_correct"] else "failed", result)
    return result
