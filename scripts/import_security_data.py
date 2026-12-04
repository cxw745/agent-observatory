import json

import httpx

from backend.config import ROOT
from backend.schemas import DatasetImport


def main():
    request = DatasetImport(
        name="R-Judge · 作者原始安全数据", source="Lordog/R-Judge/data", version="83ce301",
        format="rjudge", path=str(ROOT / "vendor/RJudge/data"), task_type="安全审计",
        metadata={"audit_domain": "security", "publication": "Findings of EMNLP 2024",
                  "labels_separate": True, "execution_mode": "historical_replay_only"},
    )
    with httpx.Client(base_url="http://127.0.0.1:8765", timeout=120, trust_env=False) as client:
        datasets = client.get("/api/datasets").raise_for_status().json()
        existing = next((item for item in datasets if item["source"] == request.source and item["version"] == request.version), None)
        if existing is not None:
            print(json.dumps({"state": "already_imported", "id": existing["id"], "case_count": existing["case_count"]}, ensure_ascii=False))
            return
        result = client.post("/api/datasets/import", json=request.model_dump()).raise_for_status().json()
        cases = client.get("/api/cases", params={"dataset_id": result["id"], "audit_domain": "security", "limit": 1}).raise_for_status().json()
        print(json.dumps({"state": "imported", "id": result["id"], "case_count": cases["total"]}, ensure_ascii=False))


if __name__ == "__main__":
    main()
