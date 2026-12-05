import argparse
import time
from uuid import uuid4

import httpx
from opik import Opik

from checks.verify_opik import wait_job


def verify_capture(client: httpx.Client, live_run_id: str, replay_run_id: str):
    live_path = f"/api/runs/{live_run_id}"
    replay_path = f"/api/runs/{replay_run_id}"
    live = client.get(f"{live_path}/system-evidence").raise_for_status().json()
    replay = client.get(f"{replay_path}/system-evidence").raise_for_status().json()
    assert live["mode"] == "live" and replay["mode"] == "replay"
    assert live["event_count"] == replay["event_count"] > 0
    assert len(live["captures"]) == len(replay["captures"])
    for captured, archived in zip(live["captures"], replay["captures"], strict=True):
        assert captured["call_id"] == archived["call_id"]
        original = client.get(captured["download_url"]).raise_for_status()
        copied = client.get(archived["download_url"]).raise_for_status()
        assert original.content == copied.content
        assert original.headers["content-disposition"].endswith(f'{captured["call_id"]}.strace"')
    assert client.get(f"{live_path}/system-evidence/{uuid4().hex}/raw").status_code == 404
    assert client.get(f"/api/runs/{uuid4().hex}/events").status_code == 404
    assert client.get(f"{live_path}/events", params={"limit": -1}).status_code == 422
    assert client.get(f"{live_path}/events", params={"offset": -1}).status_code == 422
    exported = client.get(f"{live_path}/export").raise_for_status().json()
    assert sum(event["source"] == "os" for event in exported["events"]) == live["event_count"]
    assert live_run_id in client.get(f"{live_path}/report").raise_for_status().text
    report = client.get(f"{live_path}/artifacts/report.csv").raise_for_status().text
    assert len(report.splitlines()) > 1
    print(f"核对 {live['event_count']} 条系统事件、原文下载、归档回放及报告", flush=True)


def verify_failed_job(client: httpx.Client, opik_url: str, run_id: str):
    run = client.get(f"/api/runs/{run_id}").raise_for_status().json()
    replay = client.post("/api/runs", json={"mode": "replay", "case_id": run["case_id"]}).raise_for_status().json()
    replay_path = f"/api/runs/{replay['id']}"
    job = client.post(f"{replay_path}/stages", json={"stage": "retrieve", "algorithm": "fts5_bm25",
                                                     "params": {"query": '"'}}).raise_for_status().json()
    deadline = time.monotonic() + 60
    observation_id = None
    while time.monotonic() < deadline:
        current = client.get(f"{replay_path}?compact=true").raise_for_status().json()
        observation = next((item for item in current["jobs"] if item["stage"] == "observe"), None)
        if observation:
            observation_id = observation["id"]
            break
        time.sleep(1)
    assert observation_id, "失败任务没有自动建立观测同步任务"
    finished = client.get(f"/api/jobs/{job['id']}").raise_for_status().json()
    assert finished["state"] == "failed" and "OperationalError" in finished["error"]
    comparison = client.get(f"{replay_path}/comparison").raise_for_status().json()
    assert sum(result["model_calls"] for result in comparison) == 0
    published = wait_job(client, observation_id)["output"]
    health = client.get("/api/health").raise_for_status().json()
    opik = Opik(host=opik_url, project_name=health["observation"]["project"], workspace="default")
    try:
        trace = opik.get_trace_content(published["trace_id"])
        spans = opik.rest_client.spans.get_spans_by_project(project_id=trace.project_id, trace_id=trace.id, size=100)
        failed = next(span for span in spans.content if span.metadata.get("source_job_id") == job["id"])
        assert failed.metadata["state"] == "failed"
        assert "OperationalError" in failed.output["error"]
        assert "OperationalError" in failed.error_info.message
        assert failed.error_info.traceback == finished["error"]
    finally:
        opik.end(timeout=30)
    print(f"读取到 Opik 失败记录 {job['id']}，模型调用 0 次", flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default="http://127.0.0.1:8765")
    parser.add_argument("--opik-url", default="http://127.0.0.1:8766/api")
    parser.add_argument("--live-run-id", required=True)
    parser.add_argument("--replay-run-id", required=True)
    arguments = parser.parse_args()
    with httpx.Client(base_url=arguments.base_url, timeout=60, trust_env=False) as client:
        verify_capture(client, arguments.live_run_id, arguments.replay_run_id)
        verify_failed_job(client, arguments.opik_url, arguments.replay_run_id)


if __name__ == "__main__":
    main()
