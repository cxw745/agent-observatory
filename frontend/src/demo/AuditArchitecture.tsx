import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, Download } from "lucide-react";
import type { DemoCaseId } from "./CaseExplorer";
import { architectureReferences, sourceIndexUrl } from "../references";
import "./audit-architecture.css";

type Status = "implemented" | "source" | "planned";
type Origin = "open" | "project" | "combined";
export type ArchitectureTarget = { page: "workspace" | "compare" | "datasets"; section?: string; stage?: string; live?: boolean };

type ArchitectureModule = {
  id: string;
  title: string;
  layer: string;
  stage: string;
  status: Status;
  origin: Origin;
  input: string;
  detail: string;
  output: string;
  caseId?: DemoCaseId;
  target?: ArchitectureTarget;
};

const modules: ArchitectureModule[] = [
  { id: "task", title: "任务与模型记录", layer: "应用层", stage: "事件采集", status: "implemented", origin: "combined",
    input: "用户任务、公开输入或历史案例", detail: "AutoGen 执行现场任务，模型网关记录请求和回答。历史回放读取已保存记录。",
    output: "带执行编号的模型、工具和任务记录", caseId: "live", target: { page: "workspace", section: "run-overview" } },
  { id: "display", title: "风险与证据看板", layer: "应用层", stage: "风险检测", status: "implemented", origin: "combined",
    input: "风险结果和调用记录", detail: "工作台显示原因、步骤和证据。内嵌 Opik 调用摘要，详细轨迹可打开原生页面。",
    output: "风险结果、耗时和模型用量", caseId: "security", target: { page: "workspace", section: "run-opik", live: true } },
  { id: "tools", title: "工具运行与批量采集", layer: "服务层", stage: "事件采集", status: "implemented", origin: "project",
    input: "模型工具请求或人工设定的步骤", detail: "受控工具在单次任务目录执行。批次按输入、条件和重复次数排队，完成后可归档。",
    output: "工具参数、调用编号、结果和归档进度", caseId: "controls", target: { page: "workspace", section: "capture-actions" } },
  { id: "relate", title: "身份关联", layer: "服务层", stage: "跨层关联", status: "implemented", origin: "combined",
    input: "任务编号、工具调用编号与 Linux PID", detail: "NetworkX 保留同次任务、调用和进程的对应关系，把系统事件定位回对应工具。",
    output: "可查询的关系图和未关联数量", caseId: "live", target: { page: "workspace", section: "run-methods", stage: "associate", live: true } },
  { id: "receive", title: "事件接收与队列", layer: "系统层", stage: "跨层关联", status: "implemented", origin: "project",
    input: "运行事件和待处理任务", detail: "平台保存事件来源、时间和编号，记录任务队列状态。",
    output: "可回查的事件顺序和任务进度", caseId: "controls", target: { page: "workspace", section: "run-events" } },
  { id: "archive", title: "数据集与报告", layer: "系统层", stage: "证据归档", status: "implemented", origin: "combined",
    input: "应用轨迹、系统事件、资源样本和人工标签", detail: "SQLite 保存事件与标签，原始 strace 文件独立保留。工作台可归档、回放和导出。",
    output: "数据集版本、原文入口、统计 CSV 与审计报告", caseId: "controls", target: { page: "datasets" } },
  { id: "detect", title: "风险与系统规则", layer: "服务层", stage: "风险检测", status: "implemented", origin: "combined",
    input: "应用轨迹、工具回执和 Linux 返回值", detail: "R-Judge 复核历史安全轨迹，系统规则查找异常返回。受控授权场景在启动工具前执行规则判断。",
    output: "风险判断、规则命中和证据编号", caseId: "controls", target: { page: "workspace", section: "run-methods", stage: "risk" } },
  { id: "diagnose", title: "归因与方法对照", layer: "服务层", stage: "轨迹溯源", status: "implemented", origin: "combined",
    input: "同一次执行的证据与标注", detail: "通过 Who&When 与 AgentRx 比较关键步骤及责任组件。基础方法主要读取应用记录，系统证据可用于后续归因算法。",
    output: "归因结果、标注命中和运行成本", caseId: "attribution", target: { page: "compare" } },
  { id: "review", title: "复核与受控重试", layer: "服务层", stage: "响应处置", status: "implemented", origin: "project",
    input: "发现的问题、证据和人工选择", detail: "支持登记人工复核、重跑任务和恢复实验输入文件权限，保留每次操作结果。",
    output: "复核记录、新执行编号和处置结果", caseId: "controls", target: { page: "workspace", section: "run-methods", stage: "respond" } },
  { id: "linux", title: "Linux 原始证据", layer: "系统层", stage: "事件采集", status: "implemented", origin: "open",
    input: "本次工具进程和执行期间的资源变化", detail: "strace 记录文件、网络和进程调用。AgentSight 保存资源采样，按 PID 回查。",
    output: "系统返回值、采样数据和调用原文", caseId: "live", target: { page: "workspace", section: "run-system", live: true } },
  { id: "integrity", title: "签名与防篡改存储", layer: "系统层", stage: "证据归档", status: "planned", origin: "combined",
    input: "需要封存的证据片段", detail: "原图提出分段签名、哈希链和只写存储。部署时选定密钥管理、文件系统与验证方式。",
    output: "可独立检查的签名及完整性证明" },
  { id: "search", title: "证据索引与检索", layer: "系统层", stage: "轨迹溯源", status: "implemented", origin: "combined",
    input: "已保存的应用记录、系统消息和查询", detail: "SQLite FTS5 使用 BM25 排序，结果可以回查原事件。",
    output: "相关证据、得分与搜索片段", caseId: "attribution", target: { page: "workspace", section: "run-methods", stage: "retrieve" } },
  { id: "isolation", title: "系统隔离与撤权", layer: "系统层", stage: "响应处置", status: "planned", origin: "combined",
    input: "已确认的处置请求和作用范围", detail: "原图提出任务级隔离或撤权，依赖部署环境提供对应的运行时及授权接口。",
    output: "受控处置结果与复核记录" },
  { id: "kernel", title: "内核事件来源", layer: "内核层", stage: "事件采集", status: "source", origin: "open",
    input: "Linux 系统调用与基础进程事件", detail: "strace 通过 ptrace 读取系统调用，AgentSight 利用 eBPF 等观测能力。Demo 复用 Linux 提供的事件接口。",
    output: "文件访问、进程活动、网络调用及返回值", caseId: "live", target: { page: "workspace", section: "run-system", live: true } },
  { id: "hardware", title: "密钥保护与可信时间", layer: "硬件层", stage: "证据归档", status: "planned", origin: "combined",
    input: "受保护的签名密钥与时间来源", detail: "TEE 或 StrongBox 可作为密钥支持选项。可信时间需要另选时间源，明确验证方式。",
    output: "硬件相关的密钥保护和时间证明" },
];

const statusLabels: Record<Status, string> = { implemented: "Demo 已实现", source: "复用证据源", planned: "设计预留" };
const originLabels: Record<Origin, string> = { open: "开源复用", project: "平台自研", combined: "开源 + 平台适配" };

export function AuditArchitecture({ onCase, onNavigate, expanded = true, headingAction }: {
  onCase?: (id: DemoCaseId) => void;
  onNavigate?: (target: ArchitectureTarget) => void;
  expanded?: boolean;
  headingAction?: ReactNode;
}) {
  const [selected, setSelected] = useState(modules[0]);
  const [implementedOnly, setImplementedOnly] = useState(false);
  const [diagram, setDiagram] = useState<SVGElement | null>(null);
  const [loadError, setLoadError] = useState("");
  const canvas = useRef<HTMLDivElement>(null);
  const svg = `${import.meta.env.BASE_URL}audit-chain.svg?v=2`;

  useEffect(() => {
    const request = new AbortController();
    fetch(svg, { signal: request.signal }).then(result => {
      if (!result.ok) throw new Error(`架构图读取失败（HTTP ${result.status}）`);
      return result.text();
    }).then(markup => {
      const root = new DOMParser().parseFromString(markup, "image/svg+xml").documentElement;
      if (!(root instanceof SVGSVGElement)) throw new Error("架构图格式无效");
      if (!request.signal.aborted) setDiagram(document.importNode(root, true));
    }).catch(error => {
      if (!request.signal.aborted) setLoadError(error.message);
    });
    return () => request.abort();
  }, [svg]);

  useEffect(() => {
    if (!diagram) return;
    canvas.current?.replaceChildren(diagram);
    for (const node of diagram.querySelectorAll<SVGGElement>("[data-module]")) {
      const item = modules.find(module => module.id === node.dataset.module)!;
      node.setAttribute("role", "button");
      node.setAttribute("tabindex", "0");
      node.setAttribute("aria-label", item.title);
      node.setAttribute("aria-controls", "architecture-detail");
    }
  }, [diagram]);

  useEffect(() => {
    for (const node of diagram?.querySelectorAll<SVGGElement>("[data-module]") ?? []) {
      node.setAttribute("aria-pressed", String(selected.id === node.dataset.module));
    }
  }, [diagram, selected]);

  function changeScope(only: boolean) {
    setImplementedOnly(only);
    if (only && selected.status === "planned") setSelected(modules[0]);
  }

  function selectModule(id: string) {
    setSelected(modules.find(item => item.id === id)!);
  }

  function selectFromDiagram(target: EventTarget) {
    if (!(target instanceof Element)) return;
    const node = target.closest<SVGGElement>("[data-module]");
    if (node?.dataset.module) selectModule(node.dataset.module);
  }

  const caseId = selected.caseId;
  const destination = selected.target;

  return (
    <section className={`demo-section${headingAction ? " demo-reference" : ""}`} id="architecture"
      data-tone="structure" data-expanded={expanded} aria-labelledby="architecture-title">
      <header className="demo-section-heading">
        <div><h2 id="architecture-title">全链路审计架构</h2>
          <p>沿六个环节看证据怎样流转，以及每个模块负责什么。</p></div>
        {headingAction}
      </header>
      <div className="demo-instrument diagram-console" id="architecture-reference" hidden={!expanded}>
        <div className="diagram-controls">
          <nav className="demo-switcher" aria-label="架构范围">
            <button className="button compact" aria-pressed={!implementedOnly} onClick={() => changeScope(false)}>完整设计</button>
            <button className="button compact" aria-pressed={implementedOnly} onClick={() => changeScope(true)}>只看当前覆盖</button>
          </nav>
          <a className="button compact" href={svg} download="全链路审计_Demo标注版.svg"><Download size={15} />下载 SVG</a>
        </div>
        <div className="diagram-legend" aria-label="架构分工图例">
          {Object.entries(originLabels).map(([origin, label]) => <span key={origin} data-origin={origin}>{label}</span>)}
          <span data-status="planned">虚线框 · 设计预留</span>
        </div>
        {loadError && <p className="error-banner" role="alert">{loadError}</p>}
        {!diagram && !loadError && <p role="status">正在加载审计图…</p>}
        <div className="diagram-scroll" role="region" aria-label="审计架构图" tabIndex={0} hidden={Boolean(loadError)}>
          <div ref={canvas} className="diagram-canvas" data-scope={implementedOnly ? "current" : "all"}
            onClick={event => selectFromDiagram(event.target)} onKeyDown={event => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                selectFromDiagram(event.target);
              }
            }} />
        </div>
        <label className="diagram-select">直接选择模块
          <select value={selected.id} onChange={event => selectModule(event.target.value)}>
            {modules.filter(item => !implementedOnly || item.status !== "planned").map(item =>
              <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
        </label>
        <section className="diagram-detail" id="architecture-detail" aria-label={selected.title} aria-live="polite">
          <div><span className="bench-label">{selected.layer} · {selected.stage}</span><h3>{selected.title}</h3>
            <div className="button-group">
              <span className="bench-status" data-origin={selected.origin}>{originLabels[selected.origin]}</span>
              <span className="bench-status" data-status={selected.status}>{statusLabels[selected.status]}</span>
            </div></div>
          <dl><dt>输入</dt><dd>{selected.input}</dd><dt>处理</dt><dd>{selected.detail}</dd><dt>产出</dt><dd>{selected.output}</dd></dl>
          {onCase && caseId && <button className="button compact" onClick={() => onCase(caseId)}>查看对应证据 <ArrowRight size={15} /></button>}
          {onNavigate && destination && <button className="button primary compact" onClick={() => onNavigate(destination)}>前往对应模块 <ArrowRight size={15} /></button>}
        </section>
        <aside className="diagram-references" aria-label="架构参考来源">
          <strong>架构参考</strong>
          {architectureReferences.map(reference => <a key={reference.label} href={reference.url} target="_blank" rel="noreferrer">{reference.label}</a>)}
          <a href={sourceIndexUrl} target="_blank" rel="noreferrer">引用与实现索引</a>
        </aside>
      </div>
    </section>
  );
}
