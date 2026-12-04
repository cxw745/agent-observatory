import argparse
import json
import time
from pathlib import Path

import httpx


def await_job(client, job_id):
    while True:
        job = client.get(f"/api/jobs/{job_id}").raise_for_status().json()
        if job["state"] in {"succeeded", "failed", "interrupted"}:
            return job
        time.sleep(2)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default="http://127.0.0.1:18765")
    parser.add_argument("--scenario", default="normal")
    parser.add_argument("--agent-strategy", choices=["single", "magentic_one"], default="magentic_one")
    parser.add_argument("--verify-artifacts", action="store_true")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--restore", action="store_true")
    arguments = parser.parse_args()
    with httpx.Client(base_url=arguments.base_url, timeout=None, trust_env=False) as client:
        run = client.post("/api/runs", json={"mode": "live", "scenario": arguments.scenario,
                                            "agent_strategy": arguments.agent_strategy,
                                            "title": f"Iris真实统计 · {arguments.agent_strategy} · {arguments.scenario}"}).raise_for_status().json()
        print("执行", run["id"], "任务", run["execution_job_id"], flush=True)
        job = await_job(client, run["execution_job_id"])
        result = {"run_id": run["id"], "execution": job}
        arguments.output.parent.mkdir(parents=True, exist_ok=True)
        arguments.output.write_text(json.dumps(result, ensure_ascii=False, indent=2))
        assert job["state"] == "succeeded", job["error"]
        detail = client.get(f"/api/runs/{run['id']}").raise_for_status().json()
        events = client.get(f"/api/runs/{run['id']}/events", params={"source": "os", "limit": 100}).raise_for_status().json()
        result["task"] = detail
        result["os_sample"] = events
        arguments.output.write_text(json.dumps(result, ensure_ascii=False, indent=2))
        if arguments.scenario == "normal":
            assert detail["outcome"] == "succeeded", detail["summary"]
            assert detail["summary"]["report_created"] is True
            assert detail["summary"]["reference_verified"] is True
        else:
            assert detail["outcome"] == "failed", detail["summary"]
        assert events["total"] > 0
        if arguments.verify_artifacts:
            resources = client.get(f"/api/runs/{run['id']}/resources").raise_for_status().json()
            assert resources["available"] and resources["sample_count"] > 0
            assert sum(process["sample_count"] for process in resources["processes"]) == resources["sample_count"]
            result["resources"] = resources
            if arguments.scenario == "normal":
                report = client.get(f"/api/runs/{run['id']}/artifacts/report.csv").raise_for_status()
                assert "Iris-setosa,50" in report.text and "Iris-virginica,50" in report.text
            comparison = client.get(f"/api/runs/{run['id']}/comparison").raise_for_status().json()
            assert next(item for item in comparison if item["id"] == job["id"])["model_calls"] > 0
        for stage, algorithm in [("prepare", "normalize_filter"), ("associate", "identity_graph"), ("risk", "system_rules")]:
            submitted = client.post(f"/api/runs/{run['id']}/stages", json={"stage": stage, "algorithm": algorithm, "params": {}}).raise_for_status().json()
            processed = await_job(client, submitted["id"])
            result[stage] = processed
            assert processed["state"] == "succeeded", processed["error"]
        if arguments.scenario == "permission_denied":
            denied = [finding for finding in result["risk"]["output"]["findings"]
                      if "EACCES" in " ".join(finding["reasons"]) and "input.csv" in finding["evidence"]]
            assert denied, "缺少实验输入文件的真实EACCES记录"
            result["permission_denied_evidence"] = denied
        if arguments.restore:
            submitted = client.post(f"/api/runs/{run['id']}/stages", json={"stage": "respond", "algorithm": "restore_file_access", "params": {}}).raise_for_status().json()
            response = await_job(client, submitted["id"])
            result["response"] = response
            assert response["state"] == "succeeded", response["error"]
            assert response["output"]["before_mode"] == "0o0"
            assert response["output"]["after_mode"] == "0o600"
            restored = await_job(client, response["output"]["next_job_id"])
            result["restored_execution"] = restored
            assert restored["state"] == "succeeded", restored["error"]
            restored_run = client.get(f"/api/runs/{response['output']['next_run_id']}").raise_for_status().json()
            result["restored_run"] = restored_run
            assert restored_run["outcome"] == "succeeded", restored_run["summary"]
        archived = client.post(f"/api/runs/{run['id']}/archive", json={"version": "validation-v1", "task_type": "数据统计",
                                                                   "fault_type": "人工待复核", "labels": {}}).raise_for_status().json()
        result["archived_case_id"] = archived["id"]
        if arguments.verify_artifacts:
            replay = client.post("/api/runs", json={"mode": "replay", "case_id": archived["id"]}).raise_for_status().json()
            assert replay["summary"]["os_collection"] == "historical_recorded"
            assert replay["summary"]["os_event_count"] == events["total"]
            result["replay_id"] = replay["id"]
        arguments.output.write_text(json.dumps(result, ensure_ascii=False, indent=2))
        print("完成", run["id"], detail["outcome"], "系统事件", events["total"], flush=True)


if __name__ == "__main__":
    main()
