import time

import httpx


def completed(client, job_id):
    for _ in range(90):
        job = client.get(f"/api/jobs/{job_id}").raise_for_status().json()
        if job["state"] == "succeeded":
            return job["output"]
        assert job["state"] in {"queued", "running"}, job["error"]
        time.sleep(1)
    raise TimeoutError(job_id)


def main():
    with httpx.Client(base_url="http://127.0.0.1:8765", timeout=30, trust_env=False) as client:
        datasets = {dataset["source"]: dataset for dataset in client.get("/api/datasets").raise_for_status().json()}
        for source, count, risk_labels in (
            ("microsoft/AgentRx/magentic", 44, None),
            ("Jiacheng-31/HINTBench/test", 536, 978),
            ("Jiacheng-31/HINTBench/validation", 80, 169),
            ("AI45Research/ATBench/safe", 503, None),
        ):
            dataset = datasets[source]
            catalog = client.get("/api/cases", params={"dataset_id": dataset["id"], "limit": count}).raise_for_status().json()
            items = catalog["items"]
            assert len({item["source_id"] for item in items}) == catalog["total"] == count
            if risk_labels is not None:
                assert sum(len(item["labels"]["source_risks"]) for item in items) == risk_labels
            case = items[0]
            run = client.post("/api/runs", json={"mode": "replay", "case_id": case["id"]}).raise_for_status().json()
            assert run["summary"]["os_collection"] == "historical_not_collected"
            assert run["summary"]["event_count"] == case["event_count"] > 0
            job = client.post(f"/api/runs/{run['id']}/stages", json={"stage": "prepare", "algorithm": "normalize_filter"}).raise_for_status().json()
            assert completed(client, job["id"])["input_count"] == case["event_count"]
            sync = client.post(f"/api/runs/{run['id']}/observation").raise_for_status().json()
            result = completed(client, sync["id"])
            assert result["dataset_url"] and result["trace_url"] and result["case"]["item_id"]
            print(source, count, case["event_count"], run["id"], flush=True)
        registry = client.get("/api/algorithms").raise_for_status().json()
        assert {"who_all", "who_stepwise", "who_binary", "agentrx"} <= {method["id"] for method in registry["algorithms"]}


if __name__ == "__main__":
    main()
