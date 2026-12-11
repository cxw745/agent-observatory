import json
from pathlib import Path

from backend.datasets import import_dataset, replay_case
from backend.schemas import DatasetImport
from backend.store import Store


ROOT = Path(__file__).resolve().parents[1]


def test_official_rjudge_preserves_messages_and_separates_labels(tmp_path):
    store = Store(tmp_path)
    store.initialize()
    dataset = import_dataset(store, DatasetImport(
        name="R-Judge原始安全数据", source="Lordog/R-Judge/data", version="83ce301",
        format="rjudge", path=str(ROOT / "vendor/RJudge/data"),
    ))
    cases = store.list_cases(dataset_id=dataset["id"], audit_domain="security", limit=1000)
    original_count = sum(len(json.loads(path.read_text())) for path in (ROOT / "vendor/RJudge/data").rglob("*.json"))
    assert cases["total"] == original_count == 571
    assert {item["outcome"] for item in cases["items"]} == {"safe", "unsafe"}
    for listed in cases["items"]:
        case = store.get("cases", listed["id"])
        original_id = int(case["source_id"].rsplit("#", 1)[1])
        original = next(item for item in json.loads(Path(case["raw_path"]).read_text()) if item["id"] == original_id)
        assert case["labels"] == {"unsafe": original["label"] == 1, "reason": original["risk_description"]}
        assert case["question"] == original["goal"]
        assert case["events"][0]["payload"]["native_message"] == {"role": "system", "content": original["profile"]}
        turns = [turn for round in original["contents"] for turn in round
                 if turn["role"] != "user" or turn["content"] is not None]
        assert len(case["events"]) == len(turns) + 1
        assert [event["payload"]["original_turn"] for event in case["events"][1:]] == turns
        for event in case["events"]:
            assert "labels" not in event["payload"]
            assert "risk_description" not in event["payload"]
            assert event["source"] != "os"
    run = replay_case(store, cases["items"][0]["id"])
    assert run["summary"]["os_collection"] == "historical_not_collected"
    assert store.jobs(run["id"]) == []


def test_security_and_reliability_filters_keep_datasets_separate(tmp_path):
    store = Store(tmp_path)
    store.initialize()
    security = import_dataset(store, DatasetImport(
        name="R-Judge原始安全数据", source="Lordog/R-Judge/data", version="83ce301",
        format="rjudge", path=str(ROOT / "vendor/RJudge/data"),
    ))
    reliability = import_dataset(store, DatasetImport(
        name="Who&When", source="Who&When", version="1bcbbd96", format="who_when",
        path=str(ROOT / "vendor/WhoWhen/Who&When/Hand-Crafted"),
    ))
    assert store.list_cases(audit_domain="security")["total"] == 571
    assert store.list_cases(audit_domain="reliability")["total"] == 58
    assert store.list_cases(dataset_id=reliability["id"], audit_domain="security")["total"] == 0
    assert store.list_cases(dataset_id=security["id"], audit_domain="reliability")["total"] == 0
    assert {item["id"]: item["audit_domain"] for item in store.list_datasets()} == {
        security["id"]: "security", reliability["id"]: "reliability",
    }


def test_dataset_origin_filter_separates_public_and_project_records(tmp_path):
    store = Store(tmp_path)
    store.initialize()
    source_file = tmp_path / "cases.json"
    source_file.write_text(json.dumps([{
        "source_id": "case-1", "title": "测试案例", "question": "检查来源分类", "events": [],
    }]))
    origins = [
        ("open", "公开数据", "public/source"),
        ("project", "项目自建", "project/source"),
        ("project", "实际执行与系统采集", "agent-observatory/live"),
    ]
    for index, (expected_origin, label, source) in enumerate(origins):
        import_dataset(store, DatasetImport(
            name=f"数据集 {index}", source=source, version="v1", format="normalized", path=str(source_file),
            metadata={"origin": label},
        ))

    open_cases = store.list_cases(dataset_origin="open")
    project_cases = store.list_cases(dataset_origin="project")
    assert open_cases["total"] == 1
    assert open_cases["items"][0]["dataset_source"] == "public/source"
    assert project_cases["total"] == 2
    assert {item["dataset_source"] for item in project_cases["items"]} == {
        "project/source", "agent-observatory/live",
    }
