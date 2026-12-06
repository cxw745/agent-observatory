import argparse
import json
import time
from pathlib import Path

import httpx
from opik import Opik


def wait_job(client: httpx.Client, job_id: str) -> dict:
    deadline = time.monotonic() + 180
    while time.monotonic() < deadline:
        job = client.get(f"/api/jobs/{job_id}").raise_for_status().json()
        if job["state"] in {"succeeded", "failed", "interrupted"}:
            assert job["state"] == "succeeded", job["error"]
            return job
        time.sleep(1)
    raise TimeoutError("观测同步超过180秒")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default="http://127.0.0.1:18765")
    parser.add_argument("--opik-url", default="http://127.0.0.1:18766/api")
    parser.add_argument("--run-id", required=True)
    parser.add_argument("--repeat", action="store_true")
    parser.add_argument("--output", type=Path, required=True)
    arguments = parser.parse_args()
    with httpx.Client(base_url=arguments.base_url, timeout=60, trust_env=False) as client:
        health = client.get("/api/health").raise_for_status().json()
        assert health["observation"]["enabled"] is True
        run = client.get(f"/api/runs/{arguments.run_id}").raise_for_status().json()
        before = client.get(f"/api/runs/{run['id']}/comparison").raise_for_status().json()
        previous_calls = sum(job["model_calls"] for job in before)
        submitted = client.post(f"/api/runs/{run['id']}/observation").raise_for_status().json()
        print("同步任务", submitted["id"], flush=True)
        finished = wait_job(client, submitted["id"])
        result = finished["output"]
        opik = Opik(host=arguments.opik_url, project_name=health["observation"]["project"], workspace="default")
        try:
            recorded = opik.get_trace_content(result["trace_id"])
            assert recorded.input["task"] == run["task"]
            assert recorded.metadata["source_run_id"] == run["id"]
            for source in ("agent", "tool"):
                execution_events = client.get(f"/api/runs/{run['id']}/events",
                                              params={"source": source, "limit": 1000}).raise_for_status().json()
                expected_history = [event["event_id"] for event in execution_events["items"]]
                actual_history = [event["event_id"] for event in recorded.input["recorded_execution_events"] if event["source"] == source]
                assert actual_history == expected_history
            spans = opik.rest_client.spans.get_spans_by_project(project_id=recorded.project_id, trace_id=result["trace_id"], size=1000)
            expected_spans = result["job_spans"] + result["model_spans"] + result["tool_spans"]
            assert spans.total == expected_spans, (spans.total, expected_spans)
            detail_path = f"/api/runs/{run['id']}/observation"
            visible_detail = client.get(detail_path, params={"page_size": 5}).raise_for_status().json()
            assert visible_detail["raw_trace"]["input"] == recorded.input
            assert visible_detail["total"] == spans.total
            available_ids = {span["id"] for span in visible_detail["spans"]}
            for page in range(2, (spans.total + visible_detail["page_size"] - 1) // visible_detail["page_size"] + 1):
                extra = client.get(detail_path, params={"page": page, "page_size": 5}).raise_for_status().json()
                page_ids = {span["id"] for span in extra["spans"]}
                assert available_ids.isdisjoint(page_ids)
                available_ids.update(page_ids)
            assert len(available_ids) == spans.total
            collection = result.get("collection_case")
            if collection:
                collected_dataset = opik.get_dataset(collection["dataset_name"])
                collected_item = next(item for item in collected_dataset.get_items() if item["id"] == collection["item_id"])
                assert collected_item["expected"]["source_run_id"] == run["id"]
            dataset_items = None
            experiments = None
            if result["case"]:
                case = client.get(f"/api/cases/{run['case_id']}").raise_for_status().json()
                dataset = opik.get_or_create_dataset(result["case"]["dataset_name"], project_name=health["observation"]["project"])
                dataset_items = dataset.get_items()
                item = next(item for item in dataset_items if item["id"] == result["case"]["item_id"])
                assert item["input"]["task"] == case["question"]
                assert item["expected"] == case["labels"]
                experiments = opik.rest_client.experiments.find_experiments(project_id=recorded.project_id, dataset_id=result["case"]["dataset_id"], size=100)
                expected_methods = {job["algorithm"] for job in run["jobs"]
                                    if job["state"] == "succeeded" and job["stage"] in {"diagnose", "risk"}}
                recorded_methods = {experiment.name.split(" / ")[0] for experiment in experiments.content}
                assert expected_methods.issubset(recorded_methods), (expected_methods, recorded_methods)
            checked = {"run_id": run["id"], "result": result, "span_count": spans.total,
                       "dataset_item_count": len(dataset_items) if dataset_items is not None else None}
            checked["experiment_names"] = [experiment.name for experiment in experiments.content] if experiments else []
            if arguments.repeat:
                repeated = client.post(f"/api/runs/{run['id']}/observation").raise_for_status().json()
                repeated_job = wait_job(client, repeated["id"])
                assert repeated_job["output"]["trace_id"] == result["trace_id"]
                repeated_spans = opik.rest_client.spans.get_spans_by_project(project_id=recorded.project_id, trace_id=result["trace_id"], size=1000)
                assert repeated_spans.total == spans.total
                if dataset_items is not None:
                    assert len(dataset.get_items()) == len(dataset_items)
                    repeated_experiments = opik.rest_client.experiments.find_experiments(project_id=recorded.project_id, dataset_id=result["case"]["dataset_id"], size=100)
                    assert repeated_experiments.total == experiments.total
                checked["repeat_preserves_ids_and_counts"] = True
            after = client.get(f"/api/runs/{run['id']}/comparison").raise_for_status().json()
            checked["new_model_calls"] = sum(job["model_calls"] for job in after) - previous_calls
            assert checked["new_model_calls"] == 0
            arguments.output.parent.mkdir(parents=True, exist_ok=True)
            arguments.output.write_text(json.dumps(checked, ensure_ascii=False, indent=2))
            print("已验证Opik读回、原始字段、调用数量和数据集标签", flush=True)
        finally:
            opik.end(timeout=30)


if __name__ == "__main__":
    main()
