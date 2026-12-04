import argparse
import json
import time
from pathlib import Path

import httpx


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default="http://127.0.0.1:8765")
    parser.add_argument("--output", type=Path, default=Path(".work/batch-api.json"))
    arguments = parser.parse_args()
    with httpx.Client(base_url=arguments.base_url, timeout=30, trust_env=False) as client:
        datasets = client.get("/api/datasets").raise_for_status().json()
        dataset = next(item for item in datasets if item["source"] == "ag2ai/Who&When/Hand-Crafted")
        cases = client.get("/api/cases", params={"dataset_id": dataset["id"], "limit": 2}).raise_for_status().json()["items"]
        body = {"title": "真实公开案例批量检查", "case_ids": [case["id"] for case in cases],
                "stage": "prepare", "algorithm": "normalize_filter", "params": {}}
        before = client.get("/api/overview").raise_for_status().json()
        invalid = client.post("/api/batches", json={**body, "params": {"sources": ["unknown"]}})
        assert invalid.status_code == 422, invalid.text
        after = client.get("/api/overview").raise_for_status().json()
        assert before["runs"] == after["runs"]
        assert before["jobs"] == after["jobs"]
        invalid_case = client.post("/api/batches", json={**body, "case_ids": [cases[0]["id"], "missing-case"]})
        assert invalid_case.status_code == 404, invalid_case.text
        after_invalid_case = client.get("/api/overview").raise_for_status().json()
        assert before["runs"] == after_invalid_case["runs"]
        submitted = client.post("/api/batches", json=body).raise_for_status().json()
        deadline = time.monotonic() + 120
        while True:
            batch = client.get(f"/api/batches/{submitted['id']}").raise_for_status().json()
            if all(job["state"] in {"succeeded", "failed", "interrupted"} for job in batch["jobs"]):
                break
            if time.monotonic() >= deadline:
                raise TimeoutError("批量检查等待超过120秒")
            time.sleep(0.5)
        assert batch["total"] == batch["succeeded"] == 2
        assert len({job["run_id"] for job in batch["jobs"]}) == 2
        for job in batch["jobs"]:
            assert job["output"]["input_count"] > 0
            assert job["output"]["output_count"] == job["output"]["input_count"]
        result = {"batch": batch, "invalid_parameters_status": invalid.status_code,
                  "invalid_case_status": invalid_case.status_code, "invalid_requests_created_no_runs": True}
        arguments.output.parent.mkdir(parents=True, exist_ok=True)
        arguments.output.write_text(json.dumps(result, ensure_ascii=False, indent=2))
        print("批量运行成功：2条真实案例；无效参数与缺失案例均在建立执行前拒绝")


if __name__ == "__main__":
    main()
