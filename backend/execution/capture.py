import asyncio
import json
import os
import pwd
import sqlite3
import sys

from backend.config import ROOT, settings
from backend.stages.registry import Context


async def run_live(context: Context, params: dict):
    command = [sys.executable, "-m", "backend.execution.live_runner", context.job["id"]]
    database = context.directory / "agentsight.db"
    if settings.agentsight_binary:
        username = pwd.getpwuid(os.getuid()).pw_name
        observed_command = ["runuser", "-u", username, "--", "env", f"PYTHONPATH={ROOT}",
                            f"TMPDIR={settings.data_dir / 'temporary'}", *command]
        command = ["sudo", "-n", "env", f"TMPDIR={settings.data_dir / 'temporary'}", f"PYTHONPATH={ROOT}",
                   settings.agentsight_binary, "record", "--no-server", "--db", str(database), "--", *observed_command]
    environment = {**os.environ, "PYTHONPATH": str(ROOT), "TMPDIR": str(settings.data_dir / "temporary")}
    with (context.directory / "agent_execution.log").open("w") as log:
        process = await asyncio.create_subprocess_exec(*command, cwd=ROOT, env=environment, stdout=log, stderr=log)
        return_code = await process.wait()
    if return_code != 0:
        raise RuntimeError((context.directory / "agent_execution.log").read_text()[-16000:])
    result = json.loads((context.directory / "live_result.json").read_text())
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
    return result
