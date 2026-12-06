import { useEffect, useRef, useState } from "react";
import { Archive, Download, FileDown, ListChecks, Play, Plus, Search, Workflow } from "lucide-react";
import { api, post, pretty, RecordData } from "../api";
import { Badge, Empty, EventRow, JobResult, JsonView, Panel, RunPicker } from "../components";
import { RelationshipGraph } from "../Graph";
import { LiveTaskModal } from "./LiveTaskModal";
import { CollectionBatches } from "./CollectionBatches";
import { ObservationPanel } from "./ObservationPanel";
import { SystemEvidence } from "./SystemEvidence";

type Props = {
  runs: RecordData[];
  datasets: RecordData[];
  registry: RecordData;
  modelConfigured: boolean;
  selected: string;
  setSelected: (id: string) => void;
  tick: number;
  requestedSection: string;
  requestedStage: string;
  refresh: () => void;
  fail: (message: string) => void;
};

export function Workspace({ runs, datasets, registry, modelConfigured, selected, setSelected, tick, requestedSection, requestedStage, refresh, fail }: Props) {
  const [loadedRun, setRun] = useState<RecordData | null>(null);
  const [loadedEvents, setEvents] = useState<RecordData | null>(null);
  const [resources, setResources] = useState<RecordData | null>(null);
  const [evidence, setEvidence] = useState<RecordData | null>(null);
  const [source, setSource] = useState("");
  const [callId, setCallId] = useState("");
  const [offset, setOffset] = useState(0);
  const [stage, setStage] = useState("prepare");
  const appliedStage = useRef("");
  const [algorithm, setAlgorithm] = useState("normalize_filter");
  const [parameters, setParameters] = useState("{}");
  const [inputJob, setInputJob] = useState("");
  const [creating, setCreating] = useState(false);
  const [showBatches, setShowBatches] = useState(false);
  const [batchId, setBatchId] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("EACCES OR error OR failed");
  const [searchResults, setSearchResults] = useState<RecordData | null>(null);
  const [actionNotice, setActionNotice] = useState("");
  const [methodNotice, setMethodNotice] = useState("");
  const [methodError, setMethodError] = useState("");
  const run = loadedRun?.id === selected ? loadedRun : null;
  const filters = new URLSearchParams({ limit: "100", offset: String(offset) });
  if (source) filters.set("source", source);
  if (callId) filters.set("call_id", callId);
  const eventsPath = `/runs/${selected}/events?${filters}`;
  const events = loadedEvents?.path === eventsPath ? loadedEvents : null;

  useEffect(() => {
    setOffset(0);
    setSource("");
    setCallId("");
    setInputJob("");
    setSearchResults(null);
    setActionNotice("");
    setMethodNotice("");
    setMethodError("");
  }, [selected]);

  useEffect(() => {
    if (!selected) return;
    const request = new AbortController();
    const options = { signal: request.signal };
    Promise.all([
      api(`/runs/${selected}?compact=true`, options),
      api(`/runs/${selected}/resources`, options),
      api(`/runs/${selected}/system-evidence`, options),
    ]).then(([detail, memory, system]) => {
      if (request.signal.aborted) return;
      setRun(detail);
      setResources(memory);
      setEvidence(system);
    }).catch(error => {
      if (!request.signal.aborted) fail(error.message);
    });
    return () => request.abort();
  }, [selected, tick]);

  useEffect(() => {
    if (!selected) return;
    const request = new AbortController();
    api(eventsPath, { signal: request.signal }).then(records => {
      if (!request.signal.aborted) setEvents({ ...records, path: eventsPath });
    }).catch(error => {
      if (!request.signal.aborted) fail(error.message);
    });
    return () => request.abort();
  }, [selected, eventsPath, tick]);

  function jumpTo(id: string) {
    document.getElementById(id)?.scrollIntoView({ block: "start" });
  }

  function inspectSystemEvents(id: string) {
    setSource("os");
    setCallId(id);
    setOffset(0);
    jumpTo("run-events");
  }

  const methods: RecordData[] = registry.algorithms.filter((item: RecordData) => item.stage === stage);
  const method = methods.find(item => item.id === algorithm);

  function selectStage(id: string) {
    const first = registry.algorithms.find((item: RecordData) => item.stage === id);
    setStage(id);
    setInputJob("");
    setAlgorithm(first.id);
    setParameters(pretty(first.parameters));
  }

  useEffect(() => {
    if (!requestedStage) appliedStage.current = "";
    if (requestedStage !== appliedStage.current && registry.algorithms.some((item: RecordData) => item.stage === requestedStage)) {
      selectStage(requestedStage);
      appliedStage.current = requestedStage;
    }
  }, [requestedStage, registry]);

  useEffect(() => {
    if (!requestedSection) return;
    const target = document.getElementById(requestedSection);
    if (target) {
      target.tabIndex = -1;
      target.scrollIntoView({ block: "start" });
      target.focus({ preventScroll: true });
    }
  }, [requestedSection, run?.id]);

  async function launch() {
    setBusy(true);
    setMethodError("");
    setMethodNotice("");
    try {
      await post(`/runs/${selected}/stages`, {
        stage, algorithm, params: JSON.parse(parameters), input_job_id: inputJob || null,
      });
      setMethodNotice("已提交所选方法。");
      refresh();
    } catch (error) {
      setMethodError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function pipeline() {
    setBusy(true);
    setMethodError("");
    setMethodNotice("");
    try {
      await post(`/runs/${selected}/pipeline`, {});
      setMethodNotice("已提交六个环节。");
      refresh();
    } catch (error) {
      setMethodError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function search() {
    setBusy(true);
    try {
      setSearchResults(await post(`/runs/${selected}/stages`, {
        stage: "retrieve", algorithm: "fts5_bm25", params: { query, limit: 20 },
      }));
      refresh();
    } catch (error) {
      fail((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function archive() {
    setBusy(true);
    try {
      await post(`/runs/${selected}/archive`, {
        version: "v1", task_type: "数据分析", fault_type: "未分类", labels: {},
      });
      setActionNotice("已保存到项目采集记录数据集。");
      refresh();
    } catch (error) {
      fail((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function publishObservation() {
    setBusy(true);
    try {
      await post(`/runs/${selected}/observation`, {});
      setActionNotice("已提交 Opik 同步任务。");
      refresh();
    } catch (error) {
      fail((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const observation = run?.jobs.find((job: RecordData) => job.stage === "observe" && job.state === "succeeded");
  const latestObservation = run?.jobs.find((job: RecordData) => job.stage === "observe");
  const execution = run?.jobs.find((job: RecordData) => job.stage === "execute");

  return (
    <>
      <div className="section-intro workspace-intro" id="capture-actions">
        <div>
          <h1>执行与处理工作台</h1>
          <p>从任务输入、模型与工具调用，查到报告和系统证据。</p>
        </div>
        <div className="button-group">
          <button className="button primary" onClick={() => setCreating(true)}><Plus size={17} />现场任务</button>
          <button className="button" aria-expanded={showBatches} onClick={() => setShowBatches(!showBatches)}><ListChecks size={17} />采集批次</button>
        </div>
      </div>
      {showBatches && <CollectionBatches selected={batchId} onSelect={setBatchId} tick={tick} fail={fail}
        onRun={id => { setSelected(id); setShowBatches(false); }} />}
      <RunPicker runs={runs} selected={selected} onSelect={setSelected} />
      {!run ? (
        <Panel title={selected ? "执行详情" : "开始一次执行"}>
          <Empty>{selected ? "正在读取所选执行。" : "在数据集中选择公开案例进行回放，或创建现场任务。"}</Empty>
        </Panel>
      ) : (
        <>
          <nav className="section-nav" aria-label="执行详情导航">
            <button onClick={() => jumpTo("run-overview")}>任务概况</button>
            <button onClick={() => jumpTo("run-opik")}>Opik 观测</button>
            <button onClick={() => jumpTo("run-system")}>系统证据 {evidence?.event_count ? evidence.event_count.toLocaleString() : ""}</button>
            <button onClick={() => jumpTo("run-methods")}>运行方法</button>
            <button onClick={() => jumpTo("run-events")}>执行事件</button>
            <button onClick={() => jumpTo("run-results")}>运行结果</button>
          </nav>
          <Panel
            id="run-overview" title={run.title}
            actions={<div className="button-group"><Badge value={run.mode} /><Badge value={run.state} /><Badge value={run.outcome} /></div>}
          >
            <div className="run-actions">
              <div className="action-group" aria-label="产物与归档">
                <a className="button compact" href={`/api/runs/${selected}/report`}><FileDown size={15} />报告</a>
                {run.summary.report_created && <a className="button compact" href={`/api/runs/${selected}/artifacts/report.csv`}>下载统计 CSV</a>}
                <a className="button compact" href={`/api/runs/${selected}/export`}><Download size={15} />原始记录</a>
                {run.mode === "live" && (
                  <button className="button compact" onClick={archive} disabled={busy || !["completed", "failed", "interrupted"].includes(run.state)}>
                    <Archive size={15} />保存到数据集
                  </button>
                )}
                {execution?.output?.archive_dataset_id && <a className="button compact"
                  href={`#page=datasets&dataset=${execution.output.archive_dataset_id}`}>查看自动归档数据</a>}
              </div>
            </div>
            {actionNotice && <div className="inline-notice" role="status">{actionNotice}</div>}
            <div className="run-facts">
              <div><small>执行编号</small><code>{run.id}</code></div>
              <div><small>建立时间</small><span>{new Date(run.created_at).toLocaleString("zh-CN")}</span></div>
              <div><small>执行模型</small><strong>{run.config.model ?? "历史记录"}</strong></div>
              <div><small>方法运行成功</small><strong>{run.jobs.filter((job: RecordData) => job.state === "succeeded" && registry.stages[job.stage]).length}</strong></div>
            </div>
            {execution && <div className="collection-run-progress">
              <Badge value={execution.state} /><span>{run.config.scenario_label ?? run.config.scenario}</span>
              <span>{evidence?.event_count ?? 0} 条系统事件</span><span>{resources?.sample_count ?? 0} 次资源采样</span>
              {run.summary.policy_result && <span>{run.summary.policy_result === "blocked" ? "工作台规则阻止了工具" : "工作台规则允许工具"}</span>}
            </div>}
            <div className="run-summary">
              <section><h3>任务输入</h3><p className="preserve-lines">{run.task}</p></section>
              <section><h3>任务产出</h3>
                {run.summary.actual_groups?.length ? (
                  <table><tbody>{run.summary.actual_groups.map((group: RecordData, index: number) => (
                    <tr key={index}><td>{String(group[run.config.group_column])}</td><td>{group.count}</td></tr>
                  ))}</tbody></table>
                ) : <p>{run.mode === "replay" ? "查看原有轨迹和本次分析结果。" : run.summary.stop_reason ?? "执行工具后显示实际结果。"}</p>}
                {run.summary.reference_verified && <p>已通过参考服务核查输入数据。</p>}
                {run.summary.final_answer && <details><summary>Agent 最终回答</summary><p className="preserve-lines">{run.summary.final_answer}</p></details>}
              </section>
            </div>
            {Object.keys(run.summary).length > 0 && (
              <details><summary>任务结果与采集记录</summary><JsonView value={run.summary} /></details>
            )}
          </Panel>
          <ObservationPanel key={run.id} runId={run.id} observation={observation} latest={latestObservation} busy={busy}
            onSync={publishObservation} onLocal={() => {
              setSource("");
              setCallId("");
              setOffset(0);
              jumpTo("run-events");
            }} />
          <SystemEvidence evidence={evidence} onInspect={inspectSystemEvents}
            qualityRunId={(run.mode === "live" && ["completed", "failed", "interrupted"].includes(run.state))
              || run.config.source === "agent-observatory/live" ? run.id : undefined} />
          <Panel title="进程内存" subtitle="Linux AgentSight 采样。RSS 峰值按进程统计，单位为 MiB。">
            {resources?.available ? (
              <details className="resource-table" open>
                <summary>{resources.sample_count} 次采样，{resources.processes.length} 个进程</summary>
                <div className="table-wrap"><table><thead><tr><th>进程</th><th>PID</th><th>RSS 峰值</th><th>采样次数</th></tr></thead>
                  <tbody>{resources.processes.map((process: RecordData) => (
                    <tr key={`${process.pid}-${process.command}`}><td>{process.command}</td><td>{process.pid}</td>
                      <td>{process.peak_rss_mb} MiB</td><td>{process.sample_count}</td></tr>
                  ))}</tbody></table></div>
              </details>
            ) : <div className="run-summary"><p>{run.mode === "replay" || run.state === "completed"
              ? "这次记录没有进程内存样本。" : "现场采样在执行结束后显示。"}</p></div>}
          </Panel>
          <Panel
            id="run-methods" title="六个处理环节" subtitle="选择环节和方法，查看输入和运行结果。"
            actions={<button className="button primary" disabled={busy || !modelConfigured}
              title={modelConfigured ? undefined : "服务器尚未配置 DeepSeek 凭据"} onClick={pipeline}><Workflow size={16} />运行六个环节</button>}
          >
            <div className="stage-grid">
              {Object.entries(registry.stages).map(([id, name], index) => (
                <button className={`stage-card ${stage === id ? "active" : ""}`} aria-pressed={stage === id} key={id} onClick={() => selectStage(id)}>
                  <span className="stage-number">{String(index + 1).padStart(2, "0")}</span>
                  <strong>{String(name)}</strong>
                  <small>{run.jobs.filter((job: RecordData) => job.stage === id && job.state === "succeeded").length} 次已完成</small>
                </button>
              ))}
            </div>
            <div className="algorithm-form">
              <label>
                选择方法
                <select value={algorithm} onChange={event => {
                  setAlgorithm(event.target.value);
                  setParameters(pretty(methods.find(item => item.id === event.target.value)!.parameters));
                }}>
                  {methods.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </label>
              <label>
                输入记录
                <select value={inputJob} onChange={event => setInputJob(event.target.value)}>
                  <option value="">当前执行的全部原始事件</option>
                  {run.jobs.filter((job: RecordData) => job.state === "succeeded" && job.output?.event_count !== undefined).map((job: RecordData) => (
                    <option key={job.id} value={job.id}>
                      {registry.stages[job.stage]} · {job.output.event_count} 条 · {job.id.slice(0, 8)}
                    </option>
                  ))}
                </select>
              </label>
              <button className="button primary" disabled={busy || !method || (method.needs_model && !modelConfigured)} onClick={launch}><Play size={16} />运行所选方法</button>
            </div>
            {method && (
              <div className="method-description">
                <p>{method.description}</p><span>版本：{method.version}</span>
                {method.needs_model && <span>{modelConfigured ? "使用 DeepSeek 模型" : "服务器尚未配置 DeepSeek 凭据"}</span>}
                <span>来源：{method.source.startsWith("http")
                  ? <a href={method.source} target="_blank" rel="noreferrer">查看开源实现</a>
                  : method.source}</span>
              </div>
            )}
            <details>
              <summary>方法参数</summary>
              <textarea aria-label="方法参数（JSON）" className="code-input" rows={5} value={parameters} onChange={event => setParameters(event.target.value)} />
            </details>
            {methodError && <div className="error-banner panel-feedback" role="alert">{methodError}</div>}
            {methodNotice && <div className="inline-notice" role="status">
              {methodNotice} <button className="text-button" onClick={() => jumpTo("run-results")}>查看运行结果</button>
            </div>}
          </Panel>
          <div className="workspace-columns">
            <Panel id="run-events" title="执行事件" subtitle="展开事件查看原文、调用编号和采集字段。">
              <div className="filters">
                <select aria-label="事件来源" value={source} onChange={event => { setSource(event.target.value); setCallId(""); setOffset(0); }}>
                  <option value="">全部来源</option><option value="agent">Agent</option><option value="tool">工具</option>
                  <option value="os">操作系统</option><option value="model">模型请求与回答</option><option value="runtime">运行服务</option>
                </select>
                {callId && <button className="button compact" onClick={() => { setCallId(""); setOffset(0); }}>清除调用筛选</button>}
                {events && <span className="muted">{events.total.toLocaleString()} 条</span>}
              </div>
              {events ? <div key={eventsPath} className="event-list">
                {events.items.length ? events.items.map((event: RecordData) => <EventRow key={event.event_id} event={event} />)
                  : <Empty>当前筛选没有事件。</Empty>}
              </div> : <Empty>正在读取事件…</Empty>}
              {events && <div className="pagination">
                <button className="button compact" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 100))}>上一页</button>
                <span>{Math.min(offset + 1, events.total)} — {Math.min(offset + 100, events.total)}</span>
                <button className="button compact" disabled={offset + 100 >= events.total} onClick={() => setOffset(offset + 100)}>下一页</button>
              </div>}
            </Panel>
            <Panel id="run-results" title="各环节运行结果" subtitle="展开结果查看输出、证据或报错。">
              <form className="evidence-search" onSubmit={event => { event.preventDefault(); void search(); }}>
                <input aria-label="证据关键词" value={query} onChange={event => setQuery(event.target.value)} placeholder="例如 EACCES 或 failed" />
                <button className="button compact" type="submit" disabled={busy || !query.trim()}><Search size={16} />检索</button>
              </form>
              {searchResults && <div className="inline-notice" role="status">检索任务已建立 · {searchResults.id.slice(0, 8)}</div>}
              {run.jobs.length === 0 && <Empty>选择一个环节运行，即可查看结果。</Empty>}
              {run.jobs.map((job: RecordData) => (
                <div key={job.id}>
                  <JobResult job={job} stageName={job.stage === "observe" ? "Opik观测同步" : registry.stages[job.stage] ?? "Agent实际执行"} />
                  {job.stage === "associate" && job.state === "succeeded" && (
                    <details className="graph-details"><summary>查看跨层关系图</summary><RelationshipGraph graph={job.output.graph} /></details>
                  )}
                </div>
              ))}
            </Panel>
          </div>
        </>
      )}
      {creating && (
        <LiveTaskModal
          datasets={datasets} onClose={() => setCreating(false)}
          onCreated={id => { setCreating(false); setSelected(id); refresh(); }}
          onBatch={id => { setCreating(false); setBatchId(id); setShowBatches(true); refresh(); }}
        />
      )}
    </>
  );
}
