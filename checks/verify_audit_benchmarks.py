from collections import Counter

import httpx


EXPECTED = {
    "ASSEBench": (5245, 4, "benchmark_catalog"),
    "PACT": (3364, 1, "benchmark_catalog"),
    "CatchBench": (56, 1, "benchmark_catalog"),
    "AgentProcessBench": (1000, 4, "historical_trajectory"),
    "AgentTrace": (1400, 2, "historical_trajectory"),
    "TraceElephant": (220, 5, "historical_trajectory"),
    "TRAIL": (148, 2, "historical_trajectory"),
}


def main():
    with httpx.Client(base_url="http://127.0.0.1:8765", timeout=30, trust_env=False) as client:
        datasets = client.get("/api/datasets").raise_for_status().json()
        counts = Counter()
        trail_labels = 0
        for family, (expected_rows, expected_subsets, kind) in EXPECTED.items():
            subsets = [dataset for dataset in datasets if dataset["name"].startswith(f"{family} · ")
                       and dataset["version"].endswith("-audit-fields-v1")]
            assert len(subsets) == expected_subsets, family
            for dataset in subsets:
                metadata = dataset["metadata"]
                assert metadata["record_kind"] == kind and metadata["source_revision"] and metadata["license"]
                case_count = dataset["case_count"]
                cases = []
                for offset in range(0, case_count, 250):
                    page = client.get("/api/cases", params={"dataset_id": dataset["id"], "limit": 250,
                                                           "offset": offset}).raise_for_status().json()
                    assert page["total"] == case_count
                    cases.extend(page["items"])
                assert len({case["source_id"] for case in cases}) == len(cases) == case_count
                if kind == "benchmark_catalog":
                    assert all(case["event_count"] == 0 for case in cases)
                    replay = client.post("/api/runs", json={"mode": "replay", "case_id": cases[0]["id"]})
                    assert replay.status_code == 422 and "没有可回放" in replay.text
                else:
                    example = next(case for case in cases if case["event_count"] > 0)
                    trace = client.get(f"/api/cases/{example['id']}").raise_for_status().json()
                    assert len(trace["events"]) == example["event_count"] and trace["labels"] == example["labels"]
                if family == "TRAIL":
                    trail_labels += sum(case["labels"]["annotated_error_count"] for case in cases)
                counts[family] += case_count
            assert counts[family] == expected_rows, (family, counts[family])
            print(family, expected_subsets, counts[family], flush=True)
        print("总入库记录", sum(counts.values()), "TRAIL 原作者错误标注", trail_labels, flush=True)


if __name__ == "__main__":
    main()
