import { Activity, Database, GitCompareArrows, Layers3, PackageCheck, ShieldCheck, Workflow } from "lucide-react";
import type { DemoCaseId } from "./CaseExplorer";

const capabilities = [
  { title: "数据集与案例回放", icon: Database, caseId: "security" as const,
    text: "管理公开轨迹、只含标签的任务目录和现场归档。历史案例可回放，按来源和风险类型筛选。" },
  { title: "现场执行与批量采集", icon: Activity, caseId: "live" as const,
    text: "AutoGen Agent 执行工具，也可按人工设定的顺序运行。批次按输入、条件与重复次数创建队列。" },
  { title: "证据归档与复核", icon: PackageCheck, caseId: "controls" as const,
    text: "按调用编号关联应用和 Linux 记录，可查看原文、保存数据集、人工复核或受控重试。" },
  { title: "Opik 与算法比较", icon: GitCompareArrows, caseId: "attribution" as const,
    text: "内嵌查看调用摘要，打开 Opik 看详细轨迹。同一次执行可比较归因步骤、标签、耗时和模型用量。" },
];

export function ProductCapabilities({ onCase }: { onCase: (id: DemoCaseId) => void }) {
  return (
    <section className="demo-section" id="capabilities" aria-labelledby="capabilities-title">
      <header className="demo-section-heading"><h2 id="capabilities-title">工作台能力</h2></header>
      <div className="demo-feature-grid capability-grid">
        {capabilities.map(item => <article key={item.title}><item.icon size={22} /><h3>{item.title}</h3><p>{item.text}</p>
          <button className="text-button" onClick={() => onCase(item.caseId)}>查看对应案例</button>
        </article>)}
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
          <p>结合工具回执和 Linux 证据，核对进程实际访问了哪些文件、发起了哪些连接，以及系统如何返回。</p></article>
        <article><ShieldCheck size={23} /><h3>让审计结论可以复核</h3>
          <p>问题描述、执行步骤、原始证据和人工标签独立保存。每个结论都可以回到具体记录核对。</p></article>
        <article><Workflow size={23} /><h3>在同一条轨迹上比较方法</h3>
          <p>复用 Opik 的通用观测能力，使用自己的证据关联与算法接口。固定同一次运行比较诊断结果。</p></article>
      </div>
      <p className="demo-footnote">已验证应用与 Linux 证据可以关联和回查。系统证据对归因准确率的影响须由同批样本的对照实验衡量。</p>
    </section>
  );
}
