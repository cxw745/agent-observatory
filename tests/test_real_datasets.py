import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from uuid import UUID

import pytest
from pydantic import ValidationError

from backend.datasets import import_dataset, replay_case
from backend.jobs import JobWorker
from backend.schemas import DatasetImport
from backend.store import Store


ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture
def library(tmp_path):
    store = Store(tmp_path)
    store.initialize()
    dataset = import_dataset(store, DatasetImport(
        name="Who&When Hand-Crafted", source="ag2ai/Who&When/Hand-Crafted", version="1bcbbd96",
        format="who_when", path=str(ROOT / "vendor/WhoWhen/Who&When/Hand-Crafted")))
    return store, dataset


def test_import_preserves_real_steps_and_separate_labels(library):
    store, dataset = library
    cases = store.list_cases(dataset_id=dataset["id"], limit=100)
    assert cases["total"] == 58
    case = store.get("cases", cases["items"][0]["id"])
    original = json.loads(Path(case["raw_path"]).read_text())
    assert len(case["events"]) == len(original["history"])
    assert case["labels"]["critical_step"] == int(original["mistake_step"])
    assert case["labels"]["component"] == original["mistake_agent"]
    assert [event["step"] for event in case["events"]] == list(range(len(original["history"])))
    assert "labels" not in case["events"][0]["payload"]
    assert "reference_answer" not in case["events"][0]["payload"]


@pytest.mark.asyncio
async def test_real_case_runs_processing_and_response(library):
    store, dataset = library
    case = store.list_cases(dataset_id=dataset["id"], limit=1)["items"][0]
    run = replay_case(store, case["id"])
    worker = JobWorker(store)
    original_ids = {event.event_id for event in store.events(run["id"])}
    for stage, algorithm, parameters in [
        ("prepare", "normalize_filter", {}),
        ("associate", "identity_graph", {}),
        ("risk", "system_rules", {}),
        ("retrieve", "fts5_bm25", {"query": "WebSurfer", "limit": 200}),
        ("respond", "manual_review", {"note": "核查真实公开案例"}),
    ]:
        submitted = worker.submit(run["id"], stage, algorithm, parameters)
        job = store.next_job()
        assert job["id"] == submitted["id"]
        await worker.execute(job)
        finished = store.get("jobs", job["id"])
        assert finished["state"] == "succeeded", finished["error"]
        assert set(finished["input_event_ids"]) == original_ids
        if stage == "associate":
            assert finished["output"]["os_events"] == 0
            assert finished["output"]["linked_os_events"] == 0
        if stage == "retrieve":
            assert finished["output"]["result_count"] > 0
            assert set(finished["output"]["event_ids"]).issubset(original_ids)
    assert len(store.events(run["id"])) == len(original_ids)
    with store.connect() as db:
        assert db.execute("SELECT COUNT(*) FROM actions WHERE run_id=?", (run["id"],)).fetchone()[0] == 1


def test_label_revision_retains_previous_value(library):
    store, dataset = library
    case = store.get("cases", store.list_cases(dataset_id=dataset["id"], limit=1)["items"][0]["id"])
    changes = {"task_type": case["task_type"], "outcome": case["outcome"], "fault_type": "已人工复核", "labels": case["labels"]}
    updated = store.revise_case(case["id"], changes)
    assert updated["fault_type"] == "已人工复核"
    with store.connect() as db:
        row = db.execute("SELECT previous, current FROM label_revisions WHERE case_id=?", (case["id"],)).fetchone()
    assert json.loads(row["previous"])["fault_type"] == case["fault_type"]
    assert json.loads(row["current"])["fault_type"] == "已人工复核"


@pytest.mark.asyncio
async def test_retry_creates_independent_replay(library):
    store, dataset = library
    case_id = store.list_cases(dataset_id=dataset["id"], limit=1)["items"][0]["id"]
    first = replay_case(store, case_id)
    worker = JobWorker(store)
    job = worker.submit(first["id"], "respond", "retry_task", {})
    await worker.execute(store.next_job())
    result = store.get("jobs", job["id"])
    assert result["state"] == "succeeded", result["error"]
    second = store.get("runs", result["output"]["next_run_id"])
    assert second["id"] != first["id"]
    first_events = store.events(first["id"])
    second_events = store.events(second["id"])
    assert [event.content for event in first_events] == [event.content for event in second_events]
    assert {event.event_id for event in first_events}.isdisjoint({event.event_id for event in second_events})


def test_same_source_version_is_not_silently_overwritten(library):
    store, dataset = library
    from sqlite3 import IntegrityError

    with pytest.raises(IntegrityError):
        import_dataset(store, DatasetImport(name="同一版本", source=dataset["source"], version=dataset["version"],
                                            format="who_when", path=str(ROOT / "vendor/WhoWhen/Who&When/Hand-Crafted")))
    assert store.list_cases(dataset_id=dataset["id"])["total"] == 58


def test_invalid_parameters_do_not_create_jobs(library):
    store, dataset = library
    case_id = store.list_cases(dataset_id=dataset["id"], limit=1)["items"][0]["id"]
    run = replay_case(store, case_id)
    worker = JobWorker(store)
    with pytest.raises(ValidationError):
        worker.submit(run["id"], "retrieve", "fts5_bm25", {"limit": 0})
    with pytest.raises(ValidationError):
        worker.submit(run["id"], "prepare", "normalize_filter", {"sources": ["unknown"]})
    with pytest.raises(ValidationError):
        worker.submit(run["id"], "diagnose", "who_all", {"unexpected_parameter": True})
    assert store.jobs(run["id"]) == []


def test_retrieval_applies_event_scope_before_result_limit(library):
    store, dataset = library
    cases = store.list_cases(dataset_id=dataset["id"], limit=100)["items"]
    case = next(item for item in cases if item["source_id"] == "24")
    run = replay_case(store, case["id"])
    full = store.search(run["id"], "Orchestrator", limit=100)
    assert len(full) > 1
    selected_id = full[-1]["event_id"]
    selected = store.search(run["id"], "Orchestrator", limit=1, event_ids=[selected_id])
    assert [item["event_id"] for item in selected] == [selected_id]
    assert store.search(run["id"], "Orchestrator", event_ids=[]) == []


def test_observation_links_preserve_identity_and_separate_destinations(library):
    store, dataset = library
    case = store.list_cases(dataset_id=dataset["id"], limit=1)["items"][0]
    first = store.observation_link("local-project", "case", case["id"])
    assert UUID(first["remote_id"]).version == 7
    store.update_observation_link("local-project", "case", case["id"], {"revision": case["updated_at"]})
    repeated = store.observation_link("local-project", "case", case["id"])
    assert repeated["remote_id"] == first["remote_id"]
    assert repeated["metadata"] == {"revision": case["updated_at"]}
    other = store.observation_link("other-project", "case", case["id"])
    assert other["remote_id"] != first["remote_id"]


@pytest.mark.asyncio
async def test_pipeline_queues_one_observation_after_pending_work(library):
    store, dataset = library
    case_id = store.list_cases(dataset_id=dataset["id"], limit=1)["items"][0]["id"]
    run = replay_case(store, case_id)
    worker = JobWorker(store)
    worker.submit(run["id"], "prepare", "normalize_filter", {})
    assert store.queue_observation(run["id"]) is None
    await worker.execute(store.next_job())
    published = store.queue_observation(run["id"])
    assert published["stage"] == "observe"
    assert store.queue_observation(run["id"]) is None
    assert len([job for job in store.jobs(run["id"]) if job["stage"] == "observe"]) == 1
    assert store.next_job()["id"] == published["id"]
    assert store.queue_observation(run["id"], manual=True)["id"] == published["id"]
    follow_up = store.queue_observation(run["id"], after_archive=True)
    assert follow_up["id"] != published["id"]
    assert store.queue_observation(run["id"], after_archive=True) is None
    independent = replay_case(store, case_id)
    with ThreadPoolExecutor(max_workers=6) as executor:
        submitted = list(executor.map(lambda _: store.queue_observation(independent["id"], manual=True), range(6)))
    assert len({job["id"] for job in submitted}) == 1
