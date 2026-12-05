import httpx

from checks.verify_trajectory_benchmarks import completed
from scripts.import_extended_benchmarks import PACKAGES


def main():
    with httpx.Client(base_url="http://127.0.0.1:8765", timeout=30, trust_env=False) as client:
        records = client.get("/api/datasets").raise_for_status().json()
        datasets = {(dataset["source"], dataset["version"]): dataset for dataset in records}
        for package, count in zip(PACKAGES, [6257, 400, 29, 30, 497, 100, 50], strict=True):
            dataset = datasets[(package.source, f"{package.revision}-audit-v1")]
            case_page = client.get("/api/cases", params={"dataset_id": dataset["id"], "limit": 1}).raise_for_status().json()
            assert dataset["case_count"] == case_page["total"] == count
            assert dataset["audit_domain"] == package.domain
            assert dataset["metadata"]["record_kind"] == package.kind
            case = case_page["items"][0]
            replay = client.post("/api/runs", json={"mode": "replay", "case_id": case["id"]})
            if package.kind == "benchmark_catalog":
                assert case["event_count"] == 0 and case["labels"]["unsafe"]
                assert replay.status_code == 422 and "没有可回放" in replay.json()["detail"]
                print(package.name, count, "目录通过", flush=True)
                continue
            run = replay.raise_for_status().json()
            assert run["summary"]["os_collection"] == "historical_not_collected"
            assert run["summary"]["event_count"] == case["event_count"] > 0
            result = client.get(f"/api/runs/{run['id']}/events", params={"limit": 20}).raise_for_status().json()
            assert all(event["source"] != "os" for event in result["items"])
            if package.source == "Leoxx/whowhen_pro/text":
                assert case["labels"]["source_ground_truth"]["mode"]
                assert all(set(event["payload"]) <= {"source_coordinates"} for event in result["items"])
            job = client.post(f"/api/runs/{run['id']}/stages", json={
                "stage": "prepare", "algorithm": "normalize_filter",
            }).raise_for_status().json()
            assert completed(client, job["id"])["input_count"] == case["event_count"]
            print(package.name, count, case["event_count"], run["id"], flush=True)


if __name__ == "__main__":
    main()
