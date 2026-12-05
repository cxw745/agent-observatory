import { ReactNode, useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight, Clock3, LoaderCircle, Search, X } from "lucide-react";
import { RecordData, pretty, stateLabels } from "./api";

export function Badge({ value }: { value: string }) {
  return (
    <span className={`badge badge-${value}`}>
      {value === "running" && <LoaderCircle size={13} className="spin" />}
      {stateLabels[value] ?? value}
    </span>
  );
}

type PanelProps = { id?: string; title: string; subtitle?: string; children: ReactNode; actions?: ReactNode };

export function Panel({ id, title, subtitle, children, actions }: PanelProps) {
  return (
    <section className="panel" id={id}>
      <div className="panel-header">
        <div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function Modal({ title, children, onClose, busy = false, wide = false }: {
  title: ReactNode;
  children: ReactNode;
  onClose: () => void;
  busy?: boolean;
  wide?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current!;
    const opener = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog ref={dialog} className={`modal ${wide ? "wide" : ""}`} aria-labelledby={titleId}
      onCancel={event => {
        event.preventDefault();
        if (!busy) onClose();
      }}>
      <div className="modal-header">
        <h2 id={titleId}>{title}</h2>
        <button className="icon-button" onClick={onClose} disabled={busy} aria-label="关闭"><X size={21} /></button>
      </div>
      {children}
    </dialog>
  );
}

export function RunPicker({ runs, selected, onSelect }: {
  runs: RecordData[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState("");
  const search = query.trim().toLowerCase();
  const matches = runs.filter(run => (!mode || run.mode === mode)
    && (!search || run.title.toLowerCase().includes(search) || run.id.includes(search)));
  const current = runs.find(run => run.id === selected);
  const options = current && !matches.some(run => run.id === selected) ? [current, ...matches] : matches;

  return (
    <div className="run-selector">
      <label className="run-search">
        查找执行
        <span className="input-icon"><Search size={16} /><input type="search" value={query}
          onChange={event => setQuery(event.target.value)} placeholder="任务名称或执行编号" /></span>
      </label>
      <label>
        运行方式
        <select aria-label="运行方式" value={mode} onChange={event => setMode(event.target.value)}>
          <option value="">全部方式</option>
          <option value="live">现场执行</option>
          <option value="replay">案例回放</option>
        </select>
      </label>
      <label className="current-run">
        当前执行
        <select aria-label="当前执行" value={selected} onChange={event => onSelect(event.target.value)}>
          <option value="">{matches.length ? `选择执行（${matches.length} 条匹配）` : "没有匹配的执行"}</option>
          {selected && !current && <option value={selected}>{selected}</option>}
          {options.map(run => <option key={run.id} value={run.id}>
            {run.title.slice(0, 60)} · {stateLabels[run.mode]} · {run.id.slice(0, 8)}
          </option>)}
        </select>
      </label>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function JsonView({ value }: { value: unknown }) {
  return <pre className="json-view">{pretty(value)}</pre>;
}

export function EventRow({ event }: { event: RecordData }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <article className={`event event-${event.source}`}>
      <button className="event-toggle" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <span className="event-index">{event.step === null ? "·" : event.step}</span>
        <span className="event-main">
          <span className="event-title"><strong>{event.actor}</strong><Badge value={event.source} /><span>{event.kind}</span></span>
          <span className="event-preview">{event.content.slice(0, 190)}</span>
        </span>
        {event.payload.errno && <span className="error-label">{event.payload.errno}</span>}
        {expanded ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
      </button>
      {expanded && (
        <div className="event-body">
          <pre>{event.content}</pre>
          <dl className="metadata">
            <dt>事件编号</dt><dd>{event.event_id}</dd>
            <dt>时间</dt><dd>{event.timestamp ?? "原始数据未提供"}</dd>
            <dt>工具调用</dt><dd>{event.call_id ?? "原始数据未提供"}</dd>
            <dt>PID</dt><dd>{event.pid ?? "未采集"}</dd>
            <dt>原始文件</dt><dd>{event.raw_ref ?? "运行时记录"}</dd>
          </dl>
          <details><summary>原始字段</summary><JsonView value={event.payload} /></details>
        </div>
      )}
    </article>
  );
}

export function JobResult({ job, stageName }: { job: RecordData; stageName?: string }) {
  const [expanded, setExpanded] = useState(false);
  const output = job.output;
  const icon = job.state === "succeeded"
    ? <Check size={17} />
    : job.state === "running" ? <LoaderCircle className="spin" size={17} /> : <Clock3 size={17} />;

  return (
    <article className="job-result">
      <button className="job-summary" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <span className="job-icon">{icon}</span>
        <span className="grow"><strong>{stageName ?? job.stage}</strong><small>{job.algorithm}</small></span>
        <Badge value={job.state} />
        <span className="muted">{job.elapsed_seconds === null ? "" : `${job.elapsed_seconds.toFixed(2)} 秒`}</span>
        {expanded ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
      </button>
      {output?.cause && <p className="job-cause">{output.cause}</p>}
      {expanded && (
        <div className="job-details">
          <dl className="metadata"><dt>运行编号</dt><dd>{job.id}</dd><dt>输入事件</dt><dd>{job.input_event_count ?? job.input_event_ids?.length} 条</dd></dl>
          {job.error
            ? <pre className="error-pre">{job.error}</pre>
            : <JsonView value={output ?? { status: "等待执行结果" }} />}
          {job.input_event_count !== undefined && job.state === "succeeded" && (
            <a href={`/api/jobs/${job.id}`} target="_blank" rel="noreferrer">查看完整结果 JSON</a>
          )}
        </div>
      )}
    </article>
  );
}
