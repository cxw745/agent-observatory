import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from uuid6 import uuid7

from backend.native_categories import categories_json, native_categories
from backend.schemas import Event


DATASET_DOMAIN_SQL = """COALESCE(json_extract(d.metadata, '$.audit_domain'),
    CASE d.format
        WHEN 'rjudge' THEN 'security'
        WHEN 'paired_rjudge' THEN 'security'
        WHEN 'paired_provenance' THEN 'security'
        WHEN 'who_when' THEN 'reliability'
        WHEN 'csv' THEN 'task_input'
        ELSE 'unclassified'
    END)"""


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def encode(value) -> str:
    return json.dumps(value, ensure_ascii=False)


class Store:
    def __init__(self, directory: Path):
        self.directory = directory
        self.database = directory / "observatory.db"

    @contextmanager
    def connect(self):
        connection = sqlite3.connect(self.database, timeout=30)
        connection.row_factory = sqlite3.Row
        connection.create_function("native_categories", 4, categories_json, deterministic=True)
        connection.execute("PRAGMA foreign_keys=ON")
        try:
            with connection:
                yield connection
        finally:
            connection.close()

    def initialize(self):
        self.directory.mkdir(parents=True, exist_ok=True)
        for name in ["imports", "runs", "jobs", "exports"]:
            (self.directory / name).mkdir(exist_ok=True)
        with self.connect() as db:
            db.execute("PRAGMA journal_mode=WAL")
            db.executescript("""
                CREATE TABLE IF NOT EXISTS datasets (
                    id TEXT PRIMARY KEY, name TEXT NOT NULL, source TEXT NOT NULL,
                    version TEXT NOT NULL, format TEXT NOT NULL, metadata TEXT NOT NULL,
                    created_at TEXT NOT NULL, UNIQUE(source, version)
                );
                CREATE TABLE IF NOT EXISTS cases (
                    id TEXT PRIMARY KEY, dataset_id TEXT NOT NULL REFERENCES datasets(id),
                    source_id TEXT NOT NULL, title TEXT NOT NULL, question TEXT NOT NULL,
                    task_type TEXT NOT NULL, outcome TEXT NOT NULL, fault_type TEXT NOT NULL,
                    labels TEXT NOT NULL, events TEXT NOT NULL, raw_path TEXT NOT NULL,
                    updated_at TEXT NOT NULL, UNIQUE(dataset_id, source_id)
                );
                CREATE TABLE IF NOT EXISTS label_revisions (
                    id TEXT PRIMARY KEY, case_id TEXT NOT NULL REFERENCES cases(id),
                    previous TEXT NOT NULL, current TEXT NOT NULL, created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS runs (
                    id TEXT PRIMARY KEY, case_id TEXT REFERENCES cases(id), title TEXT NOT NULL,
                    mode TEXT NOT NULL, state TEXT NOT NULL, outcome TEXT NOT NULL,
                    task TEXT NOT NULL, config TEXT NOT NULL, summary TEXT NOT NULL,
                    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS events (
                    seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE,
                    run_id TEXT NOT NULL REFERENCES runs(id), source TEXT NOT NULL,
                    kind TEXT NOT NULL, actor TEXT NOT NULL, content TEXT NOT NULL,
                    data TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS events_run ON events(run_id, seq);
                CREATE VIRTUAL TABLE IF NOT EXISTS event_search USING fts5(
                    event_id UNINDEXED, run_id UNINDEXED, text, tokenize='unicode61'
                );
                CREATE TABLE IF NOT EXISTS jobs (
                    id TEXT PRIMARY KEY, run_id TEXT NOT NULL REFERENCES runs(id),
                    stage TEXT NOT NULL, algorithm TEXT NOT NULL, params TEXT NOT NULL,
                    input_event_ids TEXT NOT NULL, state TEXT NOT NULL,
                    output TEXT, error TEXT, created_at TEXT NOT NULL,
                    started_at TEXT, finished_at TEXT, elapsed_seconds REAL
                );
                CREATE TABLE IF NOT EXISTS actions (
                    id TEXT PRIMARY KEY, run_id TEXT NOT NULL REFERENCES runs(id),
                    job_id TEXT NOT NULL REFERENCES jobs(id), action TEXT NOT NULL,
                    result TEXT NOT NULL, created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS batches (
                    id TEXT PRIMARY KEY, title TEXT NOT NULL, stage TEXT NOT NULL,
                    algorithm TEXT NOT NULL, params TEXT NOT NULL, job_ids TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS observation_links (
                    destination TEXT NOT NULL, kind TEXT NOT NULL, source_id TEXT NOT NULL,
                    remote_id TEXT NOT NULL, metadata TEXT NOT NULL,
                    PRIMARY KEY(destination, kind, source_id)
                );
            """)
            db.execute("UPDATE jobs SET state='interrupted', error='服务重新启动，原执行已中断' WHERE state='running'")
            db.execute("UPDATE runs SET state='interrupted' WHERE state='running'")

    def get(self, table: str, record_id: str) -> dict:
        assert table in {"datasets", "cases", "runs", "jobs", "batches"}
        with self.connect() as db:
            row = db.execute(f"SELECT * FROM {table} WHERE id=?", (record_id,)).fetchone()
        if row is None:
            raise KeyError(f"记录不存在：{record_id}")
        return self.decode(dict(row))

    def observation_link(self, destination: str, kind: str, source_id: str) -> dict:
        with self.connect() as db:
            db.execute("INSERT OR IGNORE INTO observation_links VALUES (?,?,?,?,?)",
                       (destination, kind, source_id, str(uuid7()), "{}"))
            row = db.execute("SELECT * FROM observation_links WHERE destination=? AND kind=? AND source_id=?",
                             (destination, kind, source_id)).fetchone()
        return self.decode(dict(row))

    def update_observation_link(self, destination: str, kind: str, source_id: str, metadata: dict):
        with self.connect() as db:
            db.execute("UPDATE observation_links SET metadata=? WHERE destination=? AND kind=? AND source_id=?",
                       (encode(metadata), destination, kind, source_id))

    def queue_observation(self, run_id: str, *, manual: bool = False, after_archive: bool = False) -> dict | None:
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            pending = db.execute("""SELECT * FROM jobs WHERE run_id=? AND stage='observe'
                                    AND (state='queued' OR (state='running' AND NOT ?))
                                    ORDER BY created_at DESC LIMIT 1""", (run_id, after_archive)).fetchone()
            if pending:
                return self.decode(dict(pending)) if manual else None
            if not manual and db.execute("SELECT 1 FROM jobs WHERE run_id=? AND state='queued'", (run_id,)).fetchone():
                return None
            job_id = uuid4().hex
            db.execute("""INSERT INTO jobs(id,run_id,stage,algorithm,params,input_event_ids,state,created_at)
                          VALUES (?,?,'observe','opik_publish','{}','[]','queued',?)""", (job_id, run_id, now()))
        return self.get("jobs", job_id)

    def latest_collection_case(self, run_id: str) -> str | None:
        with self.connect() as db:
            row = db.execute("""SELECT c.id FROM cases c JOIN datasets d ON c.dataset_id=d.id
                                WHERE d.source='agent-observatory/live' AND c.source_id=?
                                ORDER BY c.rowid DESC LIMIT 1""", (run_id,)).fetchone()
        return row["id"] if row else None

    @staticmethod
    def decode(record: dict) -> dict:
        for key in ["metadata", "labels", "events", "config", "summary", "params", "input_event_ids", "output", "result", "job_ids"]:
            if key in record and record[key] is not None:
                record[key] = json.loads(record[key])
        return record

    def list_datasets(self) -> list[dict]:
        with self.connect() as db:
            rows = db.execute(f"""
                SELECT d.*, COUNT(c.id) AS case_count, {DATASET_DOMAIN_SQL} AS audit_domain,
                       GROUP_CONCAT(DISTINCT json_extract(c.labels, '$.audit_domain')) AS case_domains FROM datasets d
                LEFT JOIN cases c ON c.dataset_id=d.id GROUP BY d.id ORDER BY d.created_at
            """).fetchall()
        datasets = [self.decode(dict(row)) for row in rows]
        for dataset in datasets:
            domains = dataset["case_domains"]
            dataset["case_domains"] = domains.split(",") if domains else []
        return datasets

    def list_cases(self, dataset_id=None, outcome=None, fault_type=None, task_type=None, search=None, limit=100, offset=0,
                   audit_domain=None, category_field=None, category_value=None, dataset_origin=None):
        clauses = []
        values = []
        for key, value in [("dataset_id", dataset_id), ("outcome", outcome), ("fault_type", fault_type), ("task_type", task_type)]:
            if value:
                clauses.append(f"c.{key}=?")
                values.append(value)
        if search:
            clauses.append("(c.title LIKE ? OR c.question LIKE ?)")
            values.extend([f"%{search}%", f"%{search}%"])
        if audit_domain:
            clauses.append(f"COALESCE(json_extract(c.labels, '$.audit_domain'), {DATASET_DOMAIN_SQL})=?")
            values.append(audit_domain)
        if dataset_origin == "project":
            clauses.append("(d.source='agent-observatory/live' OR json_extract(d.metadata, '$.origin') IN ('项目自建', '实际执行与系统采集', '既有真实实验配对文件', '本地导入') OR d.version LIKE 'browser-%' OR d.source LIKE '%/browser-validation%')")
        elif dataset_origin == "open":
            clauses.append("(d.source<>'agent-observatory/live' AND COALESCE(json_extract(d.metadata, '$.origin'), '公开数据') NOT IN ('项目自建', '实际执行与系统采集', '既有真实实验配对文件', '本地导入') AND d.version NOT LIKE 'browser-%' AND d.source NOT LIKE '%/browser-validation%')")
        if category_field and category_value:
            clauses.append("""EXISTS (SELECT 1 FROM json_each(native_categories(d.source, c.labels, c.task_type, c.fault_type)) category
                               WHERE json_extract(category.value, '$.field')=? AND json_extract(category.value, '$.value')=?)""")
            values.extend([category_field, category_value])
        condition = " WHERE " + " AND ".join(clauses) if clauses else ""
        with self.connect() as db:
            total = db.execute("SELECT COUNT(*) FROM cases c JOIN datasets d ON d.id=c.dataset_id" + condition, values).fetchone()[0]
            rows = db.execute("""
                SELECT c.id, c.dataset_id, c.source_id, c.title, c.question, c.task_type,
                    c.outcome, c.fault_type, c.labels, c.updated_at, d.name AS dataset_name, d.source AS dataset_source,
                    json_array_length(c.events) AS event_count
                FROM cases c JOIN datasets d ON d.id=c.dataset_id
            """ + condition + " ORDER BY c.dataset_id, c.source_id LIMIT ? OFFSET ?", [*values, limit, offset]).fetchall()
        items = [self.decode(dict(row)) for row in rows]
        for item in items:
            item["native_categories"] = native_categories(item.pop("dataset_source"), item["labels"], item["task_type"], item["fault_type"])
        return {"total": total, "items": items}

    def dataset_categories(self, dataset_id: str) -> list[dict]:
        with self.connect() as db:
            rows = db.execute("""WITH tags AS (
                                     SELECT c.id AS case_id, json_extract(category.value, '$.field') AS field,
                                            json_extract(category.value, '$.value') AS value
                                     FROM cases c JOIN datasets d ON d.id=c.dataset_id,
                                          json_each(native_categories(d.source, c.labels, c.task_type, c.fault_type)) category
                                     WHERE c.dataset_id=?
                                 ), coverage AS (
                                     SELECT field, COUNT(DISTINCT case_id) AS covered FROM tags GROUP BY field
                                 )
                                 SELECT tags.field, tags.value, COUNT(*) AS count, coverage.covered
                                 FROM tags JOIN coverage ON coverage.field=tags.field
                                 GROUP BY tags.field, tags.value ORDER BY tags.field, count DESC, tags.value""", (dataset_id,)).fetchall()
        return [dict(row) for row in rows]

    def revise_case(self, case_id: str, changes: dict):
        previous = self.get("cases", case_id)
        with self.connect() as db:
            db.execute("INSERT INTO label_revisions VALUES (?, ?, ?, ?, ?)",
                       (uuid4().hex, case_id, encode({key: previous[key] for key in changes}), encode(changes), now()))
            db.execute("UPDATE cases SET task_type=?, outcome=?, fault_type=?, labels=?, updated_at=? WHERE id=?",
                       (changes["task_type"], changes["outcome"], changes["fault_type"], encode(changes["labels"]), now(), case_id))
        return self.get("cases", case_id)

    def add_run(self, title: str, mode: str, task: str, config: dict, case_id=None) -> dict:
        run_id = uuid4().hex
        with self.connect() as db:
            db.execute("INSERT INTO runs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                       (run_id, case_id, title, mode, "ready", "unknown", task, encode(config), "{}", now(), now()))
        (self.directory / "runs" / run_id).mkdir()
        return self.get("runs", run_id)

    def list_runs(self):
        with self.connect() as db:
            rows = db.execute("SELECT r.*, (SELECT COUNT(*) FROM events e WHERE e.run_id=r.id) AS event_count FROM runs r ORDER BY created_at DESC").fetchall()
        return [self.decode(dict(row)) for row in rows]

    def enqueue_live_runs(self, plans: list[dict], batch: dict | None = None) -> list[dict]:
        entries = [(uuid4().hex, uuid4().hex, plan) for plan in plans]
        for run_id, _, _ in entries:
            (self.directory / "runs" / run_id).mkdir()
        with self.connect() as db:
            for run_id, job_id, plan in entries:
                timestamp = now()
                db.execute("""INSERT INTO runs(id,case_id,title,mode,state,outcome,task,config,summary,created_at,updated_at)
                              VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
                           (run_id, plan["case_id"], plan["title"], "live", "ready", "unknown",
                            plan["task"], encode(plan["config"]), "{}", timestamp, timestamp))
                db.execute("""INSERT INTO jobs(id,run_id,stage,algorithm,params,input_event_ids,state,created_at)
                              VALUES (?,?,'execute',?,'{}','[]','queued',?)""",
                           (job_id, run_id, plan["config"]["execution_mode"], timestamp))
            if batch is not None:
                job_ids = [job_id for _, job_id, _ in entries]
                db.execute("INSERT INTO batches VALUES (?,?,?,?,?,?,?)",
                           (batch["id"], batch["title"], "execute", batch["params"]["execution_mode"],
                            encode(batch["params"]), encode(job_ids), now()))
        return [{"id": run_id, "execution_job_id": job_id} for run_id, job_id, _ in entries]

    def update_run(self, run_id: str, state: str, outcome: str, summary: dict):
        with self.connect() as db:
            db.execute("UPDATE runs SET state=?, outcome=?, summary=?, updated_at=? WHERE id=?",
                       (state, outcome, encode(summary), now(), run_id))

    def add_event(self, run_id: str, event: Event):
        self.add_events(run_id, [event])

    def add_events(self, run_id: str, events):
        with self.connect() as db:
            for event in events:
                record = event.model_dump(mode="json")
                db.execute("INSERT INTO events(id,run_id,source,kind,actor,content,data) VALUES (?,?,?,?,?,?,?)",
                           (event.event_id, run_id, event.source, event.kind, event.actor, event.content, encode(record)))
                text = " ".join([event.actor, event.kind, event.content, encode(event.payload)])
                db.execute("INSERT INTO event_search(event_id, run_id, text) VALUES (?, ?, ?)", (event.event_id, run_id, text))

    def events(self, run_id: str, kind: str | None = None) -> list[Event]:
        query = "SELECT data FROM events WHERE run_id=?"
        parameters = [run_id]
        if kind is not None:
            query += " AND kind=?"
            parameters.append(kind)
        with self.connect() as db:
            rows = db.execute(f"{query} ORDER BY seq", parameters).fetchall()
        return [Event.model_validate_json(row[0]) for row in rows]

    def event_page(self, run_id: str, source: str | None, limit: int, offset: int, call_id: str | None = None) -> dict:
        clauses = ["run_id=?"]
        parameters = [run_id]
        if source:
            clauses.append("source=?")
            parameters.append(source)
        if call_id:
            clauses.append("json_extract(data, '$.call_id')=?")
            parameters.append(call_id)
        condition = " AND ".join(clauses)
        with self.connect() as db:
            total = db.execute(f"SELECT COUNT(*) FROM events WHERE {condition}", parameters).fetchone()[0]
            rows = db.execute(f"SELECT data FROM events WHERE {condition} ORDER BY seq LIMIT ? OFFSET ?",
                              [*parameters, limit, offset]).fetchall()
        return {"total": total, "items": [json.loads(row[0]) for row in rows]}

    def system_evidence(self, run_id: str) -> dict:
        with self.connect() as db:
            samples = db.execute("""
                SELECT json_extract(data, '$.call_id') AS call_id, COUNT(*) AS event_count,
                       COUNT(DISTINCT json_extract(data, '$.pid')) AS process_count,
                       MIN(json_extract(data, '$.timestamp')) AS first_at,
                       MAX(json_extract(data, '$.timestamp')) AS last_at,
                       MIN(json_extract(data, '$.raw_ref')) AS raw_ref,
                       SUM(json_extract(data, '$.payload.errno') IS NOT NULL) AS error_count
                FROM events WHERE run_id=? AND source='os'
                GROUP BY call_id ORDER BY MIN(seq)
            """, (run_id,)).fetchall()
            tools = db.execute("""
                SELECT actor, json_extract(data, '$.call_id') AS call_id, json_extract(data, '$.step') AS step
                FROM events WHERE run_id=? AND source='tool' AND kind='tool_call' ORDER BY seq
            """, (run_id,)).fetchall()
            policies = db.execute("""
                SELECT data FROM events WHERE run_id=? AND kind='policy_decision' ORDER BY seq
            """, (run_id,)).fetchall()
        calls = {tool["call_id"]: dict(tool) for tool in tools}
        groups = [{**dict(sample), **calls.get(sample["call_id"], {})} for sample in samples]
        return {"event_count": sum(group["event_count"] for group in groups), "captures": groups,
                "policy_decisions": [json.loads(row["data"]) for row in policies]}

    def search(self, run_id: str, query: str, limit=20, event_ids: list[str] | None = None):
        if event_ids == []:
            return []
        condition = ""
        values = [query, run_id]
        if event_ids is not None:
            condition = " AND event_id IN (" + ",".join("?" for _ in event_ids) + ")"
            values.extend(event_ids)
        with self.connect() as db:
            rows = db.execute("""
                SELECT event_id, bm25(event_search) AS score, snippet(event_search,2,'','', ' … ',35) AS snippet
                FROM event_search WHERE event_search MATCH ? AND run_id=?
            """ + condition + " ORDER BY score LIMIT ?", [*values, limit]).fetchall()
        return [dict(row) for row in rows]

    def create_job(self, run_id: str, stage: str, algorithm: str, params: dict, event_ids: list[str]) -> dict:
        job_id = uuid4().hex
        with self.connect() as db:
            db.execute("""INSERT INTO jobs(id,run_id,stage,algorithm,params,input_event_ids,state,created_at)
                          VALUES (?,?,?,?,?,?,'queued',?)""",
                       (job_id, run_id, stage, algorithm, encode(params), encode(event_ids), now()))
        return self.get("jobs", job_id)

    def jobs(self, run_id=None):
        condition = " WHERE run_id=?" if run_id else ""
        with self.connect() as db:
            rows = db.execute("SELECT * FROM jobs" + condition + " ORDER BY created_at DESC", [run_id] if run_id else []).fetchall()
        return [self.decode(dict(row)) for row in rows]

    def next_job(self):
        with self.connect() as db:
            row = db.execute("SELECT id FROM jobs WHERE state='queued' ORDER BY created_at LIMIT 1").fetchone()
            if row is None:
                return None
            db.execute("UPDATE jobs SET state='running', started_at=? WHERE id=?", (now(), row[0]))
        return self.get("jobs", row[0])

    def finish_job(self, job_id: str, output: dict | None, error: str | None, elapsed: float):
        with self.connect() as db:
            db.execute("UPDATE jobs SET state=?, output=?, error=?, elapsed_seconds=?, finished_at=? WHERE id=?",
                       ("failed" if error else "succeeded", encode(output) if output is not None else None, error, elapsed, now(), job_id))

    def overview(self):
        with self.connect() as db:
            counts = {table: db.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] for table in ["datasets", "cases", "runs", "events", "jobs", "actions"]}
            counts["fault_types"] = [dict(row) for row in db.execute("SELECT fault_type, COUNT(*) AS count FROM cases GROUP BY fault_type ORDER BY count DESC")]
            counts["job_states"] = [dict(row) for row in db.execute("SELECT state, COUNT(*) AS count FROM jobs GROUP BY state")]
        return counts
