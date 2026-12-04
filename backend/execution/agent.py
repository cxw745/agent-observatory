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
from backend.schemas import Event
from backend.stages.registry import Context
from backend.store import now


async def execute_task(context: Context, params: dict) -> dict:
    run_id = context.run["id"]
    directory = context.store.directory / "runs" / run_id
    original = Path(context.run["config"]["source_path"])
    shutil.copyfile(original, directory / "input.csv")
    scenario = context.run["config"]["scenario"]
    if scenario == "permission_denied":
        (directory / "input.csv").chmod(0)
    elif scenario == "missing_file":
        (directory / "input.csv").unlink()
    reference_url = f"{settings.gateway_base_url}/api/reference/table/{run_id}"
    if scenario == "service_unavailable":
        with socket.socket() as connection:
            connection.bind(("127.0.0.1", 0))
            port = connection.getsockname()[1]
        reference_url = f"http://127.0.0.1:{port}/reference/iris"
    context.store.update_run(run_id, "running", "unknown", {"scenario": scenario})
    tools = TaskTools(context.store, run_id, directory, reference_url)
    model = OpenAIChatCompletionClient(
        model=settings.model_name, base_url=context.model_base_url, api_key="local", timeout=None, max_retries=0,
        model_info={"vision": False, "function_calling": True, "json_output": True, "family": "unknown", "structured_output": True},
    )
    analyst = AssistantAgent("DataAgent", model_client=model,
                             tools=[tools.inspect_table, tools.count_groups, tools.check_reference_service],
                             description="实际读取输入文件、查询参考服务并调用工具生成统计报告。",
                             system_message="你负责实际读取表格、调用参考服务并运行统计工具。所有数值来自真实工具结果。工具失败时报告错误和未完成内容。")
    reviewer = AssistantAgent("ReportAgent", model_client=model,
                              tools=[tools.count_groups, tools.verify_report],
                              description="使用工具实际生成和核对report.csv，随后给出中文结果说明。",
                              system_message="生成报告文件时调用count_groups，核对报告时调用verify_report，以实际工具回执判断是否完成。全部任务要求满足后，简短汇报文件路径、统计结果和核对结论；工具失败则说明实际错误和未完成内容。")
    team = MagenticOneGroupChat([analyst, reviewer], model_client=model, max_turns=settings.agent_max_turns)
    final_result = None
    try:
        async for item in team.run_stream(task=context.run["task"]):
            if isinstance(item, TaskResult):
                final_result = item
            else:
                record = item.model_dump(mode="json")
                context.store.add_event(run_id, Event(source="agent", kind=record["type"], actor=record["source"],
                                                      content=json.dumps(record["content"], ensure_ascii=False) if not isinstance(record["content"], str) else record["content"],
                                                      step=tools.step, timestamp=now(), payload={"native_message": record, "purpose": "execution"}))
    finally:
        await model.close()
    report = directory / "report.csv"
    group_column = context.run["config"]["group_column"]
    expected = pd.read_csv(original).groupby(group_column, dropna=False).size().reset_index(name="count").sort_values(group_column).reset_index(drop=True)
    correct = False
    actual = None
    if report.exists():
        actual_frame = pd.read_csv(report).sort_values(group_column).reset_index(drop=True)
        correct = actual_frame.equals(expected)
        actual = actual_frame.to_dict(orient="records")
    reference_verified = any(event.kind == "tool_result" and event.actor in {"reference", "verify"} and event.payload["return_code"] == 0
                             for event in context.store.events(run_id) if event.source == "tool")
    correct = correct and reference_verified
    summary = {"report_created": report.exists(), "task_correct": correct, "reference_verified": reference_verified, "actual_groups": actual,
               "report_path": str(report) if report.exists() else None,
               "stop_reason": final_result.stop_reason, "collector": "agentsight+strace" if settings.agentsight_binary else "strace",
               "reference_url": reference_url, "tool_calls": tools.step}
    context.store.update_run(run_id, "completed", "succeeded" if correct else "failed", summary)
    return summary
