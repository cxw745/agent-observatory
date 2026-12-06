import { useEffect, useState } from "react";
import { Activity, ArrowDownRight, ArrowRight } from "lucide-react";
import { AttributionCase, CaseExplorer, DemoCaseId, DemoEvidence, captureNames, readDemoCase } from "./demo/CaseExplorer";
import { AuditArchitecture } from "./demo/AuditArchitecture";
import { AuditRisks } from "./demo/AuditRisks";
import { ProductBenefits, ProductCapabilities } from "./demo/ProductSections";
import { integrationGuideUrl } from "./references";
import "./demo/demo.css";

type ReferenceSection = "architecture" | "categories";

function referenceFromHash(): ReferenceSection | null {
  const section = window.location.hash.slice(1);
  return section === "architecture" || section === "categories" ? section : null;
}

async function readDemoFile<T>(filename: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`${import.meta.env.BASE_URL}${filename}`, { signal });
  if (!response.ok) throw new Error(`公开记录读取失败（HTTP ${response.status}）`);
  return response.json();
}

export default function SnapshotApp() {
  const [data, setData] = useState<{ evidence: DemoEvidence; attribution: AttributionCase } | null>(null);
  const [error, setError] = useState("");
  const [activeCase, setActiveCase] = useState(readDemoCase);
  const [reference, setReference] = useState(referenceFromHash);

  useEffect(() => {
    const restoreCase = () => setActiveCase(readDemoCase());
    const openReferenceFromLink = () => {
      const section = referenceFromHash();
      if (section) setReference(section);
    };
    window.addEventListener("popstate", restoreCase);
    window.addEventListener("hashchange", openReferenceFromLink);
    return () => {
      window.removeEventListener("popstate", restoreCase);
      window.removeEventListener("hashchange", openReferenceFromLink);
    };
  }, []);

  useEffect(() => {
    const request = new AbortController();
    Promise.all([
      readDemoFile<DemoEvidence>("demo-evidence.json", request.signal),
      readDemoFile<AttributionCase>("demo-snapshot.json", request.signal),
    ]).then(([evidence, attribution]) => {
      if (!request.signal.aborted) setData({ evidence, attribution });
    }).catch(reason => {
      if (!request.signal.aborted) setError(reason.message);
    });
    return () => request.abort();
  }, []);

  useEffect(() => {
    if ((data || error) && window.location.hash === "#cases") {
      document.getElementById("cases")?.scrollIntoView({ block: "start" });
    }
  }, [data, error]);

  function selectCase(id: DemoCaseId) {
    const url = new URL(window.location.href);
    url.searchParams.set("case", id);
    url.hash = "cases";
    if (url.href !== window.location.href) window.history.pushState(null, "", url);
    setActiveCase(id);
  }

  function openCase(id: DemoCaseId) {
    selectCase(id);
    document.getElementById("cases")?.scrollIntoView({ block: "start" });
    document.getElementById("cases-title")?.focus({ preventScroll: true });
  }

  function referenceAction(id: ReferenceSection, label: string) {
    const expanded = reference === id;
    return <button type="button" className="button compact reference-action" aria-expanded={expanded}
      aria-controls={`${id}-reference`} onClick={() => setReference(expanded ? null : id)}>
      {expanded ? "收起" : label}<ArrowRight size={15} aria-hidden="true" />
    </button>;
  }

  return (
    <div className="demo-site">
      <header className="demo-header" id="top">
        <a className="demo-brand" href="#top"><Activity size={20} /><span>Agent Observatory</span></a>
        <nav aria-label="展示页导航">
          <a href="#capabilities">工作台能力</a><a href="#architecture" onClick={() => setReference("architecture")}>审计架构</a>
          <a href="#categories" onClick={() => setReference("categories")}>风险分类</a><a href="#cases">案例演示</a>
          <a href="#evaluation">算法评估</a>
        </nav>
      </header>
      <main className="demo-main">
        <section className="demo-hero" aria-labelledby="demo-title">
          <div>
            <h1 id="demo-title">Agent 安全审计工作台</h1>
            <p>从用户任务和工具调用查到 Linux 系统证据，找出风险或故障发生在哪一步。</p>
            <div className="demo-hero-actions">
              <a className="button primary" href="#cases">查看真实案例 <ArrowDownRight size={17} /></a>
              <a className="button" href="#architecture" onClick={() => setReference("architecture")}>查看产品架构 <ArrowRight size={17} /></a>
            </div>
          </div>
          {data && <aside className="demo-hero-evidence" aria-label="现场采集仪表">
            <span className="bench-label">UCI Iris · 现场执行</span>
            <div className="bench-readout"><strong>{data.evidence.live.event_count.toLocaleString("zh-CN")}</strong><small>Linux 系统事件</small></div>
            <dl>{data.evidence.live.captures.map(capture => <div key={capture.call_id}>
              <dt>{captureNames[capture.actor]}</dt><dd>{capture.event_count.toLocaleString("zh-CN")} 条</dd>
              <span className="bench-meter" aria-hidden="true"><i style={{ width: `${100 * capture.event_count / data.evidence.live.event_count}%` }} /></span>
            </div>)}</dl>
          </aside>}
        </section>

        <ProductCapabilities onCase={openCase} />
        <div className="demo-reference-group">
          <AuditArchitecture onCase={openCase} expanded={reference === "architecture"}
            headingAction={referenceAction("architecture", "展开架构图")} />
          <AuditRisks onCase={openCase} expanded={reference === "categories"}
            headingAction={referenceAction("categories", "展开风险分类")} />
        </div>

        <section className="demo-section demo-introduction" aria-labelledby="demo-product-title">
          <h2 id="demo-product-title">我们做了什么</h2>
          <p>把 Agent 的应用记录、工具操作和 Linux 系统证据对应到同一次任务。既能回放历史案例，也能核对现场报告和方法结果。</p>
        </section>

        <section className="demo-section" id="cases" aria-labelledby="cases-title">
          <header className="demo-section-heading"><h2 id="cases-title" tabIndex={-1}>案例演示</h2>
            <p>查看真实系统事件、授权拒绝、历史风险判断和归因对照。公开页读取已发布记录。</p>
          </header>
          {error && <p className="error-banner" role="alert">{error}</p>}
          {!data && !error && <p role="status">正在读取公开记录…</p>}
          {data && <CaseExplorer evidence={data.evidence} attribution={data.attribution} selected={activeCase} onSelect={selectCase} />}
        </section>
        <section className="demo-section evaluation-preview" id="evaluation" aria-labelledby="evaluation-title">
          <h2 id="evaluation-title">新算法与对照评估</h2>
          <p>预留展示位。新算法完成接入与实验后，在这里发布真实对照结果。</p>
          <dl><div><dt>输入</dt><dd>同一批执行及人工标注</dd></div>
            <div><dt>对照</dt><dd>固定证据范围、参数与基线</dd></div>
            <div><dt>结果</dt><dd>关键步骤、组件命中、耗时和用量</dd></div></dl>
          <a href={integrationGuideUrl} target="_blank" rel="noreferrer">查看算法接入说明</a>
        </section>
        <ProductBenefits />
      </main>
      <footer className="demo-footer">
        <span>Agent Observatory · 公开演示</span>
        <a href="#top">返回顶部</a>
      </footer>
    </div>
  );
}
