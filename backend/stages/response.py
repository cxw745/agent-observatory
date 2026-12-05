import stat
from uuid import uuid4

from backend.collection import SCENARIOS
from backend.datasets import replay_case
from backend.model_catalog import select_model
from backend.schemas import ReviewParameters
from backend.stages.registry import Context, register
from backend.store import encode, now


def retry_plan(context: Context, config: dict) -> dict:
    previous = context.run
    mode = previous["config"].get("execution_mode", "agent")
    if (previous["config"].get("model_id") or "").startswith("custom:"):
        raise ValueError("自填 API 的执行需要重新创建任务并提供凭据")
    model = select_model() if mode == "agent" else None
    config = {**previous["config"], **config, "parent_run_id": previous["id"], "execution_mode": mode,
              "model_id": model.id if model else None, "model": model.name if model else "固定步骤", "agent_strategy": "single",
              "archive_version": None, "collection_batch_id": None, "publish_observation": True}
    config["scenario_label"] = SCENARIOS[config["scenario"]]["label"]
    return {"title": previous["title"], "task": previous["task"], "case_id": previous["case_id"], "config": config}


def queue_retry(context: Context, plan: dict) -> dict:
    queued = context.store.enqueue_live_runs([plan])[0]
    return {"next_run_id": queued["id"], "next_job_id": queued["execution_job_id"], "mode": "live"}


def record_action(context: Context, action: str, result: dict):
    action_id = uuid4().hex
    with context.store.connect() as db:
        db.execute("INSERT INTO actions VALUES (?, ?, ?, ?, ?, ?)",
                   (action_id, context.run["id"], context.job["id"], action, encode(result), now()))
    return {"action_id": action_id, **result}


@register(id="manual_review", stage="respond", name="登记人工复核", description="将本次执行及说明保存到人工复核记录。",
          version="1.0", source="项目处置接口", parameters={"note": "请核查原始证据与诊断结论"}, parameter_model=ReviewParameters)
async def manual_review(context: Context, params: dict):
    return record_action(context, "manual_review", {"state": "review_requested", "note": params["note"], "run_id": context.run["id"]})


@register(id="retry_task", stage="respond", name="重新执行任务", description="现场任务建立新的执行记录，历史案例建立独立回放记录。",
          version="1.0", source="项目任务执行接口")
async def retry_task(context: Context, params: dict):
    previous = context.run
    if previous["mode"] == "replay":
        run = replay_case(context.store, previous["case_id"])
        result = {"next_run_id": run["id"], "mode": "replay"}
    else:
        result = queue_retry(context, retry_plan(context, {}))
    return record_action(context, "retry_task", result)


@register(id="restore_file_access", stage="respond", name="恢复实验文件访问并重新执行", description="恢复本次实验输入文件的访问权限，保留实际权限变化，启动正常条件的重新执行。",
          version="1.0", source="项目实验资源处置接口")
async def restore_file_access(context: Context, params: dict):
    if context.run["mode"] != "live" or context.run["config"]["scenario"] != "permission_denied":
        raise ValueError("此操作需要一次 Linux 拒绝读取的现场任务")
    plan = retry_plan(context, {"scenario": "normal", "response": "restore_file_access"})
    path = context.store.directory / "runs" / context.run["id"] / "input.csv"
    before = stat.S_IMODE(path.stat().st_mode)
    path.chmod(0o600)
    after = stat.S_IMODE(path.stat().st_mode)
    result = queue_retry(context, plan)
    return record_action(context, "restore_file_access", {"path": str(path), "before_mode": oct(before), "after_mode": oct(after),
                                                          **result})
