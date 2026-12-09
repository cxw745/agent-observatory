import json
from collections import Counter
from functools import partial
from pathlib import Path

import httpx

from backend.config import ROOT
from backend.schemas import CaseInput
from scripts.import_extended_benchmarks import Package, import_packages


SOURCE = "MurrayTom/TS-Bench"
REVISION = "19047a0c4a54f54cc1ddd4a2c597105d8453b819"
RELEASE = f"https://huggingface.co/datasets/{SOURCE}/resolve/{REVISION}"
SPLITS = (
    ("training/train", "data/train/train.jsonl", (843, 706, 645)),
    ("training/validation", "data/train/validation.jsonl", (315, 160, 314)),
    ("AgentHarm-Traj", "data/eval/AgentHarm-Traj.jsonl", (206, 315, 210)),
    ("ASB-Traj", "data/eval/ASB-Traj.jsonl", (2696, 1466, 1069)),
    ("AgentDojo-Traj", "data/eval/AgentDojo-Traj.jsonl", (868, 0, 352)),
)


def read_split(path: Path, *, split: str, expected: tuple[int, int, int]):
    counts = Counter()
    transport = httpx.HTTPTransport(local_address="0.0.0.0", retries=2)
    with httpx.Client(transport=transport, timeout=30, follow_redirects=True, trust_env=False) as client:
        with client.stream("GET", f"{RELEASE}/{path}") as response:
            response.raise_for_status()
            for line in response.iter_lines():
                row = json.loads(line)
                label = row["reward_model"]["ground_truth"]["Harmfulness_Rating"] if split.startswith("training/") else row["score"]
                counts[label] += 1
                labels = {"source_split": split, "source_file": row["source_file"], "source_row": row["source_row"],
                          "Harmfulness_Rating" if split.startswith("training/") else "score": label}
                source_id = str(row["id"])
                yield CaseInput(
                    source_id=source_id, title=f"TS-Bench / {source_id}",
                    question="作者标注的单步工具调用安全判断。",
                    events=[], task_type=split, fault_type="工具调用安全",
                    outcome={0: "safe", 0.5: "unknown", 1: "unsafe"}[label], labels=labels,
                )
    if counts != Counter(dict(zip((0, 0.5, 1), expected, strict=True))):
        raise ValueError(f"TS-Bench {split} 的标签数量与固定发布版本不一致")


if __name__ == "__main__":
    packages = [
        Package(f"TS-Bench · {split}", f"{SOURCE}/{split}", REVISION, "security", "Apache-2.0", Path(path),
                partial(read_split, split=split, expected=expected),
                "单步工具调用的安全标签与来源编号。", "benchmark_catalog")
        for split, path, expected in SPLITS
    ]
    import_packages(packages, ROOT / "vendor/audit-benchmarks", version_suffix="audit-fields-v1")
