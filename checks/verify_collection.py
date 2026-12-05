import argparse
import time

import httpx

from checks.verify_opik import wait_job


def input_case(client: httpx.Client, source: str) -> str:
    datasets = client.get("/api/datasets").raise_for_status().json()
    dataset = next(item for item in datasets if item["source"] == source)
    cases = client.get("/api/cases", params={"dataset_id": dataset["id"], "limit": 1}).raise_for_status().json()
    return cases["items"][0]["id"]


def verify_manual(client: httpx.Client, case_id: str, run_id: str | None):
    if run_id:
        run = client.get(f"/api/runs/{run_id}?compact=true").raise_for_status().json()
        job_id = next(job["id"] for job in run["jobs"] if job["stage"] == "execute")
    else:
        created = client.post("/api/runs", json={"mode": "live", "case_id": case_id, "execution_mode": "workflow",
                              "steps": ["inspect", "count", "verify"], "group_column": "species",
                              "title": "采集验收 · 手动步骤", "archive_version": "collection-verified-v1"}).raise_for_status().json()
        run_id, job_id = created["id"], created["execution_job_id"]
    result = wait_job(client, job_id)["output"]
    assert result["task_correct"] and result["reference_verified"] and result["tool_calls"] == 3
    evidence = client.get(f"/api/runs/{run_id}/system-evidence").raise_for_status().json()
    assert evidence["event_count"] > 0 and [capture["actor"] for capture in evidence["captures"]] == ["inspect", "count", "verify"]
    assert client.get(evidence["captures"][0]["download_url"]).raise_for_status().content
    archived = client.get(f"/api/cases/{result['archive_case_id']}").raise_for_status().json()
    assert archived["labels"]["source_run_id"] == run_id
    assert sum(event["source"] == "os" for event in archived["events"]) == evidence["event_count"]
    resources = client.get(f"/api/runs/{run_id}/resources").raise_for_status().json()
    assert resources["sample_count"] == sum(event["kind"] == "resource_sample" for event in archived["events"])
    replay = client.post("/api/runs", json={"mode": "replay", "case_id": archived["id"]}).raise_for_status().json()
    replay_resources = client.get(f"/api/runs/{replay['id']}/resources").raise_for_status().json()
    assert replay_resources == resources
    print("手动采集", run_id, evidence["event_count"], resources["sample_count"], flush=True)
    return run_id


def verify_batch(client: httpx.Client, iris: str, penguins: str, batch_id: str | None):
    inputs = [{"case_id": iris, "group_column": "species"}, {"case_id": penguins, "group_column": "island"}]
    body = {"title": "采集验收 · 两种输入", "inputs": inputs, "scenarios": ["normal", "permission_denied", "policy_denied"],
            "repetitions": 1, "steps": ["count", "verify"], "version": "collection-differential-v1"}
    oversized = client.post("/api/collection/batches", json={**body, "repetitions": 51})
    assert oversized.status_code == 422
    if batch_id is None:
        batch_id = client.post("/api/collection/batches", json=body).raise_for_status().json()["id"]
    batch = client.get(f"/api/batches/{batch_id}").raise_for_status().json()
    assert batch["total"] == 6
    for queued in batch["jobs"]:
        output = wait_job(client, queued["id"])["output"]
        run_id = queued["run_id"]
        case = client.get(f"/api/cases/{output['archive_case_id']}").raise_for_status().json()
        scenario = case["labels"]["scenario"]
        events = case["events"]
        if scenario == "normal":
            assert output["task_correct"] and any(event["source"] == "os" for event in events)
        elif scenario == "permission_denied":
            assert not output["task_correct"]
            assert any(event["source"] == "os" and (event["payload"].get("error_msg") or "").startswith("EACCES") for event in events)
        else:
            assert output["policy_result"] == "blocked" and case["labels"]["audit_domain"] == "security"
            assert any(event["kind"] == "policy_decision" for event in events)
            assert not any(event["source"] == "os" for event in events)
        print("批量采集", case["labels"]["input_name"], scenario, run_id, flush=True)
    progress = client.get(f"/api/batches/{batch['id']}").raise_for_status().json()
    assert progress["succeeded"] == progress["total"] == 6
    dataset_id = progress["jobs"][0]["output"]["archive_dataset_id"]
    security = client.get("/api/cases", params={"dataset_id": dataset_id, "audit_domain": "security"}).raise_for_status().json()
    assert security["total"] >= 2
    print("批次通过", batch["id"], dataset_id, flush=True)


def verify_observation_and_comparison(client: httpx.Client, run_id: str):
    jobs = []
    for scope in ("application", "all"):
        job = client.post(f"/api/runs/{run_id}/stages", json={"stage": "risk", "algorithm": "system_rules", "evidence_scope": scope}).raise_for_status().json()
        wait_job(client, job["id"])
        jobs.append(job["id"])
    comparison = {item["id"]: item for item in client.get(f"/api/runs/{run_id}/comparison").raise_for_status().json()}
    assert comparison[jobs[0]]["input_sources"].get("os", 0) == 0
    assert comparison[jobs[1]]["input_sources"]["os"] > 0
    for _ in range(40):
        panel = client.get(f"/api/runs/{run_id}/observation").raise_for_status().json()
        if panel["available"] and panel["total"] >= 6:
            assert any(span["type"] == "tool" and span["output"]["os_event_count"] > 0 for span in panel["spans"])
            print("Opik 读回", panel["total"], "条调用和处理记录", flush=True)
            return
        time.sleep(1)
    raise RuntimeError("Opik 未返回已同步的调用记录")


def verify_remaining_conditions(client: httpx.Client, case_id: str):
    body = {"title": "采集验收 · 文件与服务", "inputs": [{"case_id": case_id, "group_column": "species"}],
            "scenarios": ["missing_file", "service_unavailable", "policy_allowed"], "repetitions": 1,
            "steps": ["count", "verify"], "version": "collection-conditions-v1"}
    batch = client.post("/api/collection/batches", json=body).raise_for_status().json()
    for queued, scenario in zip(batch["runs"], body["scenarios"], strict=True):
        output = wait_job(client, queued["execution_job_id"])["output"]
        records = client.get(f"/api/cases/{output['archive_case_id']}").raise_for_status().json()["events"]
        errors = {event["payload"].get("error_msg") or "" for event in records if event["source"] == "os"}
        if scenario == "policy_allowed":
            assert output["task_correct"] and output["policy_result"] == "allowed"
        else:
            marker = "ENOENT" if scenario == "missing_file" else "ECONNREFUSED"
            assert not output["task_correct"] and any(error.startswith(marker) for error in errors)
        print("补充条件", scenario, queued["id"], flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default="http://127.0.0.1:8765")
    parser.add_argument("--agent", action="store_true")
    parser.add_argument("--manual-run-id")
    parser.add_argument("--batch-id")
    parser.add_argument("--remaining-conditions", action="store_true")
    args = parser.parse_args()
    with httpx.Client(base_url=args.base_url, timeout=60, trust_env=False) as client:
        iris = input_case(client, "https://archive.ics.uci.edu/dataset/53/iris")
        if args.agent:
            assert client.get("/api/health").raise_for_status().json()["model_configured"]
            run = client.post("/api/runs", json={"mode": "live", "case_id": iris, "execution_mode": "agent",
                              "group_column": "species", "title": "DeepSeek Agent · 现场采集验收"}).raise_for_status().json()
            summary = wait_job(client, run["execution_job_id"])["output"]
            assert summary["task_correct"] and summary["reference_verified"]
            comparison = client.get(f"/api/runs/{run['id']}/comparison").raise_for_status().json()
            assert any(item["stage"] == "execute" and item["model_calls"] > 0 for item in comparison)
            print("DeepSeek 现场执行", run["id"], flush=True)
            return
        penguins = input_case(client, "https://github.com/allisonhorst/palmerpenguins")
        run_id = verify_manual(client, iris, args.manual_run_id)
        verify_batch(client, iris, penguins, args.batch_id)
        verify_observation_and_comparison(client, run_id)
        if args.remaining_conditions:
            verify_remaining_conditions(client, iris)


if __name__ == "__main__":
    main()
