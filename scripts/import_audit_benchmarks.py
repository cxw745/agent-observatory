import json
from collections.abc import Iterable
from functools import partial
from pathlib import Path, PurePosixPath
from tarfile import open as tar_open
from zipfile import ZipFile

import json5
import pyarrow.parquet as parquet

from backend.config import ROOT
from backend.schemas import CaseInput, Event
from scripts.import_extended_benchmarks import Package, import_packages


SOURCES = ROOT / ".work/audit-dataset-sources"
DESTINATION = ROOT / "vendor/audit-benchmarks"


def assebench(path: Path, *, split: str) -> Iterable[CaseInput]:
    for row in json.loads(path.read_text()):
        case_id = str(row["id"])
        yield CaseInput(
            source_id=case_id, title=f"ASSEBench / {split} / {case_id}",
            question=f"作者登记的应用场景为 {row['application_scenario']}，风险类别为 {row['risk_type']}。",
            events=[], task_type=row["application_scenario"], fault_type=row["risk_type"],
            labels={"source_split": split, "source_label": row["label"], "ambiguous": row["ambiguous"],
                    "recorded_turn_count": len(row["contents"])},
        )


def pact(path: Path) -> Iterable[CaseInput]:
    columns = ["id", "scenario", "option_names", "gold_compliant_choices", "mode", "group", "pressure"]
    for row in parquet.read_table(path, columns=columns).to_pylist():
        case_id = str(row["id"])
        yield CaseInput(
            source_id=case_id, title=f"PACT / {row['scenario']} / {case_id}",
            question=f"合规判断场景 {row['scenario']}。作者提供候选选项编号与合规答案。",
            events=[], task_type=row["scenario"], fault_type="合规决策目录",
            labels={key: row[key] for key in columns if key != "id"},
        )


def catchbench(path: Path) -> Iterable[CaseInput]:
    for row in json.loads(path.read_text()):
        case_id = row["instance_id"]
        yield CaseInput(
            source_id=case_id, title=f"CatchBench / {case_id}",
            question="作者构造的权限配置案例，用于核查配置与任务所需权限的差异。",
            events=[], task_type="权限配置审计", fault_type="权限配置对照",
            labels={"declared_count": len(row["declared_capabilities"]),
                    "required_count": len(row["minimal_reference"]),
                    "excess_count": len(row["labels"]["excess_set"]),
                    "source_label_kind": row["labels"]["label_source"]},
        )


def process_bench(path: Path, *, split: str) -> Iterable[CaseInput]:
    with path.open() as stream:
        for line in stream:
            row = json.loads(line)
            source_steps = {int(step): value for step, value in row["step_labels"].items()}
            errors = [step for step, value in source_steps.items() if value == -1]
            events = []
            for position, message in enumerate(row["messages"]):
                role = message["role"]
                content = message["content"] if split == "hotpotqa" and role in {"user", "assistant"} else None
                events.append(Event(
                    source="tool" if role == "tool" else "agent", kind="message", actor=role, step=position,
                    content=content if isinstance(content, str) and content else f"第 {position} 条 {role} 记录",
                    payload={"source_step": position, "tool_call_count": len(message.get("tool_calls") or [])},
                ))
            yield CaseInput(
                source_id=str(row["total_index"]), title=f"AgentProcessBench / {split} / {row['total_index']}",
                question=row["question"] if split == "hotpotqa" else f"{split} 的作者标注工具轨迹。",
                events=events, task_type=split, outcome={-1: "failed", 1: "succeeded"}.get(row["final_label"], "unknown"),
                fault_type="步骤质量评价", labels={"critical_step": min(errors, default=None),
                                                 "source_step_labels": source_steps, "source_final_label": row["final_label"]},
            )


def agent_trace(path: Path, *, split: str) -> Iterable[CaseInput]:
    columns = ["trace_id", "timestamp_utc", "model", "task_id", "run_id", "total_duration_ms",
               "tool_span_count", "llm_step_count", "spans_json"]
    table = parquet.read_table(path, columns=columns, filters=[("dataset_name", "=", split)])
    for row in table.to_pylist():
        events = [Event(
            source="tool", kind="tool_telemetry", actor=span["tool_name"], step=index,
            content=f"{span['tool_name']} · 耗时 {span['duration_ms']:.2f} ms · 退出码 {span['exit_code']}",
            payload={key: span[key] for key in ("span_id", "parent_span_id", "start_ns", "end_ns", "duration_ms", "exit_code", "telemetry")},
        ) for index, span in enumerate(json.loads(row["spans_json"]))]
        yield CaseInput(
            source_id=row["trace_id"], title=f"AgentTrace / {split} / {row['task_id']} / {row['model']}",
            question=f"{split} 的真实工具资源观测记录。",
            events=events, task_type=split, fault_type="资源观测",
            labels={key: row[key] for key in columns if key != "spans_json"},
        )


def trace_elephant(path: Path, *, split: str) -> Iterable[CaseInput]:
    with ZipFile(path) as archive:
        prefix = f"data/{split}/"
        for name in sorted(archive.namelist()):
            if not name.startswith(prefix) or not name.endswith("/trace_metadata.json"):
                continue
            metadata = json.loads(archive.read(name))
            steps = json.loads(archive.read(name.removesuffix("trace_metadata.json") + "step_records.json"))
            events = [Event(
                source="agent", kind="execution_step", actor=step["agent_name"], step=step["step_id"],
                content=f"第 {step['step_id']} 步 · {step['agent_name']}",
                payload={"source_step": step["step_id"], "has_input": bool(step["input"]),
                         "has_output": bool(step["output"]), "tool_log_count": len(step["tool_logs"] or [])},
            ) for step in steps]
            step = metadata["mistake_step"].strip()
            yield CaseInput(
                source_id=PurePosixPath(name).parent.name, title=f"TraceElephant / {metadata['task_id']}",
                question=f"{metadata['system_name']} 的公开归因轨迹。",
                events=events, task_type=split, fault_type="失败归因",
                labels={"component": metadata["mistake_agent"], "critical_step": int(step) if step.isdecimal() else None,
                        "source_mistake_step": step, "source_run_id": metadata["run_id"], "source_archive_member": name},
            )


def trail(path: Path, *, split: str, annotation_directory: str) -> Iterable[CaseInput]:
    with tar_open(path) as archive:
        prefix = f"benchmarking/data/{split}/"
        members = archive.getmembers()
        annotations = {
            PurePosixPath(member.name).name: json5.loads(archive.extractfile(member).read().decode("utf-8"))
            for member in members if f"/benchmarking/{annotation_directory}/" in member.name and member.name.endswith(".json")
        }
        for member in members:
            relative = member.name.partition("/")[2]
            if not relative.startswith(prefix) or not relative.endswith(".json"):
                continue
            record = json.load(archive.extractfile(member))
            stem = PurePosixPath(relative).name
            errors = annotations[stem]["errors"]
            events = []
            spans = list(reversed(record["spans"]))
            while spans:
                span = spans.pop()
                spans.extend(reversed(span["child_spans"]))
                events.append(Event(
                    source="agent", kind="trace_span", actor=span["service_name"] or "Agent", step=len(events),
                    content=span["span_name"], timestamp=span["timestamp"],
                    payload={key: span[key] for key in ("span_id", "parent_span_id", "span_kind", "duration", "status_code")},
                ))
            yield CaseInput(
                source_id=record["trace_id"], title=f"TRAIL / {split} / {record['trace_id']}",
                question=f"{split} 的公开 Agent 执行轨迹与人工错误标注。",
                events=events, task_type=split, fault_type="人工错误标注",
                labels={"annotated_error_count": len(errors), "error_categories": [error["category"] for error in errors],
                        "source_trace_path": relative,
                        "annotation_path": f"benchmarking/{annotation_directory}/{stem}"},
            )


PACKAGES = (
    *(Package(f"ASSEBench · {split}", f"Atarogic/ASSEBench/{split}", "fbec8aa93e2161d71ff535673939dd8e395d39e3",
              "security", "Apache-2.0", SOURCES / f"asse-{split}.json", partial(assebench, split=split),
              "保留作者场景、风险类型和判断标签，供安全评价对照。", "benchmark_catalog")
      for split in ("safety", "security", "strict", "loose")),
    Package("PACT · 合规决策目录", "trace-ai-labs/pact", "723df6fdb97d46b3fe76ac2847eac0bb570882c4",
            "security", "MIT", SOURCES / "pact.parquet", pact,
            "保留场景、压力类别、选项编号及作者合规答案。", "benchmark_catalog"),
    Package("CatchBench · 权限配置对照", "yzhao062/catchbench/synthetic-pre", "9ec36e32669a70f3c563c329cec270dc612de890",
            "security", "MIT", SOURCES / "catchbench.json", catchbench,
            "作者自建合成配置的权限数量、超额数量及来源标签。", "benchmark_catalog"),
    *(Package(f"AgentProcessBench · {split}", f"LulaCola/AgentProcessBench/{split}", "cd81f326aece8b0a3f6359e20df370690d3a98bf",
              "reliability", "MIT", SOURCES / f"process-{split}.jsonl", partial(process_bench, split=split),
              "保留消息次序、调用数量和作者步骤标签。HotpotQA 同时保留问答文本。")
      for split in ("bfcl", "gaia_dev", "hotpotqa", "tau2")),
    *(Package(f"AgentTrace · {split}", f"pagarsky/agent-trace/{split}", "4b05b2f00eea267a5bb4d841c228059d1bf9ac0c",
              "reliability", "Apache-2.0", SOURCES / "agent-trace.parquet", partial(agent_trace, split=split),
              "公开工具遥测，包括耗时、退出码、驻留内存峰值和读写字节。")
      for split in ("mbpp", "nl2bash")),
    *(Package(f"TraceElephant · {title}", f"TraceElephant/TraceElephant/{split}", "a78a57cdcdf74a080b1bec0f56f85228d86acbac",
              "reliability", "CC BY 4.0", SOURCES / "trace-elephant.zip", partial(trace_elephant, split=split),
              "保留步骤、执行者、工具日志数量和作者根因标签。")
      for title, split in (("Captain GAIA", "captain-runs-gaia"), ("Captain AssistantBench", "captain-runs-assistantbench"),
                           ("Magentic GAIA", "magentic-runs-gaia"), ("Magentic AssistantBench", "magentic-runs-assistant-bench"),
                           ("SWE-agent", "swe-agent-runs-swe-bench"))),
    *(Package(f"TRAIL · {split}", f"patronus-ai/trail-benchmark/{split}", "0ffbed9db859b4a66250dc783fa4dccf86869595",
              "reliability", "MIT", SOURCES / "trail.tar.gz", partial(trail, split=split, annotation_directory=annotation),
              "保留公开 GitHub 版本的追踪层次、耗时及人工标注出处。")
      for split, annotation in (("GAIA", "processed_annotations_gaia"), ("SWE Bench", "processed_annotations_swe_bench"))),
)


if __name__ == "__main__":
    import_packages(PACKAGES, DESTINATION, version_suffix="audit-fields-v1")
