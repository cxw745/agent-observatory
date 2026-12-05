import json
import shutil
import socket
from pathlib import Path

import pandas as pd
from autogen_agentchat.agents import AssistantAgent
from autogen_agentchat.base import TaskResult
from autogen_agentchat.teams import MagenticOneGroupChat
from autogen_ext.models.openai import OpenAIChatCompletionClient

from backend.config import settings
from backend.execution.tools import TaskTools
from backend.model_catalog import model_for_run
from backend.schemas import Event
from backend.stages.registry import Context
from backend.store import now


def check_report(context: Context, report: Path) -> dict:
    group_column = context.run["config"]["group_column"]
    reference_verified = False
    for event in context.store.events(context.run["id"], kind="tool_result"):
        if event.payload["return_code"] != 0:
            continue
        if event.actor == "count":
            reference_verified = False
        if event.actor == "verify":
            output = json.loads(event.payload["stdout"])
            reference_verified = output["result"]["matches_reference"]

    actual = None
    correct = False
    if report.exists():
        source = pd.read_csv(context.run["config"]["source_path"])
        expected = source.groupby(group_column, dropna=False).size().reset_index(name="count")
        actual_frame = pd.read_csv(report).sort_values(group_column).reset_index(drop=True)
        correct = actual_frame.equals(expected)
        actual = json.loads(actual_frame.to_json(orient="records", double_precision=15))
    return {"report_created": actual is not None, "report_matches_input": correct, "task_correct": correct and reference_verified,
            "reference_verified": reference_verified, "actual_groups": actual,
            "report_path": str(report) if actual is not None else None}


async def execute_workflow(context: Context, tools: TaskTools) -> dict:
    steps = context.run["config"]["steps"]
    context.store.add_event(context.run["id"], Event(source="agent", kind="workflow_plan", actor="workflow",
                                                    content=json.dumps(steps), timestamp=now(), payload={"purpose": "execution"}))
    for action in steps:
        result = json.loads(await tools.execute(action, context.run["config"]["group_column"]))
        if result["return_code"] != 0:
            error_lines = result["stderr"].strip().splitlines()
            reason = error_lines[-1] if error_lines else f"工具退出码 {result['return_code']}"
            return {"workflow_completed": False, "stop_reason": reason}
    return {"workflow_completed": True, "stop_reason": "选定工具步骤全部执行完成"}


async def execute_model(context: Context, tools: TaskTools) -> dict:
    run_id = context.run["id"]
    model = OpenAIChatCompletionClient(
        model=model_for_run(context.run).name, base_url=context.model_base_url, api_key="local", timeout=None, max_retries=0,
        model_info={"vision": False, "function_calling": True, "json_output": True, "family": "unknown", "structured_output": False},
    )
    analyst = AssistantAgent("DataAgent", model_client=model,
                             tools=[tools.inspect_table, tools.count_groups, tools.check_reference_service],
                             description="实际读取输入文件、查询参考服务并调用工具生成统计报告。",
                             system_message="你负责实际读取表格、调用参考服务并运行统计工具。所有数值来自真实工具结果。工具失败时报告错误和未完成内容。")
    reviewer = AssistantAgent("ReportAgent", model_client=model,
                              tools=[tools.count_groups, tools.verify_report],
                              description="使用工具实际生成和核对report.csv，随后给出中文结果说明。",
                              system_message="生成报告文件时调用count_groups，核对报告时调用verify_report，以实际工具回执判断是否完成。全部任务要求满足后，简短汇报文件路径、统计结果和核对结论；工具失败则说明实际错误和未完成内容。")
    if context.run["config"].get("agent_strategy", "magentic_one") == "single":
        runner = AssistantAgent(
            "AuditAgent", model_client=model, tools=[tools.count_groups, tools.verify_report, tools.inspect_table],
            system_message="先调用count_groups生成报告，再调用verify_report核对报告。根据工具返回说明实际结论。",
            max_tool_iterations=4, reflect_on_tool_use=True,
        )
    else:
        runner = MagenticOneGroupChat([analyst, reviewer], model_client=model, max_turns=settings.agent_max_turns)
    final_result = None
    try:
        async for item in runner.run_stream(task=context.run["task"]):
            if isinstance(item, TaskResult):
                final_result = item
            else:
                record = item.model_dump(mode="json")
                context.store.add_event(run_id, Event(source="agent", kind=record["type"], actor=record["source"],
                                                      content=json.dumps(record["content"], ensure_ascii=False) if not isinstance(record["content"], str) else record["content"],
                                                      step=tools.step, timestamp=now(), payload={"native_message": record, "purpose": "execution"}))
    finally:
        await model.close()
    final_message = final_result.messages[-1].content
    return {"stop_reason": final_result.stop_reason, "final_answer": final_message if isinstance(final_message, str) else None}


async def execute_task(context: Context, params: dict) -> dict:
    run_id = context.run["id"]
    config = context.run["config"]
    directory = context.store.directory / "runs" / run_id
    original = Path(config["source_path"])
    input_file = directory / "input.csv"
    shutil.copyfile(original, input_file)
    scenario = config["scenario"]
    if scenario == "permission_denied":
        input_file.chmod(0)
    elif scenario == "missing_file":
        input_file.unlink()
    reference_url = f"{settings.gateway_base_url}/api/reference/table/{run_id}"
    with socket.socket() as reserve:
        if scenario == "service_unavailable":
            reserve.bind(("127.0.0.1", 0))
            port = reserve.getsockname()[1]
            reference_url = f"http://127.0.0.1:{port}/reference"
        context.store.update_run(run_id, "running", "unknown", {"scenario": scenario})
        tools = TaskTools(context.store, run_id, directory, reference_url, scenario)
        workflow = config.get("execution_mode") == "workflow"
        execution = await execute_workflow(context, tools) if workflow else await execute_model(context, tools)
    summary = {**check_report(context, directory / "report.csv"), **execution,
               "collector": "agentsight+strace" if settings.agentsight_binary else "strace",
               "reference_url": reference_url, "tool_calls": tools.step,
               "scenario": scenario}
    if workflow:
        steps = config["steps"]
        summaries_match = ("count" not in steps or summary["report_matches_input"]) and ("verify" not in steps or summary["reference_verified"])
        summary["task_correct"] = execution["workflow_completed"] and summaries_match
    decisions = context.store.events(run_id, kind="policy_decision")
    if decisions:
        summary["policy_result"] = decisions[-1].payload["decision"]
    return summary
