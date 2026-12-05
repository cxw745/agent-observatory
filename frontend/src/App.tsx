import { useEffect, useState } from "react";
import { Activity, Boxes, Database, ExternalLink, GitCompareArrows, LayoutDashboard, RefreshCw, ScrollText, Workflow, X } from "lucide-react";
import { api, RecordData } from "./api";
import { Datasets } from "./pages/Datasets";
import { Workspace } from "./pages/Workspace";
import { Compare } from "./pages/Compare";
import { Overview } from "./pages/Overview";
import { Methods } from "./pages/Methods";

const navigation = [
  { id: "overview", label: "运行总览", icon: LayoutDashboard, group: "工作空间" },
  { id: "datasets", label: "数据集管理", icon: Database, group: "工作空间" },
  { id: "workspace", label: "执行与处理", icon: Workflow, group: "工作空间" },
  { id: "compare", label: "算法结果比较", icon: GitCompareArrows, group: "评估与方法" },
  { id: "methods", label: "方法与来源", icon: Boxes, group: "评估与方法" },
];

export default function App() {
  const initial = new URLSearchParams(window.location.hash.slice(1));
  const [page, setPage] = useState(initial.get("page") ?? "overview");
  const [selected, setSelected] = useState(initial.get("run") ?? "");
  const [overview, setOverview] = useState<RecordData | null>(null);
  const [datasets, setDatasets] = useState<RecordData[]>([]);
  const [runs, setRuns] = useState<RecordData[]>([]);
  const [registry, setRegistry] = useState<RecordData>({ stages: {}, algorithms: [] });
  const [health, setHealth] = useState<RecordData | null>(null);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  async function refresh() {
    const [counts, libraries, executions, methods, service] = await Promise.all([
      api("/overview"),
      api<RecordData[]>("/datasets"),
      api<RecordData[]>("/runs"),
      api("/algorithms"),
      api("/health"),
    ]);
    setOverview(counts);
    setDatasets(libraries);
    setRuns(executions);
    setRegistry(methods);
    setHealth(service);
    setLastUpdated(new Date());
    setTick(value => value + 1);
  }

  useEffect(() => {
    refresh().catch(reason => setError(reason.message));
    const interval = window.setInterval(() => refresh().catch(reason => setError(reason.message)), 2500);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    const parameters = new URLSearchParams({ page, ...(selected ? { run: selected } : {}) });
    window.history.replaceState(null, "", `#${parameters}`);
  }, [page, selected]);

  function openRun(id: string) {
    setSelected(id);
    setPage("workspace");
  }

  function reload() {
    refresh().catch(reason => setError(reason.message));
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#page=overview" onClick={() => setPage("overview")}>
          <span className="brand-mark"><Activity size={25} /></span>
          <span>Agent Observatory<small>执行观测与故障诊断</small></span>
        </a>
        <nav>
          {["工作空间", "评估与方法"].map(group => (
            <div className="nav-group" key={group}>
              <div className="nav-caption">{group}</div>
              {navigation.filter(item => item.group === group).map(item => <button
              aria-label={item.label}
              aria-current={page === item.id ? "page" : undefined}
              className={page === item.id ? "active" : ""}
              key={item.id}
              onClick={() => setPage(item.id)}
            >
              <item.icon size={19} /><span>{item.label}</span>
              </button>)}
            </div>
          ))}
          {health?.observation?.enabled && (
            <a className="native-observation-link" href={health.observation.url} target="_blank" rel="noreferrer" aria-label="Opik 原生观测">
              <ExternalLink size={19} /><span>Opik 原生观测</span>
            </a>
          )}
        </nav>
        <div className="sidebar-footer">
          <span className="project-mark">AO</span>
          <div><strong>Agent实验平台</strong><small>真实记录 · 可替换算法</small></div>
        </div>
      </aside>
      <div className="app-main">
        <header className="topbar">
          <div className="breadcrumb">
            实验工作空间<span>/</span><strong>{navigation.find(item => item.id === page)?.label}</strong>
          </div>
          <div className="topbar-right">
            <span className="update-time">{lastUpdated ? `更新于 ${lastUpdated.toLocaleTimeString("zh-CN")}` : "正在连接后端"}</span>
            <button className="icon-button" onClick={reload} title="刷新数据"><RefreshCw size={17} /></button>
            <span className="avatar">研</span>
          </div>
        </header>
        <main>
          {error && (
            <div className="error-banner">
              <strong>请求未完成</strong><span>{error}</span>
              <button className="icon-button" onClick={() => setError("")} aria-label="关闭提示"><X size={18} /></button>
            </div>
          )}
          {page === "overview" && (
            <Overview overview={overview} runs={runs} registry={registry} health={health} navigate={setPage} onRun={openRun} />
          )}
          {page === "datasets" && (
            <Datasets datasets={datasets} registry={registry} onRun={openRun} refresh={reload} fail={setError} />
          )}
          {page === "workspace" && (
            <Workspace
              runs={runs} datasets={datasets} registry={registry}
              modelConfigured={Boolean(health?.model_configured)}
              selected={selected} setSelected={setSelected} tick={tick}
              refresh={reload} fail={setError}
            />
          )}
          {page === "compare" && (
            <Compare runs={runs} selected={selected} setSelected={setSelected} tick={tick} fail={setError}
              modelConfigured={Boolean(health?.model_configured)} />
          )}
          {page === "methods" && <Methods registry={registry}
            liveRun={runs.find(run => run.mode === "live" && run.outcome === "succeeded")} onRun={openRun} />}
        </main>
        <footer className="page-footer"><ScrollText size={14} />数据来源、运行状态与错误均保留原始记录。</footer>
      </div>
    </div>
  );
}
