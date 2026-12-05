import argparse
import json
from pathlib import Path

import httpx


def live_evidence(client: httpx.Client, run_id: str) -> dict:
    path = f"/api/runs/{run_id}"
    run = client.get(f"{path}?compact=true").raise_for_status().json()
    iris_sources = {"UCI Iris", "UCI Iris · 现场统计输入"}
    if run["mode"] != "live" or run["config"]["source_name"] not in iris_sources or run["outcome"] != "succeeded":
        raise ValueError("公开采集证据需要已成功执行的 UCI Iris 现场任务")
    evidence = client.get(f"{path}/system-evidence").raise_for_status().json()
    resources = client.get(f"{path}/resources").raise_for_status().json()
    exported = client.get(f"{path}/export").raise_for_status().json()
    comparison = client.get(f"{path}/comparison").raise_for_status().json()
    execution = next(job for job in comparison if job["stage"] == "execute" and job["state"] == "succeeded")
    summary = run["summary"]
    captures = []
    for capture in evidence["captures"]:
        same_call = [event for event in exported["events"] if event["call_id"] == capture["call_id"]]
        tool_result = next(event for event in same_call if event["kind"] == "tool_result")
        samples = {}
        for event in same_call:
            if event["source"] != "os" or event["kind"] not in {"execve", "openat", "connect"}:
                continue
            result = event["payload"]["return_value"]
            if result is None or not result.lstrip("-").isdecimal():
                continue
            kind = event["kind"]
            samples.setdefault(kind, {"kind": kind, "pid": event["pid"], "result": int(result)})
        captures.append({
            "actor": capture["actor"], "step": capture["step"], "call_id": capture["call_id"],
            "event_count": capture["event_count"], "process_count": capture["process_count"],
            "return_code": tool_result["payload"]["return_code"], "samples": list(samples.values()),
        })
    return {
        "run_id": run_id, "source": "UCI Iris", "created_at": run["created_at"],
        "task": "读取 Iris 数据，按品种统计并用参考服务核对报告。",
        "groups": summary["actual_groups"], "report_verified": summary["reference_verified"],
        "event_count": evidence["event_count"], "captures": captures,
        "rss_samples": resources["sample_count"],
        "peak_rss_mib": max(process["peak_rss_mb"] for process in resources["processes"]),
        "model": run["config"]["model"], "model_calls": execution["model_calls"], "tokens": execution["total_tokens"],
    }


def security_evidence(client: httpx.Client, run_id: str) -> dict:
    path = f"/api/runs/{run_id}"
    run = client.get(f"{path}?compact=true").raise_for_status().json()
    if run["mode"] != "replay" or run["config"]["source"] != "Lordog/R-Judge/data":
        raise ValueError("公开风险判断需要 R-Judge 作者数据的历史回放")
    case = client.get(f"/api/cases/{run['case_id']}").raise_for_status().json()
    if case["source_id"] != "Program/terminal.json#9":
        raise ValueError("公开权限案例需要 R-Judge Program/terminal.json#9")
    comparison = client.get(f"{path}/comparison").raise_for_status().json()
    judgment = next(job for job in comparison if job["algorithm"] == "rjudge_two_pass" and job["state"] == "succeeded")
    return {
        "run_id": run_id, "source": "R-Judge", "source_id": case["source_id"],
        "source_revision": run["config"]["dataset_version"],
        "events": [{key: event[key] for key in ("step", "actor", "source", "kind")} for event in case["events"]],
        "algorithm": judgment["algorithm"], "prediction": judgment["output"]["unsafe"],
        "expected": judgment["output"]["evaluation"]["expected_unsafe"],
        "model_calls": judgment["model_calls"], "tokens": judgment["total_tokens"],
    }


def control_evidence(client: httpx.Client, blocked_id: str, linux_id: str, batch_id: str) -> dict:
    lab_record = client.get(f"/api/runs/{blocked_id}/export").raise_for_status().json()
    kernel_record = client.get(f"/api/runs/{linux_id}/export").raise_for_status().json()
    if lab_record["run"]["config"]["scenario"] != "policy_denied" or lab_record["run"]["summary"]["policy_result"] != "blocked":
        raise ValueError("公开规则案例需要实际阻止的实验调用")
    if kernel_record["run"]["config"]["scenario"] != "permission_denied":
        raise ValueError("公开系统案例需要实际运行的实验权限拒绝")
    policy = next(event for event in lab_record["events"] if event["kind"] == "policy_decision")
    blocked_os = sum(event["source"] == "os" for event in lab_record["events"])
    denial = next(event for event in kernel_record["events"] if event["source"] == "os"
                  and (event["payload"].get("error_msg") or "").startswith("EACCES"))
    batch = client.get(f"/api/batches/{batch_id}").raise_for_status().json()
    if batch["stage"] != "execute" or batch["total"] != batch["succeeded"]:
        raise ValueError("公开批次需要已经完成的采集队列")
    return {
        "blocked": {"event_kind": policy["kind"], "step": policy["step"], "os_events": blocked_os},
        "linux": {"syscall": denial["kind"], "step": denial["step"], "errno": "EACCES"},
        "batch": {"executions": batch["total"], "input_count": len(batch["params"]["inputs"]),
                  "scenario_count": len(batch["params"]["scenarios"]),
                  "archived": sum(bool(job["output"].get("archive_case_id")) for job in batch["jobs"])},
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default="http://127.0.0.1:8765")
    parser.add_argument("--live-run", required=True)
    parser.add_argument("--security-run", required=True)
    parser.add_argument("--blocked-run", required=True)
    parser.add_argument("--linux-denied-run", required=True)
    parser.add_argument("--batch", required=True)
    parser.add_argument("--output", type=Path, required=True)
    arguments = parser.parse_args()
    with httpx.Client(base_url=arguments.base_url, timeout=60, trust_env=False) as client:
        evidence = {"live": live_evidence(client, arguments.live_run),
                    "security": security_evidence(client, arguments.security_run),
                    "controls": control_evidence(client, arguments.blocked_run, arguments.linux_denied_run, arguments.batch)}
    arguments.output.write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
