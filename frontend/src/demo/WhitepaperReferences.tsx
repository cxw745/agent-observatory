import { useRef, useState } from "react";
import { ArrowDown, Download, ExternalLink } from "lucide-react";
import { implementationUrl } from "../references";
import { whitepaperStudies } from "./whitepaper-studies";
import "./whitepaper-references.css";

export function WhitepaperReferences() {
  const [study, setStudy] = useState(whitepaperStudies[0]);
  const studies = useRef<HTMLDivElement>(null);
  const base = import.meta.env.BASE_URL;
  const diagram = `${base}whitepaper-reference.svg?v=2`;
  const compactDiagram = `${base}whitepaper-diagrams/overview-mobile.svg`;
  const sourceDiagram = `${base}whitepaper-diagrams/${study.id}.svg`;

  return <section className="demo-section" id="architecture-references" aria-labelledby="whitepaper-title">
    <header className="demo-section-heading">
      <h2 id="whitepaper-title">白皮书与参考设计</h2>
      <p>从公开资料归纳安全审计的通用流程，逐份对照我们已经实现的能力与可借鉴的设计。</p>
    </header>
    <figure className="demo-instrument whitepaper-figure">
      <div className="whitepaper-figure-heading">
        <h3>智能体审计参考设计图</h3>
        <div className="whitepaper-figure-actions">
          <button className="button compact" type="button" onClick={() => {
            studies.current?.scrollIntoView({ block: "start" });
            studies.current?.focus({ preventScroll: true });
          }}><ArrowDown size={15} aria-hidden="true" />查看各份架构</button>
          <a className="button compact" href={diagram} download="智能体审计参考设计.svg">
            <Download size={15} aria-hidden="true" />下载参考图
          </a>
        </div>
      </div>
      <div role="region" className="whitepaper-overview-diagram" aria-label="参考设计图">
        <picture>
          <source media="(max-width: 1100px)" srcSet={compactDiagram} />
          <img src={diagram} alt="总架构图。应用、决策、运行时、能力与执行、Linux 基础设施与跨层治理。治理包括可观测性、风险判断、故障定位、复核及持续改进。" />
        </picture>
      </div>
      <figcaption>综合七份资料，结合平台现有采集、回放与判断能力绘制。图中的「架构参考」和「候选接入」标出可扩展的模块。</figcaption>
    </figure>

    <div className="demo-instrument whitepaper-board" ref={studies} tabIndex={-1}>
      <nav className="whitepaper-menu" aria-label="白皮书来源">
        {whitepaperStudies.map(item => <button key={item.id} type="button" aria-pressed={item === study}
          aria-controls="whitepaper-detail" onClick={() => setStudy(item)}>{item.name}</button>)}
      </nav>
      <article className="whitepaper-detail" id="whitepaper-detail" aria-labelledby="whitepaper-detail-title">
        <div className="whitepaper-detail-heading">
          <div><h3 id="whitepaper-detail-title">{study.name}</h3><p>{study.scope}</p></div>
          <span className="bench-status">{study.status}</span>
        </div>
        <div className="whitepaper-detail-body">
          <figure className="whitepaper-source-figure">
            <img src={sourceDiagram} alt={`${study.name} 架构图。${study.scope}。`} />
            <figcaption>
              <span>{study.id === "linkee" ? "根据官方公告和组件说明绘制" : "根据该资料的公开内容绘制"}</span>
              <a href={sourceDiagram} download={`${study.name.replace(" / ", "-")}-参考架构.svg`}>
                <Download size={14} aria-hidden="true" />下载本图
              </a>
            </figcaption>
          </figure>
          <dl>
            <div><dt>参考资料怎么做</dt><dd>{study.design}</dd></div>
            <div><dt>我们目前怎么做</dt><dd>{study.current}</dd></div>
            <div><dt>可借鉴的改进</dt><dd>{study.reuse}</dd></div>
          </dl>
        </div>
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
