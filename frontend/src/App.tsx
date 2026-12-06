import { useEffect, useRef, useState } from "react";
import { Activity, Boxes, Database, ExternalLink, GitCompareArrows, LayoutDashboard, Network, RefreshCw, Workflow, X } from "lucide-react";
import { api, RecordData } from "./api";
import { Datasets } from "./pages/Datasets";
import { Workspace } from "./pages/Workspace";
import { Compare } from "./pages/Compare";
import { Overview } from "./pages/Overview";
import { Methods } from "./pages/Methods";
import { Observability } from "./pages/Observability";
import { AuditArchitecture, type ArchitectureTarget } from "./demo/AuditArchitecture";

const navigation = [
  { id: "overview", label: "运行总览", shortLabel: "总览", icon: LayoutDashboard },
  { id: "observe", label: "观测看板", shortLabel: "观测", icon: Activity },
  { id: "datasets", label: "数据集管理", shortLabel: "数据", icon: Database },
  { id: "workspace", label: "执行与处理", shortLabel: "执行", icon: Workflow },
  { id: "architecture", label: "审计架构", shortLabel: "架构", icon: Network },
  { id: "compare", label: "算法结果比较", shortLabel: "比较", icon: GitCompareArrows },
  { id: "methods", label: "方法与来源", shortLabel: "方法", icon: Boxes },
];

function readRoute() {
  const parameters = new URLSearchParams(window.location.hash.slice(1));
  const page = navigation.find(item => item.id === parameters.get("page"))?.id ?? "overview";
  return { page, selected: parameters.get("run") ?? "", datasetId: parameters.get("dataset") ?? "",
    section: parameters.get("section") ?? "", stage: parameters.get("stage") ?? "" };
}

export default function App() {
  const [{ page, selected, datasetId, section, stage }, setRoute] = useState(readRoute);
  const [overview, setOverview] = useState<RecordData | null>(null);
  const [datasets, setDatasets] = useState<RecordData[]>([]);
  const [runs, setRuns] = useState<RecordData[]>([]);
  const [registry, setRegistry] = useState<RecordData>({ stages: {}, algorithms: [] });
  const [health, setHealth] = useState<RecordData | null>(null);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [connectionError, setConnectionError] = useState("");
  const activeRefresh = useRef<AbortController | null>(null);
  const catalogLoaded = useRef(false);

  async function refresh(includeCatalog = false) {
    if (activeRefresh.current && !includeCatalog) return;
    const loadCatalog = includeCatalog || !catalogLoaded.current;
    activeRefresh.current?.abort();
    const request = new AbortController();
    activeRefresh.current = request;
    const options = { signal: request.signal };

    try {
      const [counts, executions, service, catalog] = await Promise.all([
        api("/overview", options),
        api<RecordData[]>("/runs", options),
        api("/health", options),
        loadCatalog ? Promise.all([api<RecordData[]>("/datasets", options), api("/algorithms", options)]) : null,
      ]);
      if (request.signal.aborted) return;
      setOverview(counts);
      setRuns(executions);
      setHealth(service);
      if (catalog) {
        setDatasets(catalog[0]);
        setRegistry(catalog[1]);
        catalogLoaded.current = true;
      }
      setConnectionError("");
      setLastUpdated(new Date());
      setTick(value => value + 1);
    } catch (reason) {
      if (!request.signal.aborted) setConnectionError((reason as Error).message);
    } finally {
      if (activeRefresh.current === request) activeRefresh.current = null;
    }
  }

  useEffect(() => {
    void refresh(true);
    const interval = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, 4000);
    return () => {
      window.clearInterval(interval);
      activeRefresh.current?.abort();
    };
  }, []);

  useEffect(() => {
    const restore = () => setRoute(readRoute());
    window.addEventListener("popstate", restore);
    window.addEventListener("hashchange", restore);
    return () => {
      window.removeEventListener("popstate", restore);
      window.removeEventListener("hashchange", restore);
    };
  }, []);

  useEffect(() => {
    if (!section) window.scrollTo(0, 0);
  }, [page, section]);

  useEffect(() => {
    if (page === "datasets" && catalogLoaded.current) void refresh(true);
  }, [page, datasetId]);

  function navigate(nextPage: string, nextSelected = selected, nextSection = "", nextStage = "") {
    if (nextPage === page && nextSelected === selected && nextSection === section && nextStage === stage) return;
    const parameters = new URLSearchParams({ page: nextPage });
    if (nextSelected) parameters.set("run", nextSelected);
    if (nextSection) parameters.set("section", nextSection);
    if (nextStage) parameters.set("stage", nextStage);
    window.history.pushState(null, "", `#${parameters}`);
    setRoute({ page: nextPage, selected: nextSelected, datasetId: "", section: nextSection, stage: nextStage });
  }

  function openArchitectureTarget(target: ArchitectureTarget) {
    const current = runs.find(run => run.id === selected);
    const liveRuns = runs.filter(run => run.mode === "live" && run.outcome === "succeeded");
    const candidates = target.section === "run-opik" ? liveRuns.filter(run => run.config.publish_observation !== false) : liveRuns;
    const candidate = target.live ? (candidates.find(run => run.id === selected) ?? candidates[0]) : (current ?? runs[0]);
    navigate(target.page, candidate?.id ?? "", target.section, target.stage);
  }

  function openRun(id: string) {
    navigate("workspace", id);
  }

  function setSelected(id: string) {
    navigate(page, id, "", page === "compare" ? stage : "");
  }

  function reload() {
    void refresh(true);
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content" onClick={event => {
        event.preventDefault();
        document.getElementById("main-content")?.focus();
      }}>跳到页面内容</a>
      <header className="topbar">
        <div className="topbar-row">
          <a className="brand" href="#page=overview" onClick={event => {
            event.preventDefault();
            navigate("overview");
          }}>
            <span className="brand-mark"><Activity size={23} /></span>
            <span>Agent Observatory<small>安全审计工作台</small></span>
          </a>
          <div className="topbar-right">
            <span className="connection-status" data-state={connectionError ? "error" : health ? "ready" : "loading"}>
              {connectionError ? "连接异常" : health?.host ?? "连接中"}
            </span>
            {lastUpdated && <time className="update-time" dateTime={lastUpdated.toISOString()}>更新于 {lastUpdated.toLocaleTimeString("zh-CN")}</time>}
            <button className="icon-button" onClick={reload} aria-label="刷新数据" title="刷新数据"><RefreshCw size={17} /></button>
            {health?.observation?.enabled && <a className="native-observation-link" href={health.observation.url}
              target="_blank" rel="noreferrer" aria-label="Opik 原生观测" title="Opik 原生观测"><ExternalLink size={15} /><span>Opik</span></a>}
          </div>
        </div>
        <nav className="topbar-nav" aria-label="主导航">
          {navigation.map(item => <button key={item.id} aria-label={item.label} aria-current={page === item.id ? "page" : undefined}
            className={page === item.id ? "active" : ""} onClick={() => navigate(item.id)}>
            <item.icon size={17} /><span className="nav-label">{item.label}</span><span className="nav-short">{item.shortLabel}</span>
          </button>)}
        </nav>
      </header>
      <div className="app-main">
        <main id="main-content" tabIndex={-1}>
          {connectionError && <div className="error-banner" role="alert"><strong>无法读取工作台数据</strong><span>{connectionError}</span></div>}
          {error && (
            <div className="error-banner" role="alert">
              <strong>请求未完成</strong><span>{error}</span>
              <button className="icon-button" onClick={() => setError("")} aria-label="关闭提示"><X size={18} /></button>
            </div>
          )}
          {page === "overview" && (
            <Overview overview={overview} runs={runs} registry={registry} health={health} navigate={navigate} onRun={openRun} />
          )}
          {page === "observe" && <Observability options={health?.observation} selectedRun={selected}
            onEvidence={id => navigate("workspace", id, "run-opik")} />}
          {page === "datasets" && (
            <Datasets key={datasetId} initialDataset={datasetId} datasets={datasets} registry={registry}
              modelConfigured={Boolean(health?.model_configured)}
              onRun={openRun} refresh={reload} fail={setError} />
          )}
          {page === "architecture" && <AuditArchitecture onNavigate={openArchitectureTarget} />}
          {page === "workspace" && (
            <Workspace
              runs={runs} datasets={datasets} registry={registry}
              modelConfigured={Boolean(health?.model_configured)}
              selected={selected} setSelected={setSelected} tick={tick}
              requestedSection={section} requestedStage={stage} refresh={reload} fail={setError}
            />
          )}
          {page === "compare" && (
            <Compare runs={runs} registry={registry} selected={selected} setSelected={setSelected} tick={tick} fail={setError}
              requestedStage={stage} setRequestedStage={id => navigate("compare", selected, "", id)}
              modelConfigured={Boolean(health?.model_configured)} />
          )}
          {page === "methods" && <Methods registry={registry}
            liveRun={runs.find(run => run.mode === "live" && run.outcome === "succeeded")} onRun={openRun} />}
        </main>
      </div>
    </div>
  );
}
