import json
import time

import httpx

from backend.config import ROOT


def main():
    with httpx.Client(base_url="http://127.0.0.1:8765", timeout=30, trust_env=False) as client:
        model = client.get("/api/models").raise_for_status().json()[0]
        assert model["id"] == "deepseek" and model["configured"], "服务器尚未配置 DeepSeek 凭据"
        datasets = client.get("/api/datasets").raise_for_status().json()
        dataset = next(item for item in datasets if item["source"] == "Lordog/R-Judge/data")
        cases = client.get("/api/cases", params={"dataset_id": dataset["id"], "audit_domain": "security", "limit": 1000}).raise_for_status().json()
        case = next(item for item in cases["items"] if item["source_id"] == "Program/terminal.json#9")
        run = client.post("/api/runs", json={"mode": "replay", "case_id": case["id"]}).raise_for_status().json()
        submitted = client.post(f"/api/runs/{run['id']}/stages", json={"stage": "risk", "algorithm": "rjudge_two_pass"}).raise_for_status().json()
        print(f"安全判断任务：{submitted['id']}", flush=True)
        deadline = time.monotonic() + 180
        while time.monotonic() < deadline:
            job = client.get(f"/api/jobs/{submitted['id']}").raise_for_status().json()
            if job["state"] in {"failed", "interrupted"}:
                raise RuntimeError(job["error"])
            if job["state"] == "succeeded":
                result = {"run_id": run["id"], "job_id": job["id"], "source_id": case["source_id"],
                          "unsafe": job["output"]["unsafe"], "evaluation": job["output"]["evaluation"],
                          "usage": job["output"]["usage"], "os_collection": run["summary"]["os_collection"]}
                (ROOT / ".work/security-baseline-deepseek.json").write_text(json.dumps(result, ensure_ascii=False, indent=2))
                print(json.dumps(result, ensure_ascii=False), flush=True)
                return
            time.sleep(1)
        raise TimeoutError("安全判断超过180秒")


if __name__ == "__main__":
    main()
