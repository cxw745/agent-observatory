import { useEffect, useState } from "react";
import { ListChecks, Play, Save, Upload } from "lucide-react";
import { api, post, pretty, RecordData } from "../api";
import { Badge, Empty, EventRow, JsonView, Modal, Panel } from "../components";
import { BatchRunner } from "./BatchRunner";
import { DatasetLibrary } from "./DatasetLibrary";
import { DatasetUpload } from "./DatasetUpload";

type Props = {
  initialDataset: string;
  datasets: RecordData[];
  registry: RecordData;
  modelConfigured: boolean;
  onRun: (id: string) => void;
  refresh: () => void;
  fail: (message: string) => void;
};

const emptyCases = { total: 0, items: [] };

export function Datasets({ initialDataset, datasets, registry, modelConfigured, onRun, refresh, fail }: Props) {
  const [dataset, setDataset] = useState(initialDataset);
  const [domain, setDomain] = useState(initialDataset ? "" : "security");
  const [query, setQuery] = useState("");
  const [libraryQuery, setLibraryQuery] = useState("");
  const [outcome, setOutcome] = useState("");
  const [categoryField, setCategoryField] = useState("");
  const [categoryValue, setCategoryValue] = useState("");
  const [loadedCategories, setCategories] = useState<{ dataset: string; items: RecordData[] } | null>(null);
  const [loadedCases, setCases] = useState<RecordData | null>(null);
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<RecordData | null>(null);
  const [labels, setLabels] = useState("");
  const [upload, setUpload] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [editError, setEditError] = useState("");

  const parameters = new URLSearchParams({ limit: "30", offset: String(offset) });
  if (dataset) parameters.set("dataset_id", dataset);
  if (domain) parameters.set("audit_domain", domain);
  if (query.trim()) parameters.set("search", query.trim());
  if (outcome) parameters.set("outcome", outcome);
  if (categoryField && categoryValue) {
    parameters.set("category_field", categoryField);
    parameters.set("category_value", categoryValue);
  }
  const casesPath = `/cases?${parameters}`;
  const cases = loadedCases?.path === casesPath ? loadedCases : emptyCases;
  const selectedDataset = datasets.find(item => item.id === dataset);
  const publishedCount = selectedDataset?.metadata.published_count;
  const categories = loadedCategories?.dataset === dataset ? loadedCategories.items : [];
  const categoryFields = [...new Set(categories.map(item => String(item.field)))];
  const activeField = categoryField || (categoryFields.includes("real_world_harm") ? "real_world_harm" : categoryFields[0]);
  const activeCategories = categories.filter(item => item.field === activeField);
  const largestCategory = Math.max(1, ...activeCategories.map(item => Number(item.count)));

  function selectCategory(value: string) {
    setCategoryField(activeField);
    setCategoryValue(value);
    setOffset(0);
  }

  useEffect(() => {
    if (!dataset) return;
    const request = new AbortController();
    api<RecordData[]>(`/datasets/${dataset}/categories`, { signal: request.signal }).then(items => {
      if (!request.signal.aborted) setCategories({ dataset, items });
    }).catch(error => {
      if (!request.signal.aborted) fail(error.message);
    });
    return () => request.abort();
  }, [dataset, revision]);

  useEffect(() => {
    const request = new AbortController();
    const timer = window.setTimeout(() => {
      api(casesPath, { signal: request.signal }).then(records => {
        if (!request.signal.aborted) setCases({ ...records, path: casesPath });
      }).catch(error => {
        if (!request.signal.aborted) fail(error.message);
      });
    }, 200);
    return () => {
      window.clearTimeout(timer);
      request.abort();
    };
  }, [casesPath, datasets.length, revision]);

  async function inspect(id: string) {
    const record = await api(`/cases/${id}`);
    setSelected(record);
    setLabels(pretty(record.labels));
    setEditError("");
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
    setEditError("");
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
      setEditError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function clearFilters() {
    setDataset("");
    setDomain("");
    setOutcome("");
    setQuery("");
    setLibraryQuery("");
    setOffset(0);
    setCategoryField("");
    setCategoryValue("");
  }

  function changeDataset(id: string) {
    setDataset(id);
    setCategoryField("");
    setCategoryValue("");
    setOffset(0);
  }

  return (
    <>
      <div className="section-intro">
        <div>
          <h1>数据集管理</h1>
          <p>查找数据集、浏览原始案例、修订标签或开始回放。</p>
        </div>
        <button className="button primary" onClick={() => setUpload(true)}><Upload size={17} />导入数据</button>
      </div>
      <DatasetLibrary datasets={datasets} dataset={dataset} domain={domain} search={libraryQuery} onSearch={setLibraryQuery}
        onDomain={value => { setDomain(value); changeDataset(""); }} onClear={clearFilters}
        onSelect={id => changeDataset(dataset === id ? "" : id)} />
      <Panel
        id="dataset-cases" title={selectedDataset?.name ?? "案例目录"}
        subtitle={cases === emptyCases ? "正在读取案例…" : `共 ${cases.total.toLocaleString()} 条${publishedCount
          ? ` · 作者报告总量 ${publishedCount.toLocaleString()} 条` : ""}`}
        actions={<button className="button compact" onClick={() => document.getElementById("dataset-batch")?.scrollIntoView()}>
          <ListChecks size={16} />批量运行
        </button>}
      >
        <div className="filters">
          <input
            className="search-input"
            type="search"
            aria-label="查找案例"
            value={query}
            onChange={event => { setQuery(event.target.value); setOffset(0); }}
            placeholder="查找任务或问题"
          />
          <select aria-label="案例结果" value={outcome} onChange={event => { setOutcome(event.target.value); setOffset(0); }}>
            <option value="">全部结果</option>
            <option value="failed">任务失败</option>
            <option value="succeeded">任务成功</option>
            <option value="safe">安全案例</option>
            <option value="unsafe">风险案例</option>
            <option value="unknown">未评价</option>
          </select>
        </div>
        {activeField && categories.length > 0 && <div className="filters native-category-filters">
          <label>原生分类字段
            <select value={activeField} onChange={event => {
              setCategoryField(event.target.value);
              setCategoryValue("");
              setOffset(0);
            }}>
              {categoryFields.map(field => <option key={field}>{field}</option>)}
            </select>
          </label>
          <label>原生标签
            <select value={categoryValue} onChange={event => selectCategory(event.target.value)}>
              <option value="">全部标签</option>
              {activeCategories.map(item =>
                <option key={item.value} value={item.value}>{item.value} ({item.count.toLocaleString()})</option>)}
            </select>
          </label>
        </div>}
        {activeCategories.length > 0 && <details className="native-category-chart" open>
          <summary>{activeField} · 标签分布</summary>
          <p>点击标签筛选案例，再点一次清除。数量按当前子集统计，同一案例可有多个标签。</p>
          <div className="native-category-bars" role="group" aria-label="原生标签分布">
            {activeCategories.map(item => <button type="button" key={item.value} aria-pressed={categoryValue === item.value}
              onClick={() => selectCategory(categoryValue === item.value ? "" : item.value)}>
              <span className="native-bar-label">{item.value}</span>
              <span className="native-bar-track" aria-hidden="true"><span style={{width: `${100 * item.count / largestCategory}%`}} /></span>
              <strong>{item.count.toLocaleString()}</strong>
            </button>)}
          </div>
        </details>}
        <div className="table-wrap" role="region" aria-label="案例目录表格" tabIndex={0}>
          <table className="case-table">
            <thead><tr><th>任务与编号</th><th className="case-extra">来源</th><th className="case-extra">类别</th><th>状态</th><th className="case-extra">记录</th><th>操作</th></tr></thead>
            <tbody>
              {cases.items.map((item: RecordData) => (
                <tr key={item.id}>
                  <td className="case-title">
                    <button className="text-button" onClick={() => inspect(item.id).catch(error => fail(error.message))}>{item.title}</button>
                    <small>#{item.source_id}</small>
                    {item.native_categories?.length > 0 && <div className="native-category-tags">
                      {item.native_categories.filter((tag: RecordData) => !activeField || tag.field === activeField)
                        .map((tag: RecordData) => <span key={`${tag.field}:${tag.value}`} title={tag.field}>{tag.value}</span>)}
                    </div>}
                  </td>
                  <td className="case-extra">{item.dataset_name}</td>
                  <td className="case-extra"><span>{item.task_type}</span><small>{item.fault_type}</small></td>
                  <td><Badge value={item.outcome} /></td>
                  <td className="case-extra">{item.event_count}</td>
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
        {cases !== emptyCases && cases.items.length === 0 && <Empty>当前条件没有案例。</Empty>}
        <div className="pagination">
          <span>{Math.min(offset + 1, cases.total)} — {Math.min(offset + 30, cases.total)} / {cases.total}</span>
          <button className="button compact" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 30))}>上一页</button>
          <button className="button compact" disabled={offset + 30 >= cases.total} onClick={() => setOffset(offset + 30)}>下一页</button>
        </div>
      </Panel>
      <BatchRunner cases={cases.items} registry={registry} modelConfigured={modelConfigured} onRun={onRun} fail={fail} />
      {selected && (
        <Modal title="案例与人工标签" wide busy={busy} onClose={() => setSelected(null)}>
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
              {editError && <div className="error-banner" role="alert">{editError}</div>}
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
        </Modal>
      )}
      {upload && <DatasetUpload onClose={() => setUpload(false)} onImported={id => {
        clearFilters();
        setDataset(id);
        refresh();
      }} />}
    </>
  );
}
