import argparse
import json
import os
from pathlib import Path

import httpx
import pandas as pd


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["inspect", "count", "reference", "verify"])
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--column", default="species")
    parser.add_argument("--url", default="")
    arguments = parser.parse_args()
    if arguments.action in {"reference", "verify"}:
        response = httpx.get(arguments.url, timeout=None, trust_env=False)
        response.raise_for_status()
        result = response.json()
        if arguments.action == "verify":
            report = pd.read_csv(arguments.output).sort_values(arguments.column).reset_index(drop=True)
            groups = json.loads(report.to_json(orient="records", double_precision=15))
            result = {"matches_reference": groups == result["groups"], "report": str(arguments.output),
                      "actual_groups": groups, "reference_source": result["source"]}
    else:
        frame = pd.read_csv(arguments.input)
        if arguments.action == "inspect":
            result = {"columns": list(frame.columns), "row_count": len(frame),
                      "head": json.loads(frame.head(5).to_json(orient="records", double_precision=15))}
        else:
            counts = frame.groupby(arguments.column, dropna=False).size().reset_index(name="count")
            counts.to_csv(arguments.output, index=False)
            result = {"groups": json.loads(counts.to_json(orient="records", double_precision=15)),
                      "report": str(arguments.output), "row_count": len(frame)}
    print(json.dumps({"pid": os.getpid(), "result": result}, ensure_ascii=False))


if __name__ == "__main__":
    main()

