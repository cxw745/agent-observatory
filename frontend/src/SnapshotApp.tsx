import { useEffect, useState } from "react";
import { Activity, ArrowDownRight, ArrowRight } from "lucide-react";
import { AttributionCase, CaseExplorer, DemoEvidence, captureNames } from "./demo/CaseExplorer";
import { AuditCategories, ProductArchitecture, ProductBenefits } from "./demo/ProductSections";
import "./demo/demo.css";

async function readDemoFile<T>(filename: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`${import.meta.env.BASE_URL}${filename}`, { signal });
  if (!response.ok) throw new Error(`公开记录读取失败（HTTP ${response.status}）`);
  return response.json();
}

export default function SnapshotApp() {
  const [data, setData] = useState<{ evidence: DemoEvidence; attribution: AttributionCase } | null>(null);
  const [error, setError] = useState("");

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

  return (
    <div className="demo-site">
      <header className="demo-header" id="top">
        <a className="demo-brand" href="#top"><Activity size={20} /><span>Agent Observatory</span></a>
        <nav aria-label="展示页导航">
          <a href="#cases">案例演示</a><a href="#architecture">产品架构</a>
          <a href="#benefits">设计优势</a><a href="#categories">风险分类</a>
        </nav>
      </header>
      <main className="demo-main">
        <section className="demo-hero" aria-labelledby="demo-title">
          <div>
            <h1 id="demo-title">Agent 安全审计工作台</h1>
            <p>从用户任务和工具调用查到 Linux 系统证据，找出风险或故障发生在哪一步。</p>
            <div className="demo-hero-actions">
              <a className="button primary" href="#cases">查看真实案例 <ArrowDownRight size={17} /></a>
              <a className="button" href="#architecture">查看产品架构 <ArrowRight size={17} /></a>
            </div>
          </div>
          {data && <aside className="demo-hero-evidence" aria-label="现场采集概况">
            <span>UCI Iris · 现场执行</span>
            <strong>{data.evidence.live.event_count.toLocaleString("zh-CN")} <small>条系统事件</small></strong>
            <dl>{data.evidence.live.captures.map(capture => <div key={capture.call_id}>
              <dt>{captureNames[capture.actor]}</dt>
              <dd>{capture.event_count.toLocaleString("zh-CN")} 条</dd>
            </div>)}</dl>
          </aside>}
        </section>

        <section className="demo-section demo-introduction" aria-labelledby="demo-product-title">
          <h2 id="demo-product-title">我们做了什么</h2>
          <p>把数据管理、Agent 执行、现场采集、风险判断和故障定位放进同一个工作台。导入历史案例可以反复分析，运行现场任务可以查看报告和真实操作；处理结果可在工作台和 Opik 对照。</p>
        </section>

        <section className="demo-section" id="cases" aria-labelledby="cases-title">
          <header className="demo-section-heading"><h2 id="cases-title">案例演示</h2>
            <p>切换案例，查看系统调用节选、历史风险判断或两种方法的归因结果。</p>
          </header>
          {error && <p className="error-banner" role="alert">{error}</p>}
          {!data && !error && <p role="status">正在读取公开记录…</p>}
          {data && <CaseExplorer evidence={data.evidence} attribution={data.attribution} />}
        </section>

        <ProductArchitecture />
        <ProductBenefits />
        <AuditCategories />
      </main>
      <footer className="demo-footer">
        <span>Agent Observatory · 公开演示</span>
        <a href="#top">返回顶部</a>
      </footer>
    </div>
  );
}
