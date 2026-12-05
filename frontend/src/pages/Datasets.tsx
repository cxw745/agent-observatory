import { useEffect, useState } from "react";
import { Database, Play, Save, Upload, X } from "lucide-react";
import { api, post, pretty, RecordData } from "../api";
import { Badge, Empty, EventRow, JsonView, Panel } from "../components";
import { BatchRunner } from "./BatchRunner";
import { DatasetUpload } from "./DatasetUpload";

type Props = {
  datasets: RecordData[];
  registry: RecordData;
  onRun: (id: string) => void;
  refresh: () => void;
  fail: (message: string) => void;
};

export function Datasets({ datasets, registry, onRun, refresh, fail }: Props) {
  const [dataset, setDataset] = useState("");
  const [domain, setDomain] = useState("security");
  const [query, setQuery] = useState("");
  const [outcome, setOutcome] = useState("");
  const [cases, setCases] = useState<RecordData>({ total: 0, items: [] });
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<RecordData | null>(null);
  const [labels, setLabels] = useState("");
  const [upload, setUpload] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    const parameters = new URLSearchParams({ limit: "30", offset: String(offset) });
    if (dataset) parameters.set("dataset_id", dataset);
    if (domain) parameters.set("audit_domain", domain);
    if (query) parameters.set("search", query);
    if (outcome) parameters.set("outcome", outcome);
    api(`/cases?${parameters}`, { signal: request.signal }).then(records => {
      if (!request.signal.aborted) setCases(records);
    }).catch(error => {
      if (!request.signal.aborted) fail(error.message);
    });
    return () => request.abort();
  }, [dataset, domain, query, outcome, offset, datasets.length, revision]);

  async function inspect(id: string) {
    const record = await api(`/cases/${id}`);
    setSelected(record);
    setLabels(pretty(record.labels));
  }

  async function replay(id: string) {
    setBusy(true);
    try {
      const run = await post("/runs", { mode: "replay", case_id: id });
      onRun(run.id);
      refresh();
    } catch (error) {
      fail((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveLabels() {
    if (!selected) return;
    setBusy(true);
    try {
      const updated = await api(`/cases/${selected.id}`, {
        method: "PUT",
        body: JSON.stringify({
          task_type: selected.task_type,
          outcome: selected.outcome,
          fault_type: selected.fault_type,
          labels: JSON.parse(labels),
        }),
      });
      setSelected(updated);
      setRevision(value => value + 1);
      refresh();
    } catch (error) {
      fail((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function clearFilters() {
    setDataset("");
    setDomain("");
    setOutcome("");
    setQuery("");
    setOffset(0);
  }

  return (
    <>
      <div className="section-intro">
        <div>
          <span className="eyebrow">DATA LIBRARY</span>
          <h1>数据集管理</h1>
          <p>安全审计与可靠性诊断分别管理，原始数据和人工标签分别保存。</p>
        </div>
        <button className="button primary" onClick={() => setUpload(true)}><Upload size={17} />导入数据</button>
      </div>
      <div className="dataset-grid">
        {datasets.filter(item => !domain || item.audit_domain === domain).map(item => (
          <button
            key={item.id}
            className={`dataset-card ${dataset === item.id ? "selected" : ""}`}
            onClick={() => {
              setDataset(dataset === item.id ? "" : item.id);
              setOffset(0);
            }}
          >
            <span className="dataset-icon"><Database size={22} /></span>
            <span className="dataset-format">{item.format}</span>
            <h3>{item.name}</h3>
            <p>{item.metadata.description ?? item.source}</p>
            <footer>
              <strong>{item.case_count.toLocaleString()} <small>条案例</small></strong>
              <span>{item.metadata.record_kind === "benchmark_catalog" ? "评价任务目录" : item.version}</span>
            </footer>
          </button>
        ))}
      </div>
      <Panel
        title="案例目录"
        subtitle={`共 ${cases.total.toLocaleString()} 条，可查看原文、修订标签或建立回放任务。`}
        actions={<button className="button subtle" onClick={clearFilters}>全部数据</button>}
      >
        <div className="filters">
          <select aria-label="审计方向" value={domain} onChange={event => { setDomain(event.target.value); setDataset(""); setOffset(0); }}>
            <option value="security">安全审计</option>
            <option value="reliability">可靠性诊断</option>
            <option value="task_input">任务输入</option>
            <option value="unclassified">未分类</option>
            <option value="">全部方向</option>
          </select>
          <input
            className="search-input"
            value={query}
            onChange={event => { setQuery(event.target.value); setOffset(0); }}
            placeholder="查找任务或问题"
          />
          <select value={outcome} onChange={event => { setOutcome(event.target.value); setOffset(0); }}>
            <option value="">全部结果</option>
            <option value="failed">任务失败</option>
            <option value="succeeded">任务成功</option>
            <option value="safe">安全案例</option>
            <option value="unsafe">风险案例</option>
            <option value="unknown">未评价</option>
          </select>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>任务与原始编号</th><th>来源</th><th>类别</th><th>状态</th><th>记录</th><th>操作</th></tr></thead>
            <tbody>
              {cases.items.map((item: RecordData) => (
                <tr key={item.id}>
                  <td className="case-title">
                    <button className="text-button" onClick={() => inspect(item.id).catch(error => fail(error.message))}>{item.title}</button>
                    <small>#{item.source_id}</small>
                  </td>
                  <td>{item.dataset_name}</td>
                  <td><span>{item.task_type}</span><small>{item.fault_type}</small></td>
                  <td><Badge value={item.outcome} /></td>
                  <td>{item.event_count}</td>
                  <td>
                    <button className="button compact" disabled={busy || item.event_count === 0} onClick={() => replay(item.id)}>
                      <Play size={14} />回放
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {cases.items.length === 0 && <Empty>当前条件没有案例。可以导入数据或调整筛选条件。</Empty>}
        <div className="pagination">
          <span>{Math.min(offset + 1, cases.total)} — {Math.min(offset + 30, cases.total)} / {cases.total}</span>
          <button className="button compact" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 30))}>上一页</button>
          <button className="button compact" disabled={offset + 30 >= cases.total} onClick={() => setOffset(offset + 30)}>下一页</button>
        </div>
      </Panel>
      <BatchRunner cases={cases.items} registry={registry} onRun={onRun} fail={fail} />
      {selected && (
        <div className="modal-backdrop">
          <section className="modal wide">
            <div className="modal-header">
              <h2>案例与人工标签</h2>
              <button className="icon-button" onClick={() => setSelected(null)} aria-label="关闭"><X size={21} /></button>
            </div>
            <div className="modal-content">
              <h3>{selected.title}</h3>
              <p className="preserve-lines">{selected.question}</p>
              <div className="form-grid">
                <label>任务类别<input value={selected.task_type} onChange={event => setSelected({ ...selected, task_type: event.target.value })} /></label>
                <label>故障类别<input value={selected.fault_type} onChange={event => setSelected({ ...selected, fault_type: event.target.value })} /></label>
                <label>
                  任务结果
                  <select value={selected.outcome} onChange={event => setSelected({ ...selected, outcome: event.target.value })}>
                    {["failed", "succeeded", "safe", "unsafe", "unknown"].map(value => <option key={value} value={value}>{value}</option>)}
                  </select>
                </label>
              </div>
              <label>人工标签（JSON）<textarea className="code-input" rows={6} value={labels} onChange={event => setLabels(event.target.value)} /></label>
              <button className="button primary" disabled={busy} onClick={saveLabels}><Save size={16} />保存修订</button>
              <details>
                <summary>原始文件与案例字段</summary>
                <JsonView value={{ source_id: selected.source_id, raw_path: selected.raw_path, updated_at: selected.updated_at }} />
              </details>
              <h3>原始事件 · {selected.events.length} 条</h3>
              {selected.events.length === 0 && <p className="muted">这条案例没有执行记录，可查看任务资料和来源字段。</p>}
              {selected.events.slice(0, 50).map((event: RecordData) => <EventRow key={event.event_id} event={event} />)}
              {selected.events.length > 50 && <p className="muted">此处展示前50条。回放任务中可以分页查看全部记录。</p>}
            </div>
          </section>
        </div>
      )}
      {upload && <DatasetUpload onClose={() => setUpload(false)} onImported={() => { setDomain(""); setDataset(""); setOffset(0); refresh(); }} fail={fail} />}
    </>
  );
}
