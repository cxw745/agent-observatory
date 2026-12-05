import { Boxes } from "lucide-react";
import { RecordData } from "../api";
import { Panel } from "../components";

const stagePurpose: Record<string, string> = {
  prepare: "输入原始事件，输出规范化、去重后的事件编号。可替换筛选与规范化规则。",
  associate: "使用调用编号和 PID 建立关系。NetworkX 保存关系图，可替换关联规则。",
  risk: "系统规则检查 Linux 返回值；R-Judge 读取交互轨迹。可替换风险判断方法。",
  retrieve: "SQLite FTS5 与 BM25 检索证据。可替换检索和排序方法。",
  diagnose: "Who&When 负责故障步骤定位，AgentRx 检查约束和违规。可接入读取 OS 证据的新归因算法。",
  respond: "记录人工复核、受控重试和实验权限恢复。可替换处置策略。",
};

export function Methods({ registry, liveRun, onRun }: {
  registry: RecordData; liveRun: RecordData | undefined; onRun: (id: string) => void;
}) {
  return (
    <>
      <div className="section-intro">
        <div>
          <span className="eyebrow">METHOD REGISTRY</span>
          <h1>方法与开源来源</h1>
          <p>方法按环节登记，版本、参数和数据输入在运行记录中保留。</p>
        </div>
      </div>
      <Panel title="采集与展示组件" subtitle="现场工具、Linux 证据与 Opik 各自负责不同部分。"
        actions={liveRun && <button className="button compact" onClick={() => onRun(liveRun.id)}>查看真实 OS 采集</button>}>
        <dl className="method-architecture">
          <dt>Agent 与工具</dt><dd>AutoGen 运行 Agent，本项目登记工具与调用编号。</dd>
          <dt>系统调用</dt><dd>strace 采集工具进程的文件、进程和网络系统调用。本项目保存原文，关联任务、调用与 PID。</dd>
          <dt>资源采样</dt><dd>AgentSight 采样进程 RSS 等资源数据，工作台提供按进程查询。</dd>
          <dt>调用与评价看板</dt><dd>Opik 官方前端提供 Logs、Dashboards、Datasets 和 Experiments，本项目写入证据编号和结果。</dd>
        </dl>
      </Panel>
      {Object.entries(registry.stages).map(([id, name]) => (
        <Panel key={id} title={String(name)} subtitle={stagePurpose[id]}>
          <div className="method-grid">
            {registry.algorithms.filter((method: RecordData) => method.stage === id).map((method: RecordData) => (
              <article className="method-card" key={method.id}>
                <span className="method-icon"><Boxes size={20} /></span>
                <h3>{method.name}</h3>
                <p>{method.description}</p>
                <dl className="metadata">
                  <dt>版本</dt><dd>{method.version}</dd>
                  <dt>模型调用</dt><dd>{method.needs_model ? "需要" : "无需模型"}</dd>
                  <dt>来源</dt>
                  <dd>{method.source.startsWith("http")
                    ? <a href={method.source} target="_blank" rel="noreferrer">开源仓库或文档</a>
                    : method.source}</dd>
                </dl>
                <code>{method.id}</code>
              </article>
            ))}
          </div>
        </Panel>
      ))}
    </>
  );
}
