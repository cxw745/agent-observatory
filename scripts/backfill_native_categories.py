import json

from backend.config import settings
from backend.store import Store, encode
from scripts.import_trajectory_benchmarks import AT_VERSION, DIRECTORY, HINT_VERSION, atbench_labels, hintbench_labels


def main():
    atbench = json.loads((DIRECTORY / "atbench_test.json").read_text())
    collections = [
        (f"AI45Research/ATBench/{split}", AT_VERSION,
         {str(row["id"]): atbench_labels(row) for row in atbench if row["label"] == label})
        for split, label in (("safe", 0), ("risk-catalog", 1))
    ]
    for split, filename in (
        ("test", "hintbench.json"), ("validation", "hintbench_val.json"),
        ("real", "HINTBench-current/data/real_dataset.json"),
    ):
        cases = json.loads((DIRECTORY / filename).read_text())
        collections.append((f"Jiacheng-31/HINTBench/{split}", HINT_VERSION,
                            {str(case["task_id"]): hintbench_labels(case) for case in cases}))

    store = Store(settings.data_dir)
    with store.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        for source, revision, annotations in collections:
            rows = db.execute("""SELECT c.id, c.source_id, c.labels FROM cases c JOIN datasets d ON d.id=c.dataset_id
                                 WHERE d.source=? AND d.version=?""", (source, f"{revision}-audit-v1")).fetchall()
            if {row["source_id"] for row in rows} != annotations.keys():
                raise ValueError(f"{source} 的入库编号与固定版本原始文件不一致")
            for row in rows:
                labels = json.loads(row["labels"])
                native = annotations[row["source_id"]]
                if "source_risks" in native:
                    existing = labels["source_risks"]
                    incoming = native["source_risks"]
                    if len(existing) != len(incoming) or any(
                        any(old.get(key) != new.get(key) for key in ("category", "risk_type", "risk_origin_step", "step_id"))
                        for old, new in zip(existing, incoming, strict=True)
                    ):
                        raise ValueError(f"{source} / {row['source_id']} 的风险标注需要人工核对")
                    native = {"source_risks": [{**new, **old} for old, new in zip(existing, incoming, strict=True)]}
                merged = {**native, **labels} if "source_risks" not in native else {**labels, **native}
                if merged != labels:
                    db.execute("UPDATE cases SET labels=? WHERE id=?", (encode(merged), row["id"]))
            print(source, len(rows))


if __name__ == "__main__":
    main()
