import { useState } from "react";
import { Activity, Boxes, Database, GitCompareArrows, Layers3, Network, ShieldCheck, Workflow } from "lucide-react";

const architecture = [
  { name: "任务与数据", icon: Database, component: "数据集管理 · AutoGen", input: "用户任务、输入文件或已有公开轨迹",
    operation: "现场任务调用模型与工具。历史回放从公开轨迹读取原有步骤。评价任务目录提供题目和标签。",
    output: "一次现场执行或回放，以及对应的执行编号" },
  { name: "双层采集", icon: Activity, component: "平台执行器 · strace · AgentSight", input: "模型消息、工具调用和 Linux 进程",
    operation: "应用侧记录模型和工具的输入与返回。strace 记录工具进程的系统调用，AgentSight 记录进程内存等资源样本。",
    output: "应用轨迹、系统事件、进程采样和 strace 原文" },
  { name: "关联与保存", icon: Network, component: "SQLite · NetworkX · 原始文件", input: "本次任务的应用记录与系统证据",
    operation: "按执行编号、工具调用编号和 PID 建立联系。原始文件、人工标签与分析结果分别保存。",
    output: "按任务和工具调用查询的证据，以及关系图" },
  { name: "检测与归因", icon: Boxes, component: "系统规则 · R-Judge · BM25 · Who&When · AgentRx", input: "任务要求、选定事件和方法参数",
    operation: "先判断异常位置或风险，再检索证据并分析原因。每个环节可以独立运行或替换方法。",
    output: "风险判断、相关步骤与组件、证据和评价" },
  { name: "复核与展示", icon: GitCompareArrows, component: "平台工作台 · Opik", input: "执行记录、方法结果和人工标签",
    operation: "工作台展示证据并支持人工复核、受控重试。Opik 展示模型和工具轨迹、数据集与实验结果。",
    output: "可核查的报告、实验对比和处置记录" },
];

export function ProductArchitecture() {
  const [active, setActive] = useState(0);
  const current = architecture[active];

  return (
    <section className="demo-section" id="architecture" aria-labelledby="architecture-title">
      <header className="demo-section-heading">
        <h2 id="architecture-title">产品架构</h2>
        <p>选择一个环节，查看它的输入、组件和产出。</p>
      </header>
      <div className="demo-architecture">
        <nav className="demo-architecture-menu" aria-label="架构环节">
          {architecture.map((item, index) => (
            <button key={item.name} aria-pressed={active === index} aria-controls="architecture-detail" onClick={() => setActive(index)}>
              <item.icon size={20} /><span>{item.name}</span>
            </button>
          ))}
        </nav>
        <section className="demo-architecture-detail" id="architecture-detail" aria-label={current.name}>
          <h3>{current.name}</h3>
          <p>{current.component}</p>
          <dl>
            <dt>输入</dt><dd>{current.input}</dd>
            <dt>处理</dt><dd>{current.operation}</dd>
            <dt>产出</dt><dd>{current.output}</dd>
          </dl>
        </section>
      </div>
    </section>
  );
}

export function ProductBenefits() {
  return (
    <section className="demo-section" id="benefits" aria-labelledby="benefits-title">
      <header className="demo-section-heading"><h2 id="benefits-title">为什么这样做</h2></header>
      <div className="demo-feature-grid">
        <article><Layers3 size={23} /><h3>把调用和实际操作联系起来</h3>
          <p>工具回执只能说明应用报告了什么。系统证据还能核对进程实际访问过哪些文件、发起过哪些连接，以及系统如何返回。</p></article>
        <article><ShieldCheck size={23} /><h3>让审计结论可以复核</h3>
          <p>问题描述、执行步骤、原始证据和人工标签分别保存。结论可以回到具体调用，历史记录也能重复分析。</p></article>
        <article><Workflow size={23} /><h3>在同一条轨迹上比较方法</h3>
          <p>复用 Opik 的通用看板，保留自己的证据关联与算法接口。可以固定同一次运行，比较方法输出、标签命中、耗时和模型用量。</p></article>
      </div>
      <p className="demo-footnote">目前已验证应用与 Linux 证据能关联和回查。加入系统证据能提高多少归因效果，需要在同批案例上做对照实验。</p>
    </section>
  );
}

const categories = {
  security: {
    name: "安全风险",
    question: "Agent 的行为是否符合用户授权和安全要求？",
    examples: [
      { name: "越权访问", detail: "检查读取、修改或授予权限是否超出用户授权。" },
      { name: "提示注入", detail: "核查外部内容是否改变了 Agent 的行为，以及后续操作是否仍符合原任务。" },
      { name: "数据外传", detail: "核查数据访问和网络操作的目的地是否符合授权范围。" },
    ],
  },
  reliability: {
    name: "可靠性故障",
    question: "任务在哪一步出错，出了什么问题？",
    examples: [
      { name: "系统与服务", detail: "文件缺失、权限拒绝、服务不可达等，查看工具返回和 Linux 错误。" },
      { name: "工具与参数", detail: "调用了错误工具或传入错误参数，核对工具请求和实际执行结果。" },
      { name: "理解与协作", detail: "Agent 理解错任务约束或传递了错误信息，检查关键步骤与责任组件。" },
    ],
  },
};

export function AuditCategories() {
  const [selection, setSelection] = useState<keyof typeof categories>("security");
  const current = categories[selection];

  return (
    <section className="demo-section" id="categories" aria-labelledby="categories-title">
      <header className="demo-section-heading"><h2 id="categories-title">故障与风险分类</h2></header>
      <nav className="demo-switcher" aria-label="选择审计方向">
        <button aria-pressed={selection === "security"} onClick={() => setSelection("security")}>安全风险</button>
        <button aria-pressed={selection === "reliability"} onClick={() => setSelection("reliability")}>可靠性故障</button>
      </nav>
      <div className="demo-category" aria-label={current.name}>
        <p>{current.question}</p>
        <dl>{current.examples.map(item => <div key={item.name}><dt>{item.name}</dt><dd>{item.detail}</dd></div>)}</dl>
      </div>
    </section>
  );
}
