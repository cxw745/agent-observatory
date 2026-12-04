import argparse
import asyncio
import json

from backend.config import settings
from backend.execution.agent import execute_task
from backend.stages.registry import Context
from backend.store import Store


async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("job_id")
    arguments = parser.parse_args()
    store = Store(settings.data_dir)
    job = store.get("jobs", arguments.job_id)
    context = Context(store, store.get("runs", job["run_id"]), job, [], settings.data_dir / "jobs" / job["id"],
                      f"{settings.gateway_base_url}/api/model/{job['run_id']}/{job['id']}/v1")
    result = await execute_task(context, job["params"])
    (context.directory / "live_result.json").write_text(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
