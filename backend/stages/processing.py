import json
from collections import Counter

import networkx as nx

from backend.schemas import FilterParameters, RetrievalParameters
from backend.stages.registry import Context, register


@register(id="normalize_filter", stage="prepare", name="事件整理与条件筛选",
          description="检查统一事件结构，保留原始来源，按类型筛选并检查重复事件。",
          version="1.0", source="Pydantic与标准JSON", parameters={"sources": [], "kinds": [], "deduplicate": True}, parameter_model=FilterParameters)
async def prepare(context: Context, params: dict) -> dict:
    selected = []
    seen = set()
    duplicates = []
    for event in context.events:
        if params.get("sources") and event.source not in params["sources"]:
            continue
        if params.get("kinds") and event.kind not in params["kinds"]:
            continue
        identity = event.model_dump(exclude={"event_id", "raw_ref"})
        key = json.dumps(identity, sort_keys=True, ensure_ascii=False)
        if params.get("deduplicate", True) and key in seen:
            duplicates.append(event.event_id)
            continue
        seen.add(key)
        selected.append(event)
    return {"input_count": len(context.events), "output_count": len(selected),
            "event_ids": [event.event_id for event in selected], "duplicates": duplicates,
            "sources": dict(Counter(event.source for event in selected)),
            "kinds": dict(Counter(event.kind for event in selected))}


@register(id="identity_graph", stage="associate", name="调用与进程身份关联",
          description="依据任务、工具调用与采集进程身份建立关系图，保留每条关系的依据。",
          version="1.0", source="NetworkX DiGraph")
async def associate(context: Context, params: dict) -> dict:
    graph = nx.DiGraph()
    run_id = context.run["id"]
    graph.add_node(run_id, label=context.run["title"], type="run")
    linked_os = 0
    os_count = 0
    for event in context.events:
        graph.add_node(event.event_id, label=f"{event.actor} · {event.kind}", type=event.source, step=event.step)
        graph.add_edge(run_id, event.event_id, relation="belongs_to_run", basis="事件所属执行编号")
        if event.call_id:
            call_node = f"call:{event.call_id}"
            graph.add_node(call_node, label=event.call_id, type="call")
            graph.add_edge(run_id, call_node, relation="run_call", basis="执行与调用编号")
            graph.add_edge(call_node, event.event_id, relation="call_event", basis="工具调用编号")
        if event.pid is not None:
            process_node = f"pid:{event.pid}:{event.payload.get('process_start', event.call_id or run_id)}"
            graph.add_node(process_node, label=f"PID {event.pid}", type="process")
            graph.add_edge(process_node, event.event_id, relation="process_event", basis="受控采集进程身份")
            if event.call_id:
                graph.add_edge(f"call:{event.call_id}", process_node, relation="executes", basis="工具执行器绑定")
        if event.source == "os":
            os_count += 1
            linked_os += int(event.call_id is not None)
    graph_data = nx.node_link_data(graph, edges="edges")
    return {"node_count": graph.number_of_nodes(), "edge_count": graph.number_of_edges(),
            "os_events": os_count, "linked_os_events": linked_os, "unlinked_os_events": os_count - linked_os,
            "graph": graph_data}


@register(id="system_rules", stage="risk", name="系统与工具错误规则",
          description="检查真实系统错误码、工具退出状态和明确的程序错误文本，列出命中的事件。",
          version="1.0", source="项目规则，依据系统返回值")
async def system_rules(context: Context, params: dict) -> dict:
    findings = []
    for event in context.events:
        reasons = []
        if event.payload.get("errno"):
            reasons.append(f"系统错误：{event.payload['errno']}")
        return_code = event.payload.get("return_code")
        if event.payload.get("policy_blocked"):
            reasons.append("工作台规则阻止调用")
        elif return_code is not None and return_code != 0:
            reasons.append(f"进程退出码：{return_code}")
        for marker in ["PermissionError", "FileNotFoundError", "ConnectionRefusedError", "Traceback (most recent call last)"]:
            if marker in event.content:
                reasons.append(marker)
        if reasons:
            findings.append({"event_id": event.event_id, "step": event.step, "actor": event.actor,
                             "severity": "error", "reasons": reasons, "evidence": event.content[:2000]})
    return {"finding_count": len(findings), "findings": findings, "checked_events": len(context.events)}


@register(id="fts5_bm25", stage="retrieve", name="BM25证据检索",
          description="使用SQLite FTS5全文索引检索原始事件，按BM25相关程度排序。",
          version="SQLite FTS5", source="https://www.sqlite.org/fts5.html",
          parameters={"query": "error OR failed OR EACCES", "limit": 20}, parameter_model=RetrievalParameters)
async def retrieve(context: Context, params: dict) -> dict:
    query = params["query"]
    results = context.store.search(context.run["id"], query, params["limit"],
                                   event_ids=[event.event_id for event in context.events])
    return {"query": query, "result_count": len(results), "results": results,
            "event_ids": [item["event_id"] for item in results], "score_order": "lower_is_better"}
