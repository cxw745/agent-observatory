import { useEffect, useState } from "react";
import { Archive, Download, FileDown, Play, Plus, Search, Workflow } from "lucide-react";
import { api, post, pretty, RecordData } from "../api";
import { Badge, Empty, EventRow, JobResult, JsonView, Panel } from "../components";
import { RelationshipGraph } from "../Graph";
import { LiveTaskModal } from "./LiveTaskModal";
import { SystemEvidence } from "./SystemEvidence";

type Props = {
  runs: RecordData[];
  datasets: RecordData[];
  registry: RecordData;
  modelConfigured: boolean;
  selected: string;
  setSelected: (id: string) => void;
  tick: number;
  refresh: () => void;
  fail: (message: string) => void;
};

export function Workspace({ runs, datasets, registry, modelConfigured, selected, setSelected, tick, refresh, fail }: Props) {
  const [run, setRun] = useState<RecordData | null>(null);
  const [events, setEvents] = useState<RecordData>({ items: [], total: 0 });
  const [resources, setResources] = useState<RecordData | null>(null);
  const [evidence, setEvidence] = useState<RecordData | null>(null);
  const [source, setSource] = useState("");
  const [callId, setCallId] = useState("");
  const [offset, setOffset] = useState(0);
  const [stage, setStage] = useState("prepare");
  const [algorithm, setAlgorithm] = useState("normalize_filter");
  const [parameters, setParameters] = useState("{}");
  const [inputJob, setInputJob] = useState("");
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("EACCES OR error OR failed");
  const [searchResults, setSearchResults] = useState<RecordData | null>(null);

  async function load(signal: AbortSignal) {
    if (!selected) {
      setRun(null);
      setEvents({ items: [], total: 0 });
      setResources(null);
      setEvidence(null);
      return;
    }
    const filters = new URLSearchParams({ limit: "100", offset: String(offset) });
    if (source) filters.set("source", source);
    if (callId) filters.set("call_id", callId);
    const [detail, records, memory, system] = await Promise.all([
      api(`/runs/${selected}?compact=true`, { signal }),
      api(`/runs/${selected}/events?${filters}`, { signal }),
      api(`/runs/${selected}/resources`, { signal }),
      api(`/runs/${selected}/system-evidence`, { signal }),
    ]);
    if (signal.aborted) return;
    setRun(detail);
    setEvents(records);
    setResources(memory);
    setEvidence(system);
  }

  useEffect(() => {
    const request = new AbortController();
    load(request.signal).catch(error => {
      if (!request.signal.aborted) fail(error.message);
    });
    return () => request.abort();
  }, [selected, source, callId, offset, tick]);

  function inspectSystemEvents(id: string) {
    setSource("os");
    setCallId(id);
    setOffset(0);
    document.getElementById("run-events")?.scrollIntoView({ block: "start" });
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

  async function launch() {
    setBusy(true);
    try {
      await post(`/runs/${selected}/stages`, {
        stage, algorithm, params: JSON.parse(parameters), input_job_id: inputJob || null,
      });
      refresh();
    } catch (error) {
      fail((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function pipeline() {
    setBusy(true);
    try {
      await post(`/runs/${selected}/pipeline`, {});
      refresh();
    } catch (error) {
      fail((error as Error).message);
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
      refresh();
    } catch (error) {
      fail((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const observation = run?.jobs.find((job: RecordData) => job.stage === "observe" && job.state === "succeeded");

  return (
    <>
      <div className="section-intro workspace-intro">
        <div>
          <h1>执行与处理工作台</h1>
          <p>从任务输入、模型与工具调用，查到报告和系统证据。</p>
        </div>
        <button className="button primary" onClick={() => setCreating(true)}><Plus size={17} />现场任务</button>
      </div>
      <div className="run-selector">
        <label>
          当前执行
          <select
            value={selected}
            onChange={event => {
              setSelected(event.target.value);
              setOffset(0);
              setSource("");
              setCallId("");
              setSearchResults(null);
            }}
          >
            <option value="">选择一次执行</option>
            {runs.map(item => (
              <option key={item.id} value={item.id}>
                {item.title.slice(0, 60)} · {item.mode === "live" ? "现场" : "回放"} · {item.id.slice(0, 8)}
              </option>
            ))}
          </select>
        </label>
        {run && <><Badge value={run.mode} /><Badge value={run.state} /><Badge value={run.outcome} /></>}
      </div>
      {!run ? (
        <Panel title="开始一次执行"><Empty>在数据集中选择公开案例进行回放，或创建现场任务。</Empty></Panel>
      ) : (
        <>
          <Panel
            title={run.title} subtitle={run.mode === "live" ? "真实执行" : "历史回放"}
            actions={(
              <div className="button-group">
                <button className="button compact" onClick={publishObservation} disabled={busy}>写入Opik</button>
                {observation && (
                  <a className="button compact" href={observation.output.project_url} target="_blank" rel="noreferrer">打开Opik项目</a>
                )}
                {observation?.output.trace_url && <a className="button compact" href={observation.output.trace_url} target="_blank" rel="noreferrer">Opik 调用轨迹</a>}
                {observation?.output.dataset_url && <a className="button compact" href={observation.output.dataset_url} target="_blank" rel="noreferrer">Opik 数据集</a>}
                {observation?.output.experiment_url && <a className="button compact" href={observation.output.experiment_url} target="_blank" rel="noreferrer">Opik 实验结果</a>}
                <a className="button compact" href={`/api/runs/${selected}/report`}><FileDown size={15} />报告</a>
                {run.summary.report_created && <a className="button compact" href={`/api/runs/${selected}/artifacts/report.csv`}>下载统计 CSV</a>}
                <a className="button compact" href={`/api/runs/${selected}/export`}><Download size={15} />原始记录</a>
                {run.mode === "live" && (
                  <button className="button compact" onClick={archive} disabled={busy || !["completed", "failed", "interrupted"].includes(run.state)}>
                    <Archive size={15} />保存到数据集
                  </button>
                )}
              </div>
            )}
          >
            <div className="run-facts">
              <div><small>执行编号</small><code>{run.id}</code></div>
              <div><small>建立时间</small><span>{new Date(run.created_at).toLocaleString("zh-CN")}</span></div>
              <div><small>执行模型</small><strong>{run.config.model ?? "历史记录"}</strong></div>
              <div><small>已完成环节</small><strong>{run.jobs.filter((job: RecordData) => job.state === "succeeded").length}</strong></div>
            </div>
            <div className="run-summary">
              <section><h3>任务输入</h3><p className="preserve-lines">{run.task}</p></section>
              <section><h3>任务产出</h3>
                {run.summary.actual_groups?.length ? (
                  <table><tbody>{run.summary.actual_groups.map((group: RecordData, index: number) => (
                    <tr key={index}><td>{String(group[run.config.group_column])}</td><td>{group.count}</td></tr>
                  ))}</tbody></table>
                ) : <p>{run.mode === "replay" ? "查看公开轨迹和本次分析结果。" : "产物将在现场执行后显示。"}</p>}
                {run.summary.reference_verified && <p>已通过参考服务核查输入数据。</p>}
                {run.summary.final_answer && <details><summary>Agent 最终回答</summary><p className="preserve-lines">{run.summary.final_answer}</p></details>}
              </section>
            </div>
            {Object.keys(run.summary).length > 0 && (
              <details><summary>任务结果与采集记录</summary><JsonView value={run.summary} /></details>
            )}
          </Panel>
          <SystemEvidence evidence={evidence} onInspect={inspectSystemEvents} />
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
            ) : <div className="run-summary"><p>{run.mode === "replay" ? "这次回放没有附带进程内存采样。" : "现场采样在执行结束后显示。"}</p></div>}
          </Panel>
          <Panel
            title="六个处理环节" subtitle="每个环节独立运行，方法、参数、输入编号和输出均保留。"
            actions={<button className="button primary" disabled={busy || !modelConfigured}
              title={modelConfigured ? undefined : "服务器尚未配置 DeepSeek 凭据"} onClick={pipeline}><Workflow size={16} />运行六个环节</button>}
          >
            <div className="stage-grid">
              {Object.entries(registry.stages).map(([id, name], index) => (
                <button className={`stage-card ${stage === id ? "active" : ""}`} key={id} onClick={() => selectStage(id)}>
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
              <button className="button primary" disabled={busy || (method?.needs_model && !modelConfigured)} onClick={launch}><Play size={16} />运行所选方法</button>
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
              <textarea className="code-input" rows={5} value={parameters} onChange={event => setParameters(event.target.value)} />
            </details>
          </Panel>
          <div className="workspace-columns" id="run-events">
            <Panel title="执行事件" subtitle="点击事件查看原文、关联编号和采集字段。">
              <div className="filters">
                <select aria-label="事件来源" value={source} onChange={event => { setSource(event.target.value); setCallId(""); setOffset(0); }}>
                  <option value="">全部来源</option><option value="agent">Agent</option><option value="tool">工具</option>
                  <option value="os">操作系统</option><option value="model">模型请求与回答</option>
                </select>
                {callId && <button className="button compact" onClick={() => { setCallId(""); setOffset(0); }}>清除调用筛选</button>}
                <span className="muted">{events.total.toLocaleString()} 条</span>
              </div>
              <div className="event-list">{events.items.map((event: RecordData) => <EventRow key={event.event_id} event={event} />)}</div>
              <div className="pagination">
                <button className="button compact" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 100))}>上一页</button>
                <span>{Math.min(offset + 1, events.total)} — {Math.min(offset + 100, events.total)}</span>
                <button className="button compact" disabled={offset + 100 >= events.total} onClick={() => setOffset(offset + 100)}>下一页</button>
              </div>
            </Panel>
            <Panel title="各环节运行结果" subtitle="程序错误保留原始信息；模型判断与人工标签分别展示。">
              <div className="evidence-search">
                <input value={query} onChange={event => setQuery(event.target.value)} placeholder="检索，例如 EACCES、failed" />
                <button className="icon-button" title="检索证据" onClick={search} disabled={busy}><Search size={18} /></button>
              </div>
              {searchResults && <p className="muted">检索任务已建立：{searchResults.id.slice(0, 8)}</p>}
              {run.jobs.length === 0 && <Empty>选择一个环节运行，即可查看结果。</Empty>}
              {run.jobs.map((job: RecordData) => (
                <div key={job.id}>
                  <JobResult job={job} stageName={job.stage === "observe" ? "Opik观测同步" : registry.stages[job.stage] ?? "Agent实际执行"} />
                  {job.stage === "associate" && job.state === "succeeded" && <RelationshipGraph graph={job.output.graph} />}
                </div>
              ))}
            </Panel>
          </div>
        </>
      )}
      {creating && (
        <LiveTaskModal
          datasets={datasets} fail={fail} onClose={() => setCreating(false)}
          onCreated={id => { setCreating(false); setSelected(id); refresh(); }}
        />
      )}
    </>
  );
}
