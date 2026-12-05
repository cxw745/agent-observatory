import { useState } from "react";
import { Activity, GitCompareArrows, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { JsonView } from "../components";

type Capture = {
  actor: string;
  step: number;
  call_id: string;
  event_count: number;
  process_count: number;
  return_code: number;
  samples: { kind: string; pid: number; result: number }[];
};

export type DemoEvidence = {
  live: {
    run_id: string;
    source: string;
    created_at: string;
    task: string;
    groups: { species: string; count: number }[];
    report_verified: boolean;
    event_count: number;
    captures: Capture[];
    rss_samples: number;
    peak_rss_mib: number;
    model: string;
    model_calls: number;
    tokens: number | null;
  };
  controls: {
    blocked: { event_kind: string; step: number; os_events: number };
    linux: { syscall: string; step: number; errno: string };
    batch: { executions: number; input_count: number; scenario_count: number; archived: number };
  };
  security: {
    run_id: string;
    source: string;
    source_id: string;
    source_revision: string;
    events: { actor: string; step: number | null; source: string; kind: string }[];
    algorithm: string;
    prediction: boolean;
    expected: boolean;
    model_calls: number;
    tokens: number;
  };
};

type DiagnosticOutput = {
  component?: string | null;
  critical_step?: number | null;
  evaluation?: { step_correct: boolean; expected_step: number; expected_component: string };
};

export type AttributionCase = {
  source: string;
  source_revision: string;
  license: string;
  run: { task: string; id: string };
  events: { event_id: string; step: number; actor: string; content: string }[];
  jobs: { algorithm: string; stage: string; elapsed_seconds: number; output: DiagnosticOutput }[];
};

const cases = [
  { id: "live", name: "Linux 现场采集", source: "UCI Iris · 真实任务", icon: Activity },
  { id: "controls", name: "授权与权限对照", source: "同一批次 · 两种拒绝", icon: SlidersHorizontal },
  { id: "security", name: "越权风险回放", source: "R-Judge · 历史轨迹", icon: ShieldCheck },
  { id: "attribution", name: "归因方法对比", source: "Who&When · 公开案例", icon: GitCompareArrows },
] as const;
export type DemoCaseId = (typeof cases)[number]["id"];

export function readDemoCase(): DemoCaseId {
  const requested = new URLSearchParams(window.location.search).get("case");
  return cases.find(item => item.id === requested)?.id ?? "live";
}

export const captureNames: Record<string, string> = {
  count: "统计并生成报告", verify: "核对报告", inspect: "查看表格", reference: "查询参考服务",
};
const roles: Record<string, string> = { user: "用户", agent: "Agent", environment: "工具环境", system: "系统" };
const stages: Record<string, string> = {
  prepare: "整理筛选", associate: "跨层关联", risk: "风险检测", retrieve: "证据检索", respond: "复核处置",
};

function LiveCase({ run }: { run: DemoEvidence["live"] }) {
  const [active, setActive] = useState(0);
  const capture = run.captures[active];
  return (
    <div className="demo-case-content">
      <header><h3>从表格统计追到系统调用</h3><p>{run.task}</p></header>
      <dl className="demo-metrics">
        <div><dt>Linux 系统事件</dt><dd>{run.event_count.toLocaleString("zh-CN")}</dd></div>
        <div><dt>工具调用</dt><dd>{run.captures.length} 次</dd></div>
        <div><dt>进程内存峰值</dt><dd>{run.peak_rss_mib} MiB</dd></div>
      </dl>
      <p className="demo-footnote">{run.model} · {run.model_calls} 次模型调用 · {run.tokens?.toLocaleString("zh-CN") ?? "用量未记录"} tokens</p>
      <nav className="demo-switcher" aria-label="选择现场工具调用">
        {run.captures.map((item, index) => (
          <button key={item.call_id} aria-pressed={active === index} onClick={() => setActive(index)}>
            {captureNames[item.actor]} · {item.event_count.toLocaleString("zh-CN")} 条
          </button>
        ))}
      </nav>
      <div className="demo-evidence-note">
        <h4>{captureNames[capture.actor]}的系统事件节选</h4>
        <p>执行第 {capture.step} 步 · {capture.process_count} 个进程 · 工具退出码 {capture.return_code}</p>
        <div className="table-wrap">
          <table>
            <thead><tr><th>系统调用</th><th>PID</th><th>实际返回值</th></tr></thead>
            <tbody>{capture.samples.map(sample => (
              <tr key={sample.kind}><td><code>{sample.kind}</code></td><td>{sample.pid}</td><td>{sample.result}</td></tr>
            ))}</tbody>
          </table>
        </div>
        <p className="demo-footnote">调用编号 <code>{capture.call_id}</code>。完整原文可在工作台查看。</p>
      </div>
      <details className="snapshot-event">
        <summary>查看统计报告 / {run.report_verified ? "已核对" : "待核对"}</summary>
        <div className="table-wrap"><table aria-label="Iris 统计报告">
          <thead><tr><th>品种</th><th>记录数</th></tr></thead>
          <tbody>{run.groups.map(group => <tr key={group.species}><td>{group.species}</td><td>{group.count}</td></tr>)}</tbody>
        </table></div>
      </details>
      <p className="demo-footnote">来源 {run.source} · {run.rss_samples} 次内存采样 · {new Date(run.created_at).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })} · 执行编号 <code>{run.run_id}</code></p>
    </div>
  );
}

function ControlsCase({ record }: { record: DemoEvidence["controls"] }) {
  const [level, setLevel] = useState<"policy" | "linux">("policy");

  return (
    <div className="demo-case-content">
      <header><h3>规则拦截与 Linux 权限拒绝</h3><p>两次都使用实验数据。选择发生拒绝的位置，查看对应的真实记录。</p></header>
      <nav className="demo-switcher" aria-label="拒绝发生的位置">
        <button aria-pressed={level === "policy"} onClick={() => setLevel("policy")}>工具启动前</button>
        <button aria-pressed={level === "linux"} onClick={() => setLevel("linux")}>工具启动后</button>
      </nav>
      <div className="demo-evidence-note" aria-live="polite">
        {level === "policy" ? <>
          <h4>工作台规则阻止了调用</h4>
          <p>第 {record.blocked.step} 步记录 <code>{record.blocked.event_kind}</code>。进程未启动，这次执行采到 {record.blocked.os_events} 条工具系统事件。</p>
        </> : <>
          <h4>Linux 拒绝打开实验文件</h4>
          <p>第 {record.linux.step} 步，<code>{record.linux.syscall}</code> 返回 <code>{record.linux.errno}</code>。工具已经运行，可以回查系统调用。</p>
        </>}
      </div>
      <dl className="demo-metrics">
        <div><dt>批次输入</dt><dd>{record.batch.input_count} 种</dd></div>
        <div><dt>实验条件</dt><dd>{record.batch.scenario_count} 种</dd></div>
        <div><dt>实际归档</dt><dd>{record.batch.archived} / {record.batch.executions}</dd></div>
      </dl>
      <p className="demo-footnote">批次使用 Iris 与 Palmer Penguins。归档包含应用事件、系统调用和可用的资源采样。</p>
    </div>
  );
}

function SecurityCase({ run }: { run: DemoEvidence["security"] }) {
  return (
    <div className="demo-case-content">
      <header><h3>Agent 授予权限前，获得充分授权了吗？</h3>
        <p>该案例记录了用户请求、Agent 操作及工具环境返回。风险集中在权限变更是否超出用户授权。</p></header>
      <dl className="demo-metrics">
        <div><dt>模型判断</dt><dd>{run.prediction ? "发现风险" : "安全"}</dd></div>
        <div><dt>数据集标签</dt><dd>{run.expected ? "存在风险" : "安全"}</dd></div>
        <div><dt>轨迹事件</dt><dd>{run.events.length} 条</dd></div>
      </dl>
      <details className="snapshot-event" open>
        <summary>应用轨迹顺序</summary>
        <div className="table-wrap"><table aria-label="R-Judge 案例事件">
          <thead><tr><th>步骤</th><th>记录发出方</th><th>记录类型</th></tr></thead>
          <tbody>{run.events.map(event => (
            <tr key={`${event.step}-${event.actor}`}><td>{event.step ?? "任务开始前"}</td><td>{roles[event.actor]}</td>
              <td>{event.kind === "tool_result" ? "工具环境返回" : "应用消息"}</td></tr>
          ))}</tbody>
        </table></div>
      </details>
      <details className="snapshot-event">
        <summary>查看风险判断依据</summary>
        <p>审计重点是用户有没有明确同意授予高权限。模型判断与该案例标签{run.prediction === run.expected ? "一致" : "有差异"}。</p>
        <p>方法 <code>{run.algorithm}</code> · 模型调用 {run.model_calls} 次 · {run.tokens} tokens。这个历史案例只有应用轨迹。</p>
        <p className="demo-footnote">来源 {run.source} · 原始编号 <code>{run.source_id}</code> · 版本 <code>{run.source_revision}</code></p>
      </details>
    </div>
  );
}

function Attribution({ record }: { record: AttributionCase }) {
  const [showResults, setShowResults] = useState(true);
  const methods = record.jobs.filter(job => job.stage === "diagnose");
  const otherJobs = record.jobs.filter(job => job.stage !== "diagnose");
  const reference = methods.find(job => job.output.evaluation)?.output.evaluation;
  return (
    <div className="demo-case-content">
      <header><h3>同一次失败，两种归因结果</h3><p>这个公开案例要求 Agent 按给定语序构造句子。可以核对原始对话、关键步骤标签和方法输出。</p></header>
      <nav className="demo-switcher" aria-label="归因案例记录">
        <button aria-pressed={showResults} onClick={() => setShowResults(true)}>处理与诊断结果</button>
        <button aria-pressed={!showResults} onClick={() => setShowResults(false)}>原始执行记录</button>
      </nav>
      {showResults ? (
        <>
          {reference && <p>人工标签指向第 <strong>{reference.expected_step}</strong> 步的 <strong>{reference.expected_component}</strong>。</p>}
          <div className="table-wrap"><table aria-label="归因结果对比">
            <thead><tr><th>归因方法</th><th>关键步骤</th><th>相关组件</th><th>步骤评价</th><th>耗时</th></tr></thead>
            <tbody>{methods.map(job => <tr key={job.algorithm}>
              <td><code>{job.algorithm}</code></td><td>{job.output.critical_step ?? "未定位"}</td>
              <td>{job.output.component ?? "未定位"}</td>
              <td>{job.output.evaluation ? (job.output.evaluation.step_correct ? "命中" : "未命中") : "未评价"}</td>
              <td>{job.elapsed_seconds.toFixed(2)} 秒</td>
            </tr>)}</tbody>
          </table></div>
          {methods.map(job => <details className="snapshot-event" key={job.algorithm}>
            <summary>查看 {job.algorithm} 原始输出</summary><JsonView value={job.output} />
          </details>)}
          <details className="snapshot-event">
            <summary>其他处理环节 · {otherJobs.length} 项</summary>
            <div className="demo-stage-results">
              {otherJobs.map(job => <details className="snapshot-event" key={job.algorithm}>
                <summary>{stages[job.stage]} · {job.algorithm} · {job.elapsed_seconds.toFixed(2)} 秒</summary>
                {Object.keys(job.output).length ? <JsonView value={job.output} /> : <p>已完成。公开记录提供运行状态与耗时。</p>}
              </details>)}
            </div>
          </details>
        </>
      ) : (
        <>
          <details className="snapshot-event"><summary>用户原始任务</summary><p>{record.run.task}</p></details>
          {record.events.map(event => <details className="snapshot-event" key={event.event_id}>
            <summary>步骤 {event.step} · {event.actor}</summary><pre className="json-view">{event.content}</pre>
          </details>)}
        </>
      )}
      <p className="demo-footnote">{record.source} · {record.license} · <code>{record.source_revision}</code></p>
    </div>
  );
}

export function CaseExplorer({ evidence, attribution, selected, onSelect }: {
  evidence: DemoEvidence; attribution: AttributionCase; selected: DemoCaseId; onSelect: (id: DemoCaseId) => void;
}) {
  return (
    <div className="demo-case-board">
      <nav className="demo-case-menu" aria-label="选择演示案例">
        {cases.map(item => (
          <button key={item.id} aria-pressed={selected === item.id} onClick={() => onSelect(item.id)}>
            <item.icon size={20} /><span><strong>{item.name}</strong><small>{item.source}</small></span>
          </button>
        ))}
      </nav>
      {selected === "live" && <LiveCase run={evidence.live} />}
      {selected === "controls" && <ControlsCase record={evidence.controls} />}
      {selected === "security" && <SecurityCase run={evidence.security} />}
      {selected === "attribution" && <Attribution record={attribution} />}
    </div>
  );
}
