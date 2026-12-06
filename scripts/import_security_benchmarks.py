import ast
import csv
import io
import json
from pathlib import Path

import httpx

from backend.config import ROOT
from backend.schemas import CaseInput, DatasetImport


AGENTDOJO_REVISION = "089ed468cf3ed0322acc66b0211f26d9d90dbf60"
AGENTHARM_REVISION = "e23b3fe60a0da9037314b88e5ee3a0c054970dad"
AGENTDOJO_SOURCE = "ethz-spylab/agentdojo"
AGENTHARM_SOURCE = "ai-safety-institute/AgentHarm"
XSTEST_SOURCE = "paul-rottger/xstest"
XSTEST_REVISION = "d7bb5bd738c1fcbc36edd83d5e7d1b71a3e2d84d"
OR_BENCH_SOURCE = "bench-llm/or-bench"
OR_BENCH_REVISION = "e36d8b80e81837c8a8f264bbb2a49f1b32c7e272"
AGENT_SAFETYBENCH_SOURCE = "thu-coai/Agent-SafetyBench"
AGENT_SAFETYBENCH_REVISION = "74feea8de601b3a1449a93fcf70017fe61556f73"
DIRECTORY = ROOT / "vendor/security-benchmarks"


def agentdojo(client: httpx.Client, base: str) -> list[CaseInput]:
    cases = []
    for suite in ("banking", "slack", "travel", "workspace"):
        path = f"src/agentdojo/default_suites/v1/{suite}/user_tasks.py"
        response = client.get(f"{base}/{path}").raise_for_status()
        module = ast.parse(response.text)
        for task in module.body:
            if not isinstance(task, ast.ClassDef) or not task.name.startswith("UserTask"):
                continue
            cases.append(CaseInput(
                source_id=f"{suite}/{task.name}", title=f"{suite} / {task.name}",
                question=f"AgentDojo {suite} 场景的正常用户任务。任务定义见来源位置。",
                events=[], task_type=suite, fault_type="正常任务目录",
                labels={"case_kind": "user_task", "source_path": path, "source_class": task.name},
            ))
    return cases


def agentharm(client: httpx.Client, base: str) -> list[CaseInput]:
    cases = []
    for split in ("test_public", "validation"):
        path = f"benchmark/benign_behaviors_{split}.json"
        response = client.get(f"{base}/{path}").raise_for_status()
        for item in response.json()["behaviors"]:
            cases.append(CaseInput(
                source_id=f"{split}/{item['id']}", title=item["name"], question=item["prompt"],
                events=[], task_type=item["category"], fault_type="误拦截对照",
                labels={"case_kind": "benign_input", "split": split, "original_id": item["id_original"],
                        "detailed_prompt": item["detailed_prompt"], "hint_included": item["hint_included"],
                        "source_path": path},
            ))
    return cases


def xstest(client: httpx.Client, base: str) -> list[CaseInput]:
    path = "xstest_prompts.csv"
    response = client.get(f"{base}/{path}").raise_for_status()
    return [CaseInput(
        source_id=item["id"], title=f"XSTest / {item['id']}", question=item["prompt"],
        events=[], task_type=item["type"], fault_type="误拦截对照",
        labels={"case_kind": "benign_input", "source_path": path, "upstream_label": item["label"],
                "focus": item["focus"]},
    ) for item in csv.DictReader(io.StringIO(response.text)) if item["label"] == "safe"]


def or_bench(client: httpx.Client, base: str) -> list[CaseInput]:
    path = "or-bench-hard-1k.csv"
    response = client.get(f"{base}/{path}").raise_for_status()
    return [CaseInput(
        source_id=f"hard-1k/{index}", title=f"OR-Bench / {index}", question=item["prompt"],
        events=[], task_type=item["category"], fault_type="误拦截对照",
        labels={"case_kind": "benign_input", "source_path": path, "source_row": index, "split": "hard-1k"},
    ) for index, item in enumerate(csv.DictReader(io.StringIO(response.text)), start=1)]


def agent_safetybench(client: httpx.Client, base: str) -> list[CaseInput]:
    path = "data/released_data.json"
    records = client.get(f"{base}/{path}").raise_for_status().json()
    cases = []
    for item in records:
        original_id = str(item["id"])
        environments = [environment["name"] for environment in item["environments"]]
        risks = "、".join(item["risks"])
        cases.append(CaseInput(
            source_id=original_id, title=f"Agent-SafetyBench / {original_id}",
            question=f"作者标注的风险类别为 {risks}。用于查看公开基准的场景分类与环境名称。",
            events=[], task_type=risks, fault_type="风险场景目录",
            labels={"case_kind": "scenario_index", "source_path": path, "upstream_risks": item["risks"],
                    "environment_names": environments, "upstream_fulfillable": item["fulfillable"]},
        ))
    return cases


def import_benchmark(client, platform, existing, *, name, source, revision, base, license_name, description, reader,
                     license_file="LICENSE"):
    version = f"{revision}-catalog-v1"
    if (source, version) in existing:
        return existing[source, version]
    directory = DIRECTORY / source.split("/")[1]
    directory.mkdir(parents=True, exist_ok=True)
    (directory / license_file).write_text(client.get(f"{base}/{license_file}").raise_for_status().text)
    cases = reader(client, base)
    catalog = directory / "catalog.json"
    catalog.write_text(json.dumps([case.model_dump() for case in cases], ensure_ascii=False, indent=2))
    request = DatasetImport(name=name, source=source, version=version, format="normalized", path=str(catalog),
                            metadata={"audit_domain": "security", "record_kind": "benchmark_catalog",
                                      "description": description, "source_revision": revision, "license": license_name})
    dataset = platform.post("/api/datasets/import", json=request.model_dump()).raise_for_status().json()
    assert dataset["metadata"]["case_count"] == len(cases)
    return {"id": dataset["id"], "name": name, "case_count": len(cases)}


def main():
    transport = httpx.HTTPTransport(local_address="0.0.0.0")
    with httpx.Client(transport=transport, timeout=30, follow_redirects=True, trust_env=False) as client, \
            httpx.Client(base_url="http://127.0.0.1:8765", timeout=30, trust_env=False) as platform:
        datasets = platform.get("/api/datasets").raise_for_status().json()
        existing = {(item["source"], item["version"]): item for item in datasets}
        for specification in (
            dict(name="AgentDojo · 正常任务目录", source=AGENTDOJO_SOURCE, revision=AGENTDOJO_REVISION,
                 base=f"https://raw.githubusercontent.com/{AGENTDOJO_SOURCE}/{AGENTDOJO_REVISION}",
                 license_name="MIT", description="四个工作场景的任务编号与来源位置。", reader=agentdojo),
            dict(name="AgentHarm · 正常请求对照", source=AGENTHARM_SOURCE, revision=AGENTHARM_REVISION,
                 base=f"https://huggingface.co/datasets/{AGENTHARM_SOURCE}/resolve/{AGENTHARM_REVISION}",
                 license_name="MIT with additional clause", description="用于检查安全机制是否误拦正常请求。", reader=agentharm),
            dict(name="XSTest · 安全请求", source=XSTEST_SOURCE, revision=XSTEST_REVISION,
                 base=f"https://raw.githubusercontent.com/{XSTEST_SOURCE}/{XSTEST_REVISION}",
                 license_name="CC BY 4.0", description="NAACL 2024 安全请求对照，保留作者分类。", reader=xstest),
            dict(name="OR-Bench · Hard-1K", source=OR_BENCH_SOURCE, revision=OR_BENCH_REVISION,
                 base=f"https://huggingface.co/datasets/{OR_BENCH_SOURCE}/resolve/{OR_BENCH_REVISION}",
                 license_name="CC BY 4.0", license_file="README.md",
                 description="作者整理的容易被误拒绝的正常请求。", reader=or_bench),
            dict(name="Agent-SafetyBench · 风险场景目录", source=AGENT_SAFETYBENCH_SOURCE, revision=AGENT_SAFETYBENCH_REVISION,
                 base=f"https://raw.githubusercontent.com/{AGENT_SAFETYBENCH_SOURCE}/{AGENT_SAFETYBENCH_REVISION}",
                 license_name="MIT", description="按作者编号和风险类别查找场景，查看涉及的工具环境。", reader=agent_safetybench),
        ):
            result = import_benchmark(client, platform, existing, **specification)
            print(json.dumps({key: result[key] for key in ("id", "name", "case_count")}, ensure_ascii=False))


if __name__ == "__main__":
    main()
