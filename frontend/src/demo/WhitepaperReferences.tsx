import { useState } from "react";
import { Download, ExternalLink } from "lucide-react";
import { implementationUrl } from "../references";
import { whitepaperStudies } from "./whitepaper-studies";
import "./whitepaper-references.css";

export function WhitepaperReferences() {
  const [study, setStudy] = useState(whitepaperStudies[0]);
  const diagram = `${import.meta.env.BASE_URL}whitepaper-reference.svg`;

  return <section className="demo-section" id="architecture-references" aria-labelledby="whitepaper-title">
    <header className="demo-section-heading">
      <h2 id="whitepaper-title">白皮书与参考设计</h2>
      <p>从公开资料归纳安全审计的通用流程，逐份对照我们已经实现的能力与可借鉴的设计。</p>
    </header>
    <figure className="demo-instrument whitepaper-figure">
      <div className="whitepaper-figure-heading">
        <h3>智能体审计参考设计图</h3>
        <a className="button compact" href={diagram} download="智能体审计参考设计.svg">
          <Download size={15} aria-hidden="true" />下载参考图
        </a>
      </div>
      <div role="region" className="whitepaper-figure-scroll" aria-label="参考设计图" tabIndex={0}>
        <img src={diagram} alt="任务授权、执行与采集、关联与保存证据、风险判断与归因、复核回归与恢复。复核后可以重跑。" />
      </div>
      <figcaption>综合七份资料绘制，节点标注了主要出处。系统架构页另列当前实现和设计预留。</figcaption>
    </figure>

    <div className="demo-instrument whitepaper-board">
      <nav className="whitepaper-menu" aria-label="白皮书来源">
        {whitepaperStudies.map(item => <button key={item.name} type="button" aria-pressed={item === study}
          aria-controls="whitepaper-detail" onClick={() => setStudy(item)}>{item.name}</button>)}
      </nav>
      <article className="whitepaper-detail" id="whitepaper-detail" aria-labelledby="whitepaper-detail-title">
        <div className="whitepaper-detail-heading">
          <div><h3 id="whitepaper-detail-title">{study.name}</h3><p>{study.scope}</p></div>
          <span className="bench-status">{study.status}</span>
        </div>
        <dl>
          <div><dt>参考资料怎么做</dt><dd>{study.design}</dd></div>
          <div><dt>我们目前怎么做</dt><dd>{study.current}</dd></div>
          <div><dt>可借鉴的改进</dt><dd>{study.reuse}</dd></div>
        </dl>
        <div className="whitepaper-links" aria-label="原文与技术资料">
          {study.sources.map(link => <a key={link.href} href={link.href} target="_blank" rel="noreferrer">
            {link.label}<ExternalLink size={13} aria-hidden="true" />
          </a>)}
        </div>
        {study.repositories.length > 0 && <div className="whitepaper-links whitepaper-code" aria-label="公开仓库">
          {study.repositories.map(link => <a key={link.href} href={link.href} target="_blank" rel="noreferrer">
            {link.label}<ExternalLink size={13} aria-hidden="true" />
          </a>)}
        </div>}
      </article>
    </div>
    <a className="whitepaper-research-link" href={implementationUrl("架构资料核查.md")} target="_blank" rel="noreferrer">查看完整核查与技术对比</a>
  </section>;
}
