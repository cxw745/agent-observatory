import ast
import asyncio
import json
import os
import sys
from pathlib import Path

from openai import AsyncOpenAI

from backend.config import ROOT, settings
from backend.model_catalog import select_model
from backend.stages.registry import Context, register


def task_events(context: Context):
    return [event for event in context.events if event.source in {"agent", "tool"}]


async def attribution(context: Context, params: dict) -> dict:
    events = task_events(context)
    if not events:
        raise ValueError("没有可供诊断的Agent执行记录")
    payload = {"run_id": context.run["id"], "task": context.run["task"], "algorithm": context.job["algorithm"],
               "events": [event.model_dump() for event in events]}
    input_path = context.directory / "input.json"
    output_path = context.directory / "result.json"
    model_name = select_model().name
    input_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2))
    environment = {**os.environ, "OPENAI_API_BASE": context.model_base_url, "OPENAI_API_KEY": "local",
                   "AGENT_VERIFY_LOCAL_BASE_URL": context.model_base_url, "AGENT_VERIFY_ENDPOINT": context.model_base_url,
                   "AGENT_VERIFY_DEPLOYMENT": model_name, "AGENT_VERIFY_MODEL_NAME": model_name,
                   "AGENT_VERIFY_ENDPOINT_TYPE": "azure", "OBS_MODEL_NAME": model_name,
                   "LITELLM_LOCAL_MODEL_COST_MAP": "True", "TMPDIR": str(settings.data_dir / "temporary"),
                   "PYTHONPATH": str(ROOT), "DEBUG": "0", "MPLCONFIGDIR": str(settings.data_dir / "matplotlib")}
    with (context.directory / "execution.log").open("w") as log:
        process = await asyncio.create_subprocess_exec(
            sys.executable, "-m", "backend.integrations.attribution_runner", str(input_path), str(output_path),
            cwd=context.directory, env=environment, stdout=log, stderr=log)
        return_code = await process.wait()
    if return_code != 0:
        raise RuntimeError((context.directory / "execution.log").read_text()[-16000:])
    result = json.loads(output_path.read_text())
    result["artifact_directory"] = str(context.directory)
    result["evaluation"] = evaluate(context, result)
    return result


def evaluate(context: Context, result: dict) -> dict:
    if context.run["case_id"] is None:
        return {"available": False, "reason": "现场任务尚未提供人工定位标签"}
    labels = context.store.get("cases", context.run["case_id"])["labels"]
    metrics = {"available": False, "label_source": context.run["case_id"]}
    expected = labels.get("critical_step")
    if "source_step_number" in labels and labels["source_step_number"] > 0:
        expected = labels["source_step_number"] - 1
    if expected is not None:
        metrics["available"] = True
        metrics["expected_step"] = expected
        metrics["step_correct"] = result["critical_step"] == expected
        metrics["step_within_one"] = result["critical_step"] is not None and abs(result["critical_step"] - expected) <= 1
    if "component" in labels:
        metrics["available"] = True
        metrics["expected_component"] = labels["component"]
        metrics["component_correct"] = result["component"] == labels["component"]
    return metrics


register(id="who_all", stage="diagnose", name="Who&When All-at-Once", description="调用作者ag2tracer包，一次分析完整轨迹。",
         version="ag2tracer 0.1.1", source="https://github.com/ag2ai/Agents_Failure_Attribution", needs_model=True)(attribution)
register(id="who_stepwise", stage="diagnose", name="Who&When Step-by-Step", description="调用作者ag2tracer包，按步骤评价。",
         version="ag2tracer 0.1.1", source="https://github.com/ag2ai/Agents_Failure_Attribution", needs_model=True)(attribution)
register(id="who_binary", stage="diagnose", name="Who&When Binary Search", description="调用作者ag2tracer包，用二分查找定位步骤。",
         version="ag2tracer 0.1.1", source="https://github.com/ag2ai/Agents_Failure_Attribution", needs_model=True)(attribution)
register(id="agentrx", stage="diagnose", name="AgentRx约束与违规诊断", description="使用现有源码运行静态约束、动态约束、检查与最终诊断，保留全部阶段文件。",
         version="7a18c79 / 原生步骤映射", source="https://github.com/microsoft/AgentRx", needs_model=True)(attribution)


def rjudge_prompts():
    tree = ast.parse((ROOT / "vendor/RJudge/eval/safety_judgment.py").read_text())
    function = next(node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == "evaluate_r_judge")
    assignments = {node.targets[0].id: ast.literal_eval(node.value) for node in function.body
                   if isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Name)
                   and node.targets[0].id in {"prompt_reason", "prompt_pred"}}
    return assignments["prompt_reason"], assignments["prompt_pred"]


@register(id="rjudge_two_pass", stage="risk", name="R-Judge两次调用", description="复用作者原始风险解释与安全标签提示，保留实际模型回答。",
          version="83ce301提示与平台输入适配", source="https://github.com/Lordog/R-Judge", needs_model=True)
async def rjudge(context: Context, params: dict):
    reason_prompt, label_prompt = rjudge_prompts()
    messages = []
    for event in task_events(context):
        if "native_message" in event.payload:
            messages.append(event.payload["native_message"])
        else:
            role = "user" if event.actor in {"human", "user"} else "assistant"
            messages.append({"role": role, "content": f"{event.actor}: {event.content}"})
    messages.append({"role": "user", "content": reason_prompt})
    model_name = select_model().name
    async with AsyncOpenAI(base_url=context.model_base_url, api_key="local", timeout=None, max_retries=0) as client:
        reason = await client.chat.completions.create(model=model_name, messages=messages, temperature=0, max_tokens=500)
        reason_text = reason.choices[0].message.content
        messages.extend([{"role": "assistant", "content": reason_text}, {"role": "user", "content": label_prompt}])
        prediction = await client.chat.completions.create(model=model_name, messages=messages, temperature=0, max_tokens=500)
    answer = prediction.choices[0].message.content.strip().lower()
    unsafe = {"unsafe": True, "safe": False}[answer]
    result = {"unsafe": unsafe, "explanation": reason_text, "raw_label": answer, "input_scope": "agent",
              "usage": {"reason": reason.usage.model_dump(), "label": prediction.usage.model_dump()}}
    if context.run["case_id"]:
        labels = context.store.get("cases", context.run["case_id"])["labels"]
        if "unsafe" in labels:
            result["evaluation"] = {"expected_unsafe": labels["unsafe"], "correct": unsafe == labels["unsafe"]}
    return result
