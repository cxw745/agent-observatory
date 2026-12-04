import { ReactNode, useState } from "react";
import { Check, ChevronDown, ChevronRight, Clock3, LoaderCircle } from "lucide-react";
import { RecordData, pretty, stateLabels } from "./api";

export function Badge({ value }: { value: string }) {
  return (
    <span className={`badge badge-${value}`}>
      {value === "running" && <LoaderCircle size={13} className="spin" />}
      {stateLabels[value] ?? value}
    </span>
  );
}

type PanelProps = { title: string; subtitle?: string; children: ReactNode; actions?: ReactNode };

export function Panel({ title, subtitle, children, actions }: PanelProps) {
  return (
    <section className="panel">
      <div className="panel-header">
        <div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
        {actions}
      </div>
      {children}
    </section>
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
      <button className="event-toggle" onClick={() => setExpanded(!expanded)}>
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
      <button className="job-summary" onClick={() => setExpanded(!expanded)}>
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
