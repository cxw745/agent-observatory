import stat
from uuid import uuid4

from backend.datasets import replay_case
from backend.model_catalog import select_model
from backend.schemas import ReviewParameters
from backend.stages.registry import Context, register
from backend.store import encode, now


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
        model = select_model()
        run = context.store.add_run(previous["title"], "live", previous["task"],
                                    {**previous["config"], "parent_run_id": previous["id"],
                                     "model_id": model.id, "model": model.name, "agent_strategy": "single"})
        job = context.store.create_job(run["id"], "execute", "single", {}, [])
        result = {"next_run_id": run["id"], "next_job_id": job["id"], "mode": "live"}
    return record_action(context, "retry_task", result)


@register(id="restore_file_access", stage="respond", name="恢复实验文件访问并重新执行", description="恢复本次实验输入文件的访问权限，保留实际权限变化，启动正常条件的重新执行。",
          version="1.0", source="项目实验资源处置接口")
async def restore_file_access(context: Context, params: dict):
    if context.run["mode"] != "live":
        raise ValueError("此操作需要现场任务")
    model = select_model()
    path = context.store.directory / "runs" / context.run["id"] / "input.csv"
    before = stat.S_IMODE(path.stat().st_mode)
    path.chmod(0o600)
    after = stat.S_IMODE(path.stat().st_mode)
    run = context.store.add_run(context.run["title"], "live", context.run["task"],
                                {**context.run["config"], "scenario": "normal", "parent_run_id": context.run["id"],
                                 "response": "restore_file_access", "model_id": model.id, "model": model.name,
                                 "agent_strategy": "single"})
    job = context.store.create_job(run["id"], "execute", "single", {}, [])
    return record_action(context, "restore_file_access", {"path": str(path), "before_mode": oct(before), "after_mode": oct(after),
                                                          "next_run_id": run["id"], "next_job_id": job["id"]})
