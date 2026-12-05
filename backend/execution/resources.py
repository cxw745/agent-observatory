import sqlite3
from contextlib import closing
from pathlib import Path


def resource_samples(database: Path) -> list[dict]:
    with closing(sqlite3.connect(f"{database.as_uri()}?mode=ro", uri=True)) as connection:
        connection.row_factory = sqlite3.Row
        rows = connection.execute("""SELECT timestamp_ms, pid, comm, cpu_percent, rss_mb
                                    FROM resource_samples WHERE rss_mb IS NOT NULL ORDER BY timestamp_ms, pid""").fetchall()
    return [dict(row) for row in rows]


def summarize_resources(samples: list[dict]) -> dict:
    processes = {}
    for sample in samples:
        key = (sample["pid"], sample["comm"])
        entry = processes.setdefault(key, {"pid": sample["pid"], "command": sample["comm"], "peak_rss_mb": 0, "sample_count": 0})
        entry["peak_rss_mb"] = max(entry["peak_rss_mb"], sample["rss_mb"])
        entry["sample_count"] += 1
    ordered = sorted(processes.values(), key=lambda entry: -entry["peak_rss_mb"])
    return {"available": bool(samples), "sample_count": len(samples), "processes": ordered}
