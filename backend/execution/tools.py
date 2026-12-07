import asyncio
import json
import os
import sys
from dataclasses import asdict
from datetime import timezone
from pathlib import Path
from uuid import uuid4

from stracetools import StraceParser

from backend.config import ROOT, settings
from backend.schemas import Event
from backend.store import Store, now


class TaskTools:
    def __init__(self, store: Store, run_id: str, directory: Path, reference_url: str, scenario: str = "normal"):
        self.store = store
        self.run_id = run_id
        self.directory = directory
        self.reference_url = reference_url
        self.scenario = scenario
        self.step = 0
        self.execution_lock = asyncio.Lock()

    async def inspect_table(self) -> str:
        """实际读取输入CSV，返回字段、记录数与前五条数据。"""
        return await self.execute("inspect")

    async def count_groups(self, column: str) -> str:
        """按指定字段统计记录数量，实际生成report.csv并返回文件路径。"""
        return await self.execute("count", column=column)

    async def check_reference_service(self) -> str:
        """实际请求参考服务，获取原始数据的分组计数。"""
        return await self.execute("reference")

    async def verify_report(self, column: str) -> str:
        """实际读取report.csv并查询参考服务，核对文件中的分组计数。"""
        return await self.execute("verify", column=column)

    async def execute(self, action: str, column: str = "species") -> str:
        async with self.execution_lock:
            return await self.execute_tool(action, column)

    async def execute_tool(self, action: str, column: str) -> str:
        call_id = uuid4().hex
        self.step += 1
        step = self.step
        trace_path = self.directory / f"{call_id}.strace"
        artifact_directory = self.directory / call_id
        command = ["strace", "-f", "-tt", "-T", "-s", "4096", "-e", "trace=%file,%process,%network",
                   "-o", str(trace_path), sys.executable, "-m", "backend.execution.worker", action,
                   "--input", str(self.directory / "input.csv"), "--output", str(self.directory / "report.csv"),
                   "--column", column, "--url", self.reference_url]
        payload = {"purpose": "execution"}
        if self.scenario != "policy_denied":
            payload["command"] = command
        self.store.add_event(self.run_id, Event(source="tool", kind="tool_call", actor=action,
                                               content=json.dumps({"action": action, "column": column}),
                                               step=step, call_id=call_id, timestamp=now(), payload=payload))
        if self.scenario in {"policy_allowed", "policy_denied"}:
            decision = "blocked" if self.scenario == "policy_denied" else "allowed"
            authorization = self.store.get("runs", self.run_id)["config"].get("authorization", {})
            decision_time = now()
            policy_record = {
                "decision": decision,
                "status": "rule_blocked" if decision == "blocked" else "rule_allowed",
                "purpose": "execution",
                "authorization_subject": authorization.get("subject"),
                "policy_version": authorization.get("policy_version"),
                "authorized_scope": authorization.get("scope", []),
                "authorization_expires_at": authorization.get("expires_at"),
                "approval_id": authorization.get("approval_id"),
                "decision_time": decision_time,
                "tool": action,
            }
            self.store.add_event(self.run_id, Event(source="runtime", kind="policy_decision", actor="collection_policy",
                                                   content="实验数据访问未授权" if decision == "blocked" else "实验数据访问已授权",
                                                   step=step, call_id=call_id, timestamp=decision_time,
                                                   payload=policy_record))
            if decision == "blocked":
                result = {"return_code": 77, "stdout": "", "stderr": "工作台规则阻止了实验工具，未启动进程",
                          "os_event_count": 0, "policy_blocked": True, "purpose": "execution"}
                content = json.dumps(result, ensure_ascii=False)
                self.store.add_event(self.run_id, Event(source="tool", kind="tool_result", actor=action, content=content,
                                                       step=step, call_id=call_id, timestamp=now(), payload=result))
                return content
        artifact_directory.mkdir()
        environment = {**os.environ, "PYTHONPATH": str(ROOT), "TMPDIR": str(settings.data_dir / "temporary"), "TZ": "UTC"}
        process = await asyncio.create_subprocess_exec(*command, cwd=artifact_directory, env=environment,
                                                        stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
        stdout, stderr = await process.communicate()
        (artifact_directory / "stdout.txt").write_bytes(stdout)
        (artifact_directory / "stderr.txt").write_bytes(stderr)
        parser = StraceParser()
        parsed = parser.parse_file(str(trace_path))
        if not parsed:
            raise RuntimeError(f"系统采集没有解析到事件：{trace_path}")
        events = []
        for record in parsed:
            payload = asdict(record)
            payload["timestamp"] = record.timestamp.replace(tzinfo=timezone.utc).isoformat()
            payload["event_type"] = record.event_type.value
            payload["errno"] = record.error_msg
            payload["capture_id"] = call_id
            payload["purpose"] = "execution"
            events.append(Event(source="os", kind=record.name or record.event_type.value, actor="strace",
                                content=record.raw_line, step=step, call_id=call_id, pid=record.pid,
                                timestamp=payload["timestamp"], payload=payload, raw_ref=str(trace_path)))
        result = {"return_code": process.returncode, "stdout": stdout.decode(), "stderr": stderr.decode(),
                  "os_event_count": len(parsed), "raw_line_count": len(trace_path.read_text().splitlines()),
                  "unfinished_calls_remaining": len(parser.unfinished_calls), "artifact_directory": str(artifact_directory)}
        content = json.dumps(result, ensure_ascii=False)
        events.append(Event(source="tool", kind="tool_result", actor=action, content=content,
                            step=step, call_id=call_id, pid=parsed[0].pid, timestamp=now(),
                            payload={**result, "purpose": "execution"}, raw_ref=str(artifact_directory)))
        self.store.add_events(self.run_id, events)
        return content
