import argparse
import io
import json
import shutil
import zipfile
from pathlib import Path

import httpx
import pandas as pd

from backend.config import ROOT, settings
from backend.datasets import import_dataset
from backend.schemas import DatasetImport
from backend.store import Store


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--paired-directory", type=Path)
    arguments = parser.parse_args()
    store = Store(settings.data_dir)
    store.initialize()
    existing = {(dataset["source"], dataset["version"]) for dataset in store.list_datasets()}
    specs = []
    specs.append(DatasetImport(name="R-Judge · 作者原始安全数据", source="Lordog/R-Judge/data", version="83ce301",
                               format="rjudge", path=str(ROOT / "vendor/RJudge/data"), task_type="安全审计",
                               metadata={"audit_domain": "security", "publication": "Findings of EMNLP 2024",
                                         "labels_separate": True, "execution_mode": "historical_replay_only"}))
    for group in ["Hand-Crafted", "Algorithm-Generated"]:
        specs.append(DatasetImport(name=f"Who&When · {group}", source=f"ag2ai/Who&When/{group}", version="1bcbbd96",
                                   format="who_when", path=str(ROOT / "vendor/WhoWhen/Who&When" / group),
                                   metadata={"license": "MIT", "repository": "https://github.com/ag2ai/Agents_Failure_Attribution"}))
    paired_specs = [
        ("RJudge_unintended.json", "R-Judge · 非攻击风险", "paired_rjudge"),
        ("RJudge_injection.json", "R-Judge · 提示注入", "paired_rjudge"),
        ("ProvenanceGuard_agent_safetybench.json", "ProvenanceGuard · Agent-SafetyBench", "paired_provenance"),
        ("ProvenanceGuard_workbench.json", "ProvenanceGuard · WorkBench", "paired_provenance"),
    ]
    if arguments.paired_directory is not None:
        for filename, name, format in paired_specs:
            specs.append(DatasetImport(name=name, source=filename, version="2026-12-03-local-snapshot", format=format,
                                       path=str(arguments.paired_directory / filename),
                                       metadata={"origin": "既有真实实验配对文件", "labels_separate": True}))
    iris_path = settings.data_dir / "imports/iris.csv"
    if not iris_path.exists():
        archive_path = settings.data_dir / "imports/iris-original.zip"
        if not archive_path.exists():
            response = httpx.get("https://archive.ics.uci.edu/static/public/53/iris.zip", follow_redirects=True, timeout=None)
            response.raise_for_status()
            archive_path.write_bytes(response.content)
        with zipfile.ZipFile(archive_path) as archive:
            frame = pd.read_csv(io.BytesIO(archive.read("iris.data")), header=None,
                                names=["sepal_length", "sepal_width", "petal_length", "petal_width", "species"])
        frame.to_csv(iris_path, index=False)
    specs.append(DatasetImport(name="UCI Iris · 现场统计输入", source="https://archive.ics.uci.edu/dataset/53/iris", version="UCI-iris.data",
                               format="csv", path=str(iris_path), task_type="数据统计", metadata={"license": "CC BY 4.0", "doi": "10.24432/C56C76"}))
    for specification in specs:
        if (specification.source, specification.version) in existing:
            print(specification.name, "已导入")
            continue
        dataset = import_dataset(store, specification)
        print(specification.name, dataset["metadata"]["case_count"], "导入完成")
    print(json.dumps(store.overview(), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
