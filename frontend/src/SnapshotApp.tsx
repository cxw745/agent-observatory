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
          <h1>Agent执行观测与故障诊断</h1>
          <p>公开案例展示 · 使用系统实际运行后导出的记录。</p>
        </div>
        <Badge value="replay" />
      </header>
      <div className="snapshot-notice">
        此页面展示已保存的真实结果。启动Agent、系统采集、导入数据和运行算法需要连接完整实验平台。
      </div>
      {error && <div className="error-banner">{error}</div>}
      {!record && !error && <p>正在读取公开记录…</p>}
      {record && (
        <>
          <Panel title="案例来源" subtitle={record.source}>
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
