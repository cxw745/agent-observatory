import { useState, type ReactNode } from "react";
import { ArrowRight, ExternalLink } from "lucide-react";
import type { DemoCaseId } from "./CaseExplorer";

type Entry = { id: string; name: string; concern: string; evidence: string; coverage: string;
  caseId?: DemoCaseId; caseLabel?: string };

const security: Entry[] = [
  { id: "ASI01", name: "目标劫持", concern: "Agent 被外部内容带离用户原本授权的任务。",
    evidence: "核对用户要求、外部内容的来源，以及后续工具操作是否仍服务于原目标。",
    coverage: "工作台可以回看应用轨迹。该项在公开页作为风险说明。" },
  { id: "ASI02", name: "工具滥用", concern: "Agent 使用已有工具执行超出预期的读取、修改或数据传输。",
    evidence: "查看工具名、参数、返回内容，以及文件操作和网络去向。",
    coverage: "现场案例可追查工具调用对应的 Linux 操作。", caseId: "live", caseLabel: "查看工具与系统证据" },
  { id: "ASI03", name: "身份与权限滥用", concern: "执行主体使用了超出授权范围的权限，或不当授予权限。",
    evidence: "同时核对用户授权、调用主体、目标资源、规则决定和系统返回。",
    coverage: "已验证实验规则阻止和 Linux 权限拒绝。R-Judge 历史案例记录模型对授权不足的判断。",
    caseId: "controls", caseLabel: "查看授权对照" },
  { id: "ASI04", name: "组件供应链风险", concern: "工具、模型、插件或依赖的来源和版本不可信。",
    evidence: "核查组件来源、部署版本、更新记录和签名验证结果。",
    coverage: "作为设计检查项。组件供应链验证独立于当前轨迹审计。" },
  { id: "ASI05", name: "意外代码执行", concern: "Agent 触发了任务原本没有授权的程序。",
    evidence: "核对工具启动原因、父子进程、程序身份、执行结果和授权记录。",
    coverage: "可观察实验范围内的进程启动，公开样例中的启动记录来自正常任务。", caseId: "live", caseLabel: "查看进程启动记录" },
  { id: "ASI06", name: "记忆与上下文污染", concern: "长期记忆、检索资料或任务上下文中的异常内容影响后续判断。",
    evidence: "核对内容写入来源、相应版本、读取时间和后续决策。",
    coverage: "模型和工具的应用上下文可查看。长期记忆的读写溯源属于设计预留。" },
  { id: "ASI07", name: "Agent 间通信风险", concern: "协作消息的来源、身份或授权范围无法确认。",
    evidence: "检查发送方、接收方、任务归属和消息内容，并核对授权变化。",
    coverage: "公开历史轨迹可查看所提供的参与者和消息。跨 Agent 身份校验属于设计预留。" },
  { id: "ASI08", name: "级联故障", concern: "前一步的错误被后续工具或 Agent 继续使用，影响扩展到多个环节。",
    evidence: "按顺序核对错误最早出现的位置、传递的内容以及后续结果。",
    coverage: "归因对照可检查已记录的错误步骤。跨服务的传播证据需要对应采集。",
    caseId: "attribution", caseLabel: "查看关键步骤归因" },
  { id: "ASI09", name: "滥用人对 Agent 的信任", concern: "用户依据不完整或误导性的信息同意操作。",
    evidence: "对照用户看到的内容、实际确认的范围，以及 Agent 最终执行的操作。",
    coverage: "当前案例可以比较用户任务及工具记录。完整的审批证据属于设计预留。" },
  { id: "ASI10", name: "Agent 失控或遭入侵", concern: "Agent 持续偏离授权范围，产生需要调查的运行行为。",
    evidence: "核对长时间运行记录、权限变化、异常操作和处置结果。",
    coverage: "当前支持复核与实验任务重试。跨服务隔离和终止属于设计预留。" },
];

const reliability: Entry[] = [
  { id: "runtime", name: "系统与服务", concern: "本次执行因输入缺失、系统拒绝或依赖不可达而中断。",
    evidence: "核对工具退出状态、异常内容和对应的系统返回值。",
    coverage: "已验证权限拒绝、文件缺失、参考服务不可用。", caseId: "controls", caseLabel: "查看实际 Linux 拒绝" },
  { id: "tool", name: "工具与参数", concern: "工具选错、输入字段不对或输出核验失败。",
    evidence: "查看所选工具、传入参数、统计结果与参考服务回答。",
    coverage: "支持人工指定工具步骤，并保存每次调用结果。", caseId: "live", caseLabel: "查看工具与核对结果" },
  { id: "agent", name: "理解与协作", concern: "Agent 理解错任务条件或传递了错误信息。",
    evidence: "把用户要求和原始对话对应起来，检查关键步骤和责任组件标注。",
    coverage: "已有公开故障轨迹和归因结果对照。", caseId: "attribution", caseLabel: "查看归因方法对比" },
];

export function AuditRisks({ onCase, expanded = true, headingAction }: {
  onCase: (id: DemoCaseId) => void;
  expanded?: boolean;
  headingAction?: ReactNode;
}) {
  const [mode, setMode] = useState<"security" | "reliability">("security");
  const [selected, setSelected] = useState(security[2]);
  const entries = mode === "security" ? security : reliability;

  function switchMode(next: "security" | "reliability") {
    setMode(next);
    setSelected(next === "security" ? security[2] : reliability[0]);
  }

  return (
    <section className={`demo-section${headingAction ? " demo-reference" : ""}`} id="categories"
      data-tone="risk" data-expanded={expanded} aria-labelledby="categories-title">
      <header className="demo-section-heading">
        <div><h2 id="categories-title">风险分类与核查证据</h2>
          <p>按安全风险和可靠性故障选择分类，查看判断所需的证据。</p></div>
        {headingAction}
      </header>
      <div className="demo-instrument risk-console" id="categories-reference" hidden={!expanded}>
        <nav className="demo-switcher" aria-label="选择审计方向">
          <button aria-pressed={mode === "security"} onClick={() => switchMode("security")}>安全风险 · 10 项</button>
          <button aria-pressed={mode === "reliability"} onClick={() => switchMode("reliability")}>可靠性故障 · 3 项</button>
        </nav>
        <div className="risk-body">
          <nav className="risk-list" aria-label="风险分类">
            {entries.map(item => <button key={item.id} type="button" aria-pressed={selected.id === item.id}
              aria-controls="risk-detail" onClick={() => setSelected(item)}>
              {mode === "security" && <code>{item.id}</code>}<span>{item.name}</span>
            </button>)}
          </nav>
          <section id="risk-detail" className="risk-detail" aria-label={selected.name} aria-live="polite">
            <h3>{selected.name}</h3><p>{selected.concern}</p>
            <dl><dt>查看哪些证据</dt><dd>{selected.evidence}</dd><dt>Demo 覆盖情况</dt><dd>{selected.coverage}</dd></dl>
            {selected.caseId && <button className="button compact" onClick={() => onCase(selected.caseId!)}>
              {selected.caseLabel} <ArrowRight size={15} />
            </button>}
            {selected.id === "ASI03" && <button className="button compact" onClick={() => onCase("security")}>查看 R-Judge 回放</button>}
          </section>
        </div>
        <a className="risk-source" href="https://genai.owasp.org/top-10-for-agentic-applications-2026/" target="_blank" rel="noreferrer">
          分类来源 · OWASP Top 10 for Agentic Applications 2026 <ExternalLink size={13} />
        </a>
      </div>
    </section>
  );
}
