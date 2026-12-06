import { Activity, ArrowRight, CheckCheck, Database, FileSearch, Layers, Play, Server, Workflow } from "lucide-react";
import { RecordData } from "../api";
import { Badge, Empty, Panel } from "../components";
import { ObservationPreview } from "./Observability";

type Props = {
  overview: RecordData | null;
  runs: RecordData[];
  registry: RecordData;
  health: RecordData | null;
  navigate: (page: string) => void;
  onRun: (id: string) => void;
};

export function Overview({ overview, runs, registry, health, navigate, onRun }: Props) {
  const liveRun = runs.find(run => run.mode === "live" && run.outcome === "succeeded");
  const cards = [
    { title: "已登记数据集", value: overview?.datasets, unit: "个", icon: Database },
    { title: "可用案例", value: overview?.cases, unit: "条", icon: Layers },
    { title: "执行记录", value: overview?.runs, unit: "次", icon: Activity },
    { title: "处理环节运行", value: overview?.jobs, unit: "次", icon: CheckCheck },
  ];

  return (
    <>
      <div className="section-intro overview-intro">
        <div>
          <h1>执行观测与故障诊断</h1>
          <p>回放安全案例，追查 Agent 操作与 Linux 系统证据。</p>
        </div>
        <div className="button-group">
          <button className="button primary" onClick={() => navigate("datasets")}><Database size={17} />浏览数据集</button>
          {liveRun && <button className="button" onClick={() => onRun(liveRun.id)}><Activity size={17} />查看现场记录</button>}
        </div>
      </div>
      <section className="stat-grid" aria-label="运行计数">
        {cards.map(card => (
          <article className="stat-card" key={card.title}>
            <span className="stat-label"><card.icon size={18} />{card.title}</span>
            <div><strong>{card.value?.toLocaleString() ?? "—"}</strong><span>{card.unit}</span></div>
          </article>
        ))}
      </section>
      <ObservationPreview enabled={Boolean(health?.observation?.enabled)} onOpen={() => navigate("observe")} />
      <div className="overview-columns">
        <Panel id="recent-runs" title="最近执行" actions={<button className="text-button icon-text" onClick={() => navigate("workspace")}>
          查看全部 <ArrowRight size={15} />
        </button>}>
          <div className="recent-runs">
            {runs.slice(0, 6).map(run => (
              <button key={run.id} className="recent-run" onClick={() => onRun(run.id)}>
                <span className="recent-icon">{run.mode === "live" ? <Activity size={19} /> : <Play size={18} />}</span>
                <span className="grow">
                  <strong>{run.title}</strong>
                  <small>{new Date(run.created_at).toLocaleString("zh-CN")} · {run.id.slice(0, 8)}</small>
                </span>
                <Badge value={run.mode} /><Badge value={run.outcome === "unknown" ? run.state : run.outcome} />
              </button>
            ))}
            {runs.length === 0 && <Empty>导入案例后可以建立回放，也可以在工作台创建现场任务。</Empty>}
          </div>
        </Panel>
        <Panel id="runtime-environment" title="运行环境">
          <dl className="environment">
            <dt><Server size={16} />主机</dt><dd>{health?.host ?? "正在读取"}</dd>
            <dt><Activity size={16} />模型</dt><dd>{health?.model ?? "正在读取"}</dd>
            <dt><FileSearch size={16} />系统采集</dt><dd>{health?.collector ?? "正在读取"}</dd>
            <dt><Workflow size={16} />已登记方法</dt><dd>{health?.algorithms ?? "—"}</dd>
          </dl>
        </Panel>
      </div>
      <Panel id="overview-methods" title="六个处理环节" actions={<button className="text-button icon-text" onClick={() => navigate("methods")}>
        查看方法 <ArrowRight size={15} />
      </button>}>
        <ol className="overview-flow">
          {Object.entries(registry.stages).map(([id, name], index) => (
            <li key={id}>
              <span>{index + 1}</span><strong>{String(name)}</strong>
              <small>{registry.algorithms.filter((item: RecordData) => item.stage === id).length} 项方法</small>
            </li>
          ))}
        </ol>
      </Panel>
      <details className="panel overview-breakdown">
        <summary>数据分类</summary>
        <div className="category-bars">
          {overview?.fault_types.map((item: RecordData) => (
            <div className="category-bar" key={item.fault_type}>
              <span>{item.fault_type}</span>
              <div><i style={{ width: `${100 * item.count / overview.cases}%` }} /></div>
              <strong>{item.count}</strong>
            </div>
          ))}
        </div>
      </details>
    </>
  );
}
