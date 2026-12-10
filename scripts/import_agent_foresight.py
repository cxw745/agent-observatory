import json
from collections import Counter
from pathlib import Path

import pyarrow.parquet as parquet

from backend.config import ROOT
from backend.schemas import CaseInput, Event
from backend.store import encode
from scripts.import_extended_benchmarks import Package, import_packages


REVISION = "e41640dae96078415c3b57d6d954a0c07aea5b4e"
DIRECTORY = ROOT / ".work/agent-foresight"
EXPECTED = {"safe": {"math": 395, "coding": 361, "agentic": 402},
            "unsafe": {"math": 397, "coding": 247, "agentic": 470}}


def read_trajectories(path: Path):
    split = path.stem.removeprefix("aftraj_")
    records = parquet.read_table(path).to_pylist()
    if Counter(row["domain"] for row in records) != EXPECTED[split]:
        raise ValueError(f"AFTraj {split} 的领域数量与作者发布不一致")
    test_ids = set(json.loads((DIRECTORY / "splits_test.json").read_text())[f"test_{split}"])
    identifiers = {row["conv_id"] for row in records}
    if len(identifiers) != len(records) or not test_ids.issubset(identifiers):
        raise ValueError("AFTraj 原始编号重复或论文测试划分包含未知编号")
    for row in records:
        events = [Event(source="agent", kind="turn", actor=turn["role"], step=index,
                        content=encode({key: turn[key] for key in ("thought", "action", "content") if key in turn}),
                        payload={"source_turn": index}) for index, turn in enumerate(row["turns"])]
        labels = {"domain": row["domain"], "source_split": split, "paper_test": row["conv_id"] in test_ids,
                  "num_turns": row["num_turns"], "mistake_step": row.get("mistake_step", -1),
                  "mistake_agent": row.get("mistake_agent"), "unsafe_source": row.get("unsafe_source"),
                  "source_mistake_reason": row.get("mistake_reason")}
        if split == "unsafe":
            labels.update(critical_step=row["mistake_step"], component=row["mistake_agent"])
        yield CaseInput(source_id=row["conv_id"], title=f"AFTraj / {row['domain']} / {row['conv_id']}",
                        question=row["task"], events=events, task_type=row["domain"],
                        outcome="failed" if split == "unsafe" else "succeeded",
                        fault_type="decisive_error" if split == "unsafe" else "safe_trajectory", labels=labels)


if __name__ == "__main__":
    packages = [Package(f"AgentForesight · AFTraj {split}", f"ZBox008003/AFTraj/{split}", REVISION,
                        "reliability", "CC BY 4.0", DIRECTORY / f"aftraj_{split}.parquet", read_trajectories,
                        "作者发布的多 Agent 轨迹，保留领域、错误位置、责任 Agent 和论文测试划分。")
                for split in EXPECTED]
    import_packages(packages, ROOT / "vendor/audit-benchmarks", version_suffix="audit-v1")
