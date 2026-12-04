import argparse
import json
from pathlib import Path

from backend.config import settings
from backend.store import Store, now


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    arguments = parser.parse_args()
    recorded = json.loads(arguments.input.read_text())
    run = recorded["run"]
    if run["mode"] != "replay":
        raise ValueError("公开演示需要使用公开数据的回放记录")
    store = Store(settings.data_dir)
    case = store.get("cases", run["case_id"])
    dataset = store.get("datasets", case["dataset_id"])
    if dataset["source"] != "ag2ai/Who&When/Hand-Crafted":
        raise ValueError("公开演示仅导出Who&When Hand-Crafted公开数据")
    source_events = [event for event in recorded["events"] if event["source"] == "agent"]
    events = [{key: event[key] for key in ["event_id", "source", "actor", "kind", "content", "step"]}
              for event in source_events]
    outputs = ["cause", "component", "critical_step", "explanation", "input_scope", "evaluation",
               "input_count", "output_count", "finding_count", "result_count", "localization_status"]
    jobs = []
    for job in recorded["jobs"]:
        if job["state"] != "succeeded":
            continue
        result = {key: job[key] for key in ["stage", "algorithm", "state", "elapsed_seconds", "created_at"]}
        result["output"] = {key: value for key, value in job["output"].items() if key in outputs}
        jobs.append(result)
    public = {
        "exported_at": now(),
        "source": f"{dataset['name']} · 公开案例{case['source_id']}",
        "source_revision": dataset["version"],
        "license": "MIT",
        "run": {key: run[key] for key in ["id", "title", "task", "mode", "outcome", "created_at"]},
        "events": events,
        "jobs": jobs,
    }
    arguments.output.parent.mkdir(parents=True, exist_ok=True)
    arguments.output.write_text(json.dumps(public, ensure_ascii=False, indent=2))
    print(f"已导出公开案例：{len(events)}条事件，{len(jobs)}项完成结果")


if __name__ == "__main__":
    main()
