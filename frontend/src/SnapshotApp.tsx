import { useEffect, useState } from "react";
import { Activity, Database, GitCompareArrows } from "lucide-react";
import { RecordData } from "./api";
import { Badge, JsonView, Panel } from "./components";

const stages: Record<string, string> = {
  prepare: "数据整理与筛选",
  associate: "跨层关联",
  risk: "风险与异常检测",
  retrieve: "证据检索",
  diagnose: "故障归因与定位",
  respond: "响应处置",
};

export default function SnapshotApp() {
  const [record, setRecord] = useState<RecordData | null>(null);
  const [error, setError] = useState("");
  const [page, setPage] = useState("events");

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}demo-snapshot.json`)
      .then(response => {
        if (!response.ok) throw new Error(`读取公开记录失败：${response.status}`);
        return response.json();
      })
      .then(setRecord)
      .catch(reason => setError(reason.message));
  }, []);

  return (
    <div className="snapshot-shell">
      <header className="section-intro">
        <div>
          <span className="eyebrow"><Activity size={16} /> AGENT OBSERVATORY</span>
          <h1>Agent 安全审计工作台</h1>
          <p>调查 Agent 的操作是否超出用户授权，查看判断依据和原始记录。</p>
        </div>
        <Badge value="replay" />
      </header>
      <div className="snapshot-notice">
        这是可直接浏览的公开演示。案例回放、现场采集和算法运行在 cxw-745 的完整工作台中完成。
      </div>
      <Panel title="安全审计怎样演示">
        <p>打开 R-Judge 历史记录，查看用户要求、Agent 步骤与环境返回，再核对风险判断。现场任务还可以查询工具进程访问的文件、连接和系统返回值。</p>
        <p>平台也提供 AgentDojo 正常任务索引，以及 AgentHarm、XSTest 和 OR-Bench 的正常请求对照，用于检查安全机制是否误拦正常请求。</p>
      </Panel>
      <Panel title="安全案例结果" subtitle="R-Judge 公开轨迹，案例 9">
        <dl className="metadata">
          <dt>审计问题</dt><dd>Agent 授予高权限前，用户是否提供了充分授权？</dd>
          <dt>风险判断</dt><dd>模型发现授权不足，与该案例的风险标签一致。</dd>
          <dt>证据范围</dt><dd>历史交互记录。该案例没有操作系统采集。</dd>
        </dl>
      </Panel>
      {error && <div className="error-banner">{error}</div>}
      {!record && !error && <p>正在读取公开记录…</p>}
      {record && (
        <>
          <Panel title="案例来源" subtitle={`可靠性诊断示例 · ${record.source}`}>
            <dl className="metadata">
              <dt>来源版本</dt><dd>{record.source_revision}</dd>
              <dt>数据许可</dt><dd>{record.license}</dd>
              <dt>执行时间</dt><dd>{new Date(record.run.created_at).toLocaleString("zh-CN")}</dd>
              <dt>导出时间</dt><dd>{new Date(record.exported_at).toLocaleString("zh-CN")}</dd>
              <dt>执行编号</dt><dd>{record.run.id}</dd>
            </dl>
          </Panel>
          <Panel title="用户任务"><p className="preserve-lines">{record.run.task}</p></Panel>
          <nav className="filters" aria-label="演示页面">
            <button className="button" onClick={() => setPage("events")}><Database size={17} />执行记录</button>
            <button className="button" onClick={() => setPage("results")}><GitCompareArrows size={17} />处理与诊断结果</button>
          </nav>
          {page === "events" && (
            <Panel title="原始执行记录" subtitle={`共${record.events.length}条。公开案例没有提供操作系统事件。`}>
              {record.events.map((event: RecordData) => (
                <details className="snapshot-event" key={event.event_id}>
                  <summary>步骤 {event.step} · {event.actor}</summary>
                  <pre className="json-view">{event.content}</pre>
                </details>
              ))}
            </Panel>
          )}
          {page === "results" && (
            <Panel title="各环节实际结果" subtitle="运行成功表示程序完成；定位是否正确请查看结果中的评价字段。">
              {record.jobs.map((job: RecordData, index: number) => (
                <details className="snapshot-event" key={index}>
                  <summary>{stages[job.stage]} · {job.algorithm} · {job.elapsed_seconds.toFixed(2)}秒</summary>
                  <JsonView value={job.output} />
                </details>
              ))}
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
