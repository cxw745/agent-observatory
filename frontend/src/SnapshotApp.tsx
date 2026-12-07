import { useEffect, useRef, useState } from "react";
import { Activity, ArrowLeft, ArrowRight } from "lucide-react";
import { AttributionCase, CaseExplorer, DemoCaseId, DemoEvidence, captureNames, readDemoCase } from "./demo/CaseExplorer";
import { AuditArchitecture } from "./demo/AuditArchitecture";
import { AuditRisks } from "./demo/AuditRisks";
import { ProductBenefits, ProductCapabilities } from "./demo/ProductSections";
import { WhitepaperReferences } from "./demo/WhitepaperReferences";
import { integrationGuideUrl } from "./references";
import "./demo/demo.css";

const pages = [
  { id: "top", label: "产品概览" },
  { id: "capabilities", label: "工作台能力" },
  { id: "architecture", label: "审计架构" },
  { id: "categories", label: "风险分类" },
  { id: "cases", label: "案例演示" },
  { id: "evaluation", label: "算法评估" },
] as const;

function readRoute() {
  const hash = window.location.hash.slice(1);
  const references = hash === "architecture-references";
  const page = pages.find(item => item.id === (references ? "architecture" : hash === "benefits" ? "capabilities" : hash)) ?? pages[0];
  return { page: page.id, references, selectedCase: readDemoCase() };
}

async function readDemoFile<T>(filename: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`${import.meta.env.BASE_URL}${filename}`, { signal });
  if (!response.ok) throw new Error(`公开记录读取失败（HTTP ${response.status}）`);
  return response.json();
}

export default function SnapshotApp() {
  const [data, setData] = useState<{ evidence: DemoEvidence; attribution: AttributionCase } | null>(null);
  const [error, setError] = useState("");
  const [route, setRoute] = useState(readRoute);
  const content = useRef<HTMLElement>(null);
  const pageIndex = pages.findIndex(page => page.id === route.page);
  const previous = pages[pageIndex - 1];
  const next = pages[pageIndex + 1];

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
    window.scrollTo({ top: 0, behavior: "instant" });
    if (window.location.hash) content.current?.focus({ preventScroll: true });
  }, [route.page, route.references]);

  function selectCase(id: DemoCaseId) {
    const url = new URL(window.location.href);
    url.searchParams.set("case", id);
    url.hash = "cases";
    if (url.href !== window.location.href) window.history.pushState(null, "", url);
    setRoute(readRoute());
  }

  return (
    <div className="demo-site">
      <header className="demo-header">
        <a className="demo-brand" href="#top"><Activity size={20} /><span>Agent Observatory</span></a>
        <nav aria-label="展示页导航">
          {pages.map(page => <a href={`#${page.id}`} key={page.id} aria-current={route.page === page.id ? "page" : undefined}>
            {page.label}
          </a>)}
        </nav>
      </header>
      <main className="demo-main" ref={content} tabIndex={-1} data-demo-page={route.page}>
        <nav className="demo-pager" aria-label="展示页翻页">
          {previous && <a className="button compact" href={`#${previous.id}`} aria-label={`上一页 ${previous.label}`}>
            <ArrowLeft size={16} aria-hidden="true" />{previous.label}
          </a>}
          {next && <a className="button compact demo-pager-next" href={`#${next.id}`} aria-label={`下一页 ${next.label}`}>
            {next.label}<ArrowRight size={16} aria-hidden="true" />
          </a>}
        </nav>
        {route.page === "top" && <section className="demo-hero" id="top" aria-labelledby="demo-title">
          <div>
            <h1 id="demo-title">Agent 安全审计工作台</h1>
            <p>从用户任务和工具调用查到 Linux 系统证据，找出风险或故障发生在哪一步。</p>
            <div className="demo-hero-actions">
              <a className="button primary" href="#cases">查看真实案例 <ArrowRight size={17} /></a>
              <a className="button" href="#architecture">查看产品架构 <ArrowRight size={17} /></a>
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
        </section>}

        {route.page === "capabilities" && <>
          <ProductCapabilities onCase={selectCase} />
          <ProductBenefits />
        </>}
        {route.page === "architecture" && <>
          <nav className="demo-subnav" aria-label="架构内容">
            <a href="#architecture" aria-current={!route.references ? "page" : undefined}>系统架构</a>
            <a href="#architecture-references" aria-current={route.references ? "page" : undefined}>白皮书与参考设计</a>
          </nav>
          {route.references ? <WhitepaperReferences /> : <AuditArchitecture onCase={selectCase} />}
        </>}
        {route.page === "categories" && <AuditRisks onCase={selectCase} />}

        {route.page === "cases" && <section className="demo-section" id="cases" aria-labelledby="cases-title">
          <header className="demo-section-heading"><h2 id="cases-title" tabIndex={-1}>案例演示</h2>
            <p>查看真实系统事件、授权拒绝、历史风险判断和归因对照。公开页读取已发布记录。</p>
          </header>
          {error && <p className="error-banner" role="alert">{error}</p>}
          {!data && !error && <p role="status">正在读取公开记录…</p>}
          {data && <CaseExplorer evidence={data.evidence} attribution={data.attribution} selected={route.selectedCase} onSelect={selectCase} />}
        </section>}
        {route.page === "evaluation" && <section className="demo-section evaluation-preview" id="evaluation" aria-labelledby="evaluation-title">
          <h2 id="evaluation-title">新算法与对照评估</h2>
          <p>预留展示位。新算法完成接入与实验后，在这里发布真实对照结果。</p>
          <dl><div><dt>输入</dt><dd>同一批执行及人工标注</dd></div>
            <div><dt>对照</dt><dd>固定证据范围、参数与基线</dd></div>
            <div><dt>结果</dt><dd>关键步骤、组件命中、耗时和用量</dd></div></dl>
          <a href={integrationGuideUrl} target="_blank" rel="noreferrer">查看算法接入说明</a>
        </section>}
      </main>
      <footer className="demo-footer">
        <span>Agent Observatory · 公开演示</span>
        <a href="#top">返回概览</a>
      </footer>
    </div>
  );
}
