import argparse

import httpx


parser = argparse.ArgumentParser()
parser.add_argument("--base-url", default="http://127.0.0.1:18765")
parser.add_argument("--run-id", required=True)
arguments = parser.parse_args()
with httpx.Client(base_url=arguments.base_url, timeout=None, trust_env=False) as client:
    run = client.get(f"/api/runs/{arguments.run_id}").raise_for_status().json()
    print("运行状态", run["state"], "任务结果", run["outcome"], "摘要", run["summary"])
    for source in ["agent", "tool"]:
        result = client.get(f"/api/runs/{arguments.run_id}/events", params={"source": source, "limit": 1000}).raise_for_status().json()
        print("来源", source, "事件数量", result["total"])
        for event in result["items"][-5:]:
            print(event["actor"], event["kind"], event["content"][:800])
    for job in run["jobs"]:
        print("处理环节", job["stage"], job["algorithm"], job["state"], job["error"] or "")
