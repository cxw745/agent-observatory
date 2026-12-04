import { Activity, CheckCheck, Database, FileSearch, Layers, Play, Server, Workflow } from "lucide-react";
import { RecordData } from "../api";
import { Badge, Empty, Panel } from "../components";

type Props = {
  overview: RecordData | null;
  runs: RecordData[];
  registry: RecordData;
  health: RecordData | null;
  navigate: (page: string) => void;
  onRun: (id: string) => void;
};

export function Overview({ overview, runs, registry, health, navigate, onRun }: Props) {
  const cards = [
    { title: "已登记数据集", value: overview?.datasets, unit: "个", icon: Database },
    { title: "可用案例", value: overview?.cases, unit: "条", icon: Layers },
    { title: "执行记录", value: overview?.runs, unit: "次", icon: Activity },
    { title: "处理环节运行", value: overview?.jobs, unit: "次", icon: CheckCheck },
  ];

  return (
    <>
      <div className="section-intro">
        <div>
          <span className="eyebrow">AGENT OBSERVATORY</span><h1>执行观测与故障诊断</h1>
          <p>回放 Agent 安全事件，核对工具操作与系统证据。</p>
        </div>
        <button className="button primary" onClick={() => navigate("datasets")}><Database size={17} />浏览数据集</button>
      </div>
      <Panel title="安全审计演示">
        <p>在数据集中打开 R-Judge，选择一条历史案例回放。可以查看 Agent 步骤、工具返回和风险判断，并从工作台打开 Opik。</p>
        <p>标有「评价任务目录」的数据用于查看正常任务和误拦截对照。现场系统记录在工作台按执行编号查询。</p>
      </Panel>
      <div className="stat-grid">
        {cards.map(card => (
          <article className="stat-card" key={card.title}>
            <span className="stat-label"><card.icon size={18} />{card.title}</span>
            <div><strong>{card.value?.toLocaleString() ?? "—"}</strong><span>{card.unit}</span></div>
          </article>
        ))}
      </div>
      <Panel
        title="六个处理环节" subtitle="每个环节都有独立的方法、输入输出和运行结果。"
        actions={<button className="text-button" onClick={() => navigate("workspace")}>打开工作台</button>}
      >
        <div className="overview-flow">
          {Object.entries(registry.stages ?? {}).map(([id, name], index) => (
            <button key={id} onClick={() => navigate("workspace")}>
              <span>{String(index + 1).padStart(2, "0")}</span><strong>{String(name)}</strong>
              <small>{registry.algorithms.filter((item: RecordData) => item.stage === id).length} 项方法</small>
            </button>
          ))}
        </div>
      </Panel>
      <div className="overview-columns">
        <Panel title="最近执行" subtitle="公开案例回放和现场任务分别标记。">
          <div className="recent-runs">
            {runs.slice(0, 6).map(run => (
              <button key={run.id} className="recent-run" onClick={() => onRun(run.id)}>
                <span className="recent-icon">{run.mode === "live" ? <Activity size={19} /> : <Play size={18} />}</span>
                <span className="grow">
                  <strong>{run.title}</strong>
                  <small>{new Date(run.created_at).toLocaleString("zh-CN")} · {run.id.slice(0, 8)}</small>
                </span>
                <Badge value={run.mode} /><Badge value={run.state} />
              </button>
            ))}
            {runs.length === 0 && <Empty>导入案例后可以建立回放，也可以在工作台创建现场任务。</Empty>}
          </div>
        </Panel>
        <Panel title="运行环境" subtitle="页面读取后端返回的实际配置。">
          <dl className="environment">
            <dt><Server size={16} />主机</dt><dd>{health?.host ?? "正在读取"}</dd>
            <dt><Activity size={16} />模型</dt><dd>{health?.model ?? "正在读取"}</dd>
            <dt><FileSearch size={16} />系统采集</dt><dd>{health?.collector ?? "正在读取"}</dd>
            <dt><Workflow size={16} />已登记方法</dt><dd>{health?.algorithms ?? "—"}</dd>
          </dl>
          <div className="note">公开记录缺少的系统数据会标记为“未采集”。现场任务保存真实进程与系统调用证据。</div>
        </Panel>
      </div>
      <Panel title="数据分类" subtitle="按照已登记案例的故障类别统计。">
        <div className="category-bars">
          {overview?.fault_types.map((item: RecordData) => (
            <div className="category-bar" key={item.fault_type}>
              <span>{item.fault_type}</span>
              <div><i style={{ width: `${100 * item.count / overview.cases}%` }} /></div>
              <strong>{item.count}</strong>
            </div>
          ))}
        </div>
      </Panel>
    </>
  );
}
