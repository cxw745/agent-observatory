import argparse
import importlib.util
import json
import os
import sys
from pathlib import Path


def run_who_when(payload: dict, directory: Path) -> dict:
    import ag2tracer

    methods = {"who_all": ag2tracer.all_at_once, "who_stepwise": ag2tracer.step_by_step, "who_binary": ag2tracer.binary_search}
    trace = {"question": payload["task"], "history": [{"role": event["actor"], "content": event["content"]} for event in payload["events"]]}
    result = methods[payload["algorithm"]](trace, model=f"openai/{os.environ['OBS_MODEL_NAME']}", max_tokens=4096)
    raw = result.to_dict()
    (directory / "native_result.json").write_text(json.dumps(raw, ensure_ascii=False, indent=2))
    if not 0 <= result.step_number < len(payload["events"]):
        raise ValueError(f"算法返回的步骤不在输入范围内：{result.step_number}")
    event = payload["events"][result.step_number]
    return {"cause": result.reason, "component": result.agent_name, "critical_step": event["step"],
            "evidence_ids": [event["event_id"]], "explanation": result.reason,
            "native_step": result.step_number, "step_base": 0, "input_scope": "agent",
            "source": "ag2tracer 0.1.1", "native_result": raw}


def run_agentrx(payload: dict, directory: Path) -> dict:
    root = Path(__file__).resolve().parents[2] / "vendor/AgentRx"
    sys.path.insert(0, str(root))
    from agentrx.invariants.domain_registry import DomainConfig, register_domain
    from agentrx.invariants.static_invariant_generator import StaticInvariantGenerator
    from agentrx.invariants.dynamic_invariant_generator import DynamicInvariantGenerator
    from agentrx.ir.trajectory_ir import validate_ir
    from agentrx.judge import judge

    spec = importlib.util.spec_from_file_location("agentrx_pipeline", root / "run.py")
    pipeline = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(pipeline)
    domain = "observatory"
    actors = list(dict.fromkeys(event["actor"] for event in payload["events"]))
    register_domain(domain, DomainConfig(name=domain, ir_converter_name="magentic_ir", tools_list=actors))
    trajectory = {"trajectory_id": payload["run_id"], "instruction": payload["task"], "steps": [
        {"index": index, "substeps": [{"sub_index": 1, "role": event["actor"], "content": event["content"]}]}
        for index, event in enumerate(payload["events"], start=1)
    ]}
    validate_ir(trajectory)
    ir_path = directory / "trajectory_ir.json"
    ir_path.write_text(json.dumps([trajectory], ensure_ascii=False, indent=2))
    static_path = directory / "static_invariants.json"
    generator = StaticInvariantGenerator(traj_for_enums=trajectory, tools_list=actors, tools_structure=None,
                                         domain=domain, policy_document_path="", out_path=str(static_path),
                                         include_nl_check=True, endpoint="azure")
    generator.run()
    dynamic_directory = directory / "dynamic_invariants"
    dynamic = DynamicInvariantGenerator(out_dir=str(dynamic_directory), static_invariants_path=str(static_path),
                                        domain=domain, tools_list=actors, include_nl_check=True, endpoint="azure")
    dynamic.run_from_ir_data([trajectory], source_label=str(ir_path))
    generated = json.loads((dynamic_directory / f"out_{payload['run_id']}.json").read_text())
    parse_errors = [record["parse_error"] for record in generated["per_step_outputs"] if record["parse_error"]]
    if parse_errors:
        raise ValueError(f"约束生成未产生有效结构：{parse_errors}")
    checker_directory = pipeline.run_check(str(ir_path), str(directory), domain, "azure", str(static_path), str(dynamic_directory))
    violations_path = Path(checker_directory) / payload["run_id"] / f"violations_{domain}.json"
    violations = json.loads(violations_path.read_text())
    judge.DOMAIN = domain
    judge.ENDPOINT_USED = "azure"
    judge.PROMPT_MODE = "checklist"
    judge.EXECUTION_MODE = "violations-after"
    judge.USE_GROUND_TRUTH = False
    client = judge.get_llm_judge_class()(api_version="local", model_name=os.environ["OBS_MODEL_NAME"],
                                       model_version="local", deployment_name=os.environ["OBS_MODEL_NAME"])
    prediction = client.judge_response(payload["run_id"], trajectory["steps"], invariants_violation_context=violations)
    (directory / "judge_response.json").write_text(client.last_response.model_dump_json(indent=2))
    native_step = prediction.step_number
    if native_step == -1 or prediction.failure_case.value == 0:
        event = None
    else:
        if not 1 <= native_step <= len(payload["events"]):
            raise ValueError(f"算法返回的步骤不在输入范围内：{native_step}")
        event = payload["events"][native_step - 1]
    return {"cause": prediction.description, "category": prediction.failure_case.name,
            "category_id": prediction.failure_case.value, "component": event["actor"] if event else None,
            "critical_step": event["step"] if event else None, "native_step": native_step, "step_base": 1,
            "localization_status": "located" if event else "not_identified",
            "evidence_ids": [event["event_id"]] if event else [], "explanation": prediction.description,
            "violation_count": len(violations), "violations": violations, "input_scope": "agent",
            "source": "AgentRx 7a18c79 / 原生步骤从1开始", "component_basis": "actor_at_predicted_step"}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    arguments = parser.parse_args()
    payload = json.loads(arguments.input.read_text())
    directory = arguments.output.parent
    result = run_agentrx(payload, directory) if payload["algorithm"] == "agentrx" else run_who_when(payload, directory)
    arguments.output.write_text(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
