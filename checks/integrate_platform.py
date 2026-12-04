import argparse
import json
import time
from pathlib import Path

import httpx


def wait_job(client: httpx.Client, job_id: str) -> dict:
    while True:
        job = client.get(f"/api/jobs/{job_id}").raise_for_status().json()
        if job["state"] in {"succeeded", "failed", "interrupted"}:
            print(job["stage"], job["algorithm"], job["state"], job["elapsed_seconds"], flush=True)
            return job
        time.sleep(1)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default="http://127.0.0.1:8765")
    parser.add_argument("--output", type=Path, default=Path(".work/platform-integration.json"))
    parser.add_argument("--include-agentrx", action="store_true")
    parser.add_argument("--run-id")
    parser.add_argument("--algorithm")
    arguments = parser.parse_args()
    with httpx.Client(base_url=arguments.base_url, timeout=None, trust_env=False) as client:
        health = client.get("/api/health").raise_for_status().json()
        if arguments.run_id:
            run = client.get(f"/api/runs/{arguments.run_id}").raise_for_status().json()
            selected_case = client.get(f"/api/cases/{run['case_id']}").raise_for_status().json()
            selected_case["event_count"] = len(selected_case["events"])
        else:
            datasets = client.get("/api/datasets").raise_for_status().json()
            selected_dataset = next(dataset for dataset in datasets if dataset["name"] == "Who&When · Hand-Crafted")
            cases = client.get("/api/cases", params={"dataset_id": selected_dataset["id"], "limit": 100}).raise_for_status().json()["items"]
            selected_case = min(cases, key=lambda case: case["event_count"])
            run = client.post("/api/runs", json={"mode": "replay", "case_id": selected_case["id"]}).raise_for_status().json()
        print("真实案例", selected_case["source_id"], "事件", selected_case["event_count"], "执行", run["id"], flush=True)
        methods = [("prepare", "normalize_filter"), ("associate", "identity_graph"), ("risk", "system_rules"),
                   ("retrieve", "fts5_bm25"), ("risk", "rjudge_two_pass"), ("diagnose", "who_all"), ("respond", "manual_review")]
        if arguments.include_agentrx:
            methods.append(("diagnose", "agentrx"))
        if arguments.algorithm:
            registry = client.get("/api/algorithms").raise_for_status().json()
            method = next(item for item in registry["algorithms"] if item["id"] == arguments.algorithm)
            methods = [(method["stage"], arguments.algorithm)]
        results = {"health": health, "run": run, "source_case": selected_case, "jobs": []}
        for stage, algorithm in methods:
            submitted = client.post(f"/api/runs/{run['id']}/stages", json={"stage": stage, "algorithm": algorithm, "params": {}}).raise_for_status().json()
            job = wait_job(client, submitted["id"])
            results["jobs"].append(job)
            arguments.output.parent.mkdir(parents=True, exist_ok=True)
            arguments.output.write_text(json.dumps(results, ensure_ascii=False, indent=2))
            assert job["state"] == "succeeded", job["error"]
        exported = client.get(f"/api/runs/{run['id']}/export").raise_for_status().json()
        assert len(exported["events"]) >= selected_case["event_count"]
        report = client.get(f"/api/runs/{run['id']}/report").raise_for_status()
        assert run["task"] in report.text
        comparison = client.get(f"/api/runs/{run['id']}/comparison").raise_for_status().json()
        results["comparison"] = comparison
        results["export_validated"] = True
        arguments.output.write_text(json.dumps(results, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
