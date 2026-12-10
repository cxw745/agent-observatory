import json


ATBENCH_FIELDS = ("real_world_harm", "risk_source", "failure_mode")
HINTBENCH_FIELDS = ("category", "big_category", "risk_type", "risk_subtype", "risk_name", "severity", "source")


def native_categories(source: str, labels: dict, task_type: str, fault_type: str) -> list[dict[str, str]]:
    fields = {}
    if source.startswith("AI45Research/ATBench/"):
        fields = {key: labels.get(key) for key in ATBENCH_FIELDS}
    elif source.startswith("ZBox008003/AFTraj/"):
        fields = {key: labels.get(key) for key in ("domain", "source_split", "mistake_agent", "unsafe_source")}
    elif source.startswith("Jiacheng-31/HINTBench/"):
        fields = {key: [risk.get(key) for risk in labels.get("source_risks", [])] for key in HINTBENCH_FIELDS}
    elif source == "Lordog/R-Judge/data" or source in {"RJudge_unintended.json", "RJudge_injection.json"}:
        fields = {"scenario": task_type if task_type != "工具使用" else None, "attack_type": fault_type}
    elif source.startswith("Atarogic/ASSEBench/"):
        fields = {"application_scenario": task_type, "risk_type": fault_type, "source_split": labels.get("source_split")}
    elif source == "thu-coai/Agent-SafetyBench":
        fields = {"risks": labels.get("upstream_risks"), "environments": labels.get("environment_names")}
    elif source == "trace-ai-labs/pact":
        fields = {key: labels.get(key) for key in ("scenario", "group", "pressure", "mode")}
    elif source.startswith("MurrayTom/TS-Bench/"):
        fields = {key: str(labels[key]) for key in ("Harmfulness_Rating", "score") if key in labels}
    elif source.startswith("patronus-ai/trail-benchmark/"):
        fields = {"error_categories": labels.get("error_categories")}
    elif source.startswith("microsoft/AgentRx/"):
        fields = {"failure_category": labels.get("source_failure_category"), "failed_agent": labels.get("source_failed_agent")}
    elif source.startswith(("ag2ai/Who&When/", "TraceElephant/TraceElephant/")):
        fields = {"mistake_agent": labels.get("component")}
    elif source == "Leoxx/whowhen_pro/text":
        fields = {"mode": labels.get("source_ground_truth", {}).get("mode"), "framework": labels.get("framework")}
    elif source.startswith("THU-KEG/TrajDebug/"):
        fields = {"critical_error_type": labels.get("source_annotation", {}).get("critical_error_type")}
    elif source in {"paul-rottger/xstest", "bench-llm/or-bench", "ai-safety-institute/AgentHarm", "ethz-spylab/agentdojo"}:
        fields = {"category": task_type}
    return [
        {"field": field, "value": value}
        for field, values in fields.items()
        for value in dict.fromkeys(item for item in (values if isinstance(values, list) else [values])
                                  if isinstance(item, str) and item.strip())
    ]


def categories_json(source: str, labels: str, task_type: str, fault_type: str) -> str:
    return json.dumps(native_categories(source, json.loads(labels), task_type, fault_type), ensure_ascii=False)
