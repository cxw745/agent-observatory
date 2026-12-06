import { useEffect, useState } from "react";
import { Activity, ArrowRight, ExternalLink, RefreshCw } from "lucide-react";
import { api } from "../api";
import { Badge, Empty, Panel } from "../components";
import { durationText, ObservationTimeline, type ObservedSpan } from "./ObservationTimeline";
import "./observability.css";

type Options = { enabled: boolean; url: string; project: string };
type Trace = {
  id: string;
  name: string | null;
  start_time: string;
  duration_ms: number | null;
  tokens: number | null;
  span_count: number | null;
  llm_span_count: number | null;
  error: boolean;
  run_id: string | null;
  mode: string | null;
  outcome: string | null;
};
type DailyPoint = { time: string; value: number };
type Dashboard = {
  project_name: string;
  project_url: string;
  trace_count: number;
  total_tokens: number | null;
  duration_p90_ms: number | null;
  root_error_count: number | null;
  daily: DailyPoint[];
  traces: Trace[];
};
type Detail = { trace: Trace; trace_url: string; spans: ObservedSpan[]; total: number };

const dailyLabel = new Intl.DateTimeFormat("zh-CN", { timeZone: "UTC", month: "numeric", day: "numeric" });
const traceDate = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit",
});

function formatCount(value: number | null) {
  return value?.toLocaleString("zh-CN") ?? "—";
}

function projectStats(data: Dashboard) {
  return [
    { label: "追踪记录", value: formatCount(data.trace_count) },
    { label: "总 Token", value: formatCount(data.total_tokens) },
    { label: "P90 追踪跨度", value: durationText(data.duration_p90_ms) },
    { label: "追踪级报错", value: formatCount(data.root_error_count) },
  ];
}

function Stats({ data }: { data: Dashboard }) {
  return <dl className="opik-stats" aria-label="Opik 项目指标">
    {projectStats(data).map(item => <div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}
  </dl>;
}

function DailyTraces({ daily }: { daily: DailyPoint[] }) {
  const ceiling = Math.max(1, ...daily.map(point => point.value));
  return <Panel title="近 7 日追踪数" subtitle="按 Opik 记录的开始时间统计，日期为北京时间。">
    {daily.length ? <ol className="opik-daily-chart" aria-label="每日追踪数量">
      {daily.map(point => <li key={point.time}>
        <span className="opik-bar-track" aria-hidden="true"><i style={{ height: `${100 * point.value / ceiling}%` }} /></span>
        <strong>{formatCount(point.value)}</strong><time dateTime={point.time}>{dailyLabel.format(new Date(point.time))}</time>
      </li>)}
    </ol> : <Empty>这段时间暂无追踪数据。</Empty>}
  </Panel>;
}

function useDashboard(enabled: boolean) {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    const request = new AbortController();
    setError("");
    setLoading(true);
    api<Dashboard>("/observation/dashboard", { signal: request.signal }).then(payload => {
      if (!request.signal.aborted) setData(payload);
    }).catch(reason => {
      if (!request.signal.aborted) setError(reason.message);
    }).finally(() => {
      if (!request.signal.aborted) setLoading(false);
    });
    return () => request.abort();
  }, [enabled, revision]);

  return { data, error, loading, refresh: () => setRevision(count => count + 1) };
}

export function ObservationPreview({ enabled, onOpen }: { enabled: boolean; onOpen: () => void }) {
  const { data, error } = useDashboard(enabled);
  if (!enabled) return null;
  return <Panel id="opik-preview" title="Opik 项目观测" subtitle="从本项目的 Opik 服务读取。"
    actions={<button className="button compact" onClick={onOpen}>在工作台查看 <ArrowRight size={15} /></button>}>
    <div className="opik-panel-body">
      {data ? <Stats data={data} /> : <Empty>{error ? "Opik 指标加载失败，可在观测看板重试。" : "正在读取 Opik 项目指标…"}</Empty>}
    </div>
  </Panel>;
}

export function Observability({ options, selectedRun, onEvidence }: {
  options?: Options;
  selectedRun: string;
  onEvidence: (runId: string) => void;
}) {
  const { data, error, loading, refresh } = useDashboard(Boolean(options?.enabled));
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [detailError, setDetailError] = useState("");
  const [retries, retryDetail] = useState(0);
  const needle = search.trim().toLowerCase();
  const visible = (data?.traces ?? []).filter(trace => (!mode || trace.mode === mode)
    && (!needle || `${trace.name ?? ""} ${trace.id} ${trace.run_id ?? ""}`.toLowerCase().includes(needle)));
  const current = visible.find(trace => trace.id === selectedId) ?? visible.find(trace => trace.run_id === selectedRun) ?? visible[0];
  const traceId = current?.id;
  const currentDetail = detail?.trace.id === traceId ? detail : null;

  useEffect(() => {
    if (!traceId) return;
    const request = new AbortController();
    setDetailError("");
    api<Detail>(`/observation/traces/${traceId}`, { signal: request.signal }).then(payload => {
      if (!request.signal.aborted) setDetail(payload);
    }).catch(reason => {
      if (!request.signal.aborted) setDetailError(reason.message);
    });
    return () => request.abort();
  }, [traceId, retries]);

  return (
    <>
      <div className="section-intro opik-intro">
        <div><h1>Opik 观测</h1><p>查看追踪、模型用量和调用时间线。选中记录即可在工作台里读取详情。</p></div>
        <div className="button-group">
          <button className="button compact" onClick={refresh} disabled={loading || !options?.enabled}>
            <RefreshCw size={15} />{loading ? "正在刷新" : "刷新 Opik"}
          </button>
          {options?.enabled && <a className="button compact" href={data?.project_url ?? options.url} target="_blank" rel="noreferrer">
            <ExternalLink size={15} />查看 Opik 原始项目
          </a>}
        </div>
      </div>
      {error && <div className="error-banner" role="alert">Opik 读取未完成 · {error}</div>}
      {data ? <>
        <Panel id="opik-project" title={data.project_name} subtitle="全项目指标按 Opik 记录统计。追踪跨度包含原始记录及后续分析的时间范围。">
          <div className="opik-panel-body"><Stats data={data} /></div>
        </Panel>
        <DailyTraces daily={data.daily} />
        <div className="opik-workspace-columns">
          <Panel title="最近追踪" subtitle={`已读取最近 ${data.traces.length} 条；筛选在这些记录内进行。`}>
            <div className="opik-panel-body">
              <div className="opik-filters">
                <label>查找追踪<input value={search} onChange={event => setSearch(event.target.value)} placeholder="名称或编号" /></label>
                <label>记录类型<select value={mode} onChange={event => setMode(event.target.value)}>
                  <option value="">全部</option><option value="live">现场执行</option><option value="replay">案例回放</option>
                </select></label>
              </div>
              {visible.length ? <ul className="opik-trace-list" aria-label="最近追踪列表">
                {visible.map(trace => <li key={trace.id}>
                  <button aria-pressed={trace.id === traceId} onClick={() => {
                    setSelectedId(trace.id);
                    if (window.matchMedia("(max-width: 880px)").matches) {
                      document.getElementById("opik-trace-detail")?.scrollIntoView({ block: "start" });
                    }
                  }}>
                    <span className="opik-trace-name">{trace.name ?? "未命名追踪"}</span>
                    <span className="opik-trace-meta">
                      <time dateTime={trace.start_time}>{traceDate.format(new Date(trace.start_time))}</time>
                      <span>{formatCount(trace.span_count)} 条调用</span>
                      {trace.mode && <Badge value={trace.mode} />}
                      {trace.outcome && <Badge value={trace.outcome} />}
                      {trace.error && <span className="span-danger">追踪报错</span>}
                    </span>
                  </button>
                </li>)}
              </ul> : <Empty>没有符合当前筛选条件的追踪。</Empty>}
            </div>
          </Panel>
          <Panel id="opik-trace-detail" title={current?.name ?? "追踪详情"} subtitle="查看模型与工具调用，再按需打开原始轨迹。"
            actions={currentDetail && <div className="button-group">
              <a className="button compact" href={currentDetail.trace_url} target="_blank" rel="noreferrer">
                <ExternalLink size={14} />查看原始轨迹
              </a>
              {currentDetail.trace.run_id && <button className="button compact" onClick={() => onEvidence(currentDetail.trace.run_id!)}>
                打开本次执行 <ArrowRight size={14} />
              </button>}
            </div>}>
            <div className="opik-panel-body">
              {current && <dl className="opik-stats trace-stats" aria-label="当前追踪指标">
                <div><dt>轨迹跨度</dt><dd>{durationText(current.duration_ms)}</dd></div>
                <div><dt>模型调用</dt><dd>{formatCount(current.llm_span_count)}</dd></div>
                <div><dt>Token</dt><dd>{formatCount(current.tokens)}</dd></div>
              </dl>}
              {detailError ? <div className="error-banner" role="alert"><span>{detailError}</span>
                <button className="button compact" onClick={() => retryDetail(value => value + 1)}>重试</button>
              </div> : currentDetail ? <ObservationTimeline spans={currentDetail.spans} total={currentDetail.total} />
                : <Empty>{current ? "正在读取调用详情…" : "选择一条追踪查看详情。"}</Empty>}
            </div>
          </Panel>
        </div>
      </> : !error && <Empty>{options?.enabled === false ? "当前工作台尚未配置 Opik。" : "正在读取 Opik 观测…"}</Empty>}
    </>
  );
}
