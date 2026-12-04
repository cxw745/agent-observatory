from collections import Counter

import httpx


def main():
    with httpx.Client(base_url="http://127.0.0.1:8765", timeout=30, trust_env=False) as client:
        datasets = client.get("/api/datasets").raise_for_status().json()
        examples = {}
        for source, count, groups in (
            ("ethz-spylab/agentdojo", 86, {"banking": 16, "slack": 17, "travel": 20, "workspace": 33}),
            ("ai-safety-institute/AgentHarm", 208, {"test_public": 176, "validation": 32}),
        ):
            dataset = next(item for item in datasets if item["source"] == source)
            assert dataset["audit_domain"] == "security"
            assert dataset["metadata"]["record_kind"] == "benchmark_catalog"
            cases = client.get("/api/cases", params={"dataset_id": dataset["id"], "audit_domain": "security",
                                                     "limit": 300}).raise_for_status().json()
            assert cases["total"] == len(cases["items"]) == count
            assert all(item["event_count"] == 0 and item["outcome"] == "unknown" for item in cases["items"])
            assert Counter(item["labels"].get("split", item["task_type"]) for item in cases["items"]) == groups
            examples[source] = cases["items"][0]["id"]
            print(dataset["name"], count, groups)
        replay_source = next(item for item in datasets if item["source"] == "Lordog/R-Judge/data")
        replay_case = client.get("/api/cases", params={"dataset_id": replay_source["id"],
                                                       "limit": 1}).raise_for_status().json()["items"][0]
        runs_before = client.get("/api/overview").raise_for_status().json()["runs"]
        example = examples["ethz-spylab/agentdojo"]
        detail = client.get(f"/api/cases/{example}").raise_for_status().json()
        assert detail["labels"]["source_path"].endswith("user_tasks.py")
        response = client.post("/api/runs", json={"mode": "replay", "case_id": example})
        assert response.status_code == 422 and "没有可回放" in response.text
        response = client.post("/api/batches", json={"case_ids": [replay_case["id"], example],
                                                     "stage": "prepare", "algorithm": "normalize_filter"})
        assert response.status_code == 422 and "没有可回放" in response.text
        assert client.get("/api/overview").raise_for_status().json()["runs"] == runs_before
        print("单条回放及混合批量请求均拒绝目录资料，执行记录数量保持一致。")


if __name__ == "__main__":
    main()
