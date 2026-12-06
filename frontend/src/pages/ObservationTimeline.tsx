import { ChevronDown } from "lucide-react";
import { Empty, JsonView } from "../components";

export type ObservedSpan = {
  id: string;
  parent_span_id: string | null;
  name: string | null;
  type: string | null;
  model: string | null;
  start_time: string;
  duration: number | null;
  usage: { total_tokens?: number } | null;
  input: unknown;
  output: unknown;
  error_info: { message: string } | null;
};

export function durationText(milliseconds: number | null) {
  if (milliseconds == null) return "—";
  if (milliseconds < 1000) return `${milliseconds.toFixed(0)} ms`;
  if (milliseconds < 60000) return `${(milliseconds / 1000).toFixed(2)} 秒`;
  return `${(milliseconds / 60000).toFixed(1)} 分钟`;
}

const spanNames: Record<string, string> = { llm: "模型", tool: "工具", general: "处理" };

export function ObservationTimeline({ spans, total, label = "Opik 内嵌调用列表" }: {
  spans: ObservedSpan[];
  total: number;
  label?: string;
}) {
  if (!spans.length) return <Empty>这条追踪暂无调用记录。</Empty>;
  const start = Math.min(...spans.map(span => Date.parse(span.start_time)));
  const length = Math.max(1, ...spans.map(span => Date.parse(span.start_time) - start + (span.duration ?? 0)));
  const errors = spans.filter(span => span.error_info).length;

  return (
    <section className="observation-spans" aria-label={label}>
      <header className="observation-timeline-head">
        <h3>调用时间线</h3>
        <span>{spans.length} / {total} 条 · 已显示 {errors} 条报错</span>
      </header>
      <p className="muted">横条表示相对开始时间与耗时。点开一项查看输入、输出和报错。</p>
      {spans.map(span => {
        const elapsed = Date.parse(span.start_time) - start;
        const type = span.type ?? "general";
        return <details className="observation-span" key={span.id}>
          <summary>
            <span className="span-identity"><span className="span-type" data-type={type}>{spanNames[type] ?? type}</span>
              <strong>{span.name ?? "未命名调用"}</strong></span>
            <span className="span-timing"><span>{durationText(span.duration)}</span>
              {span.usage?.total_tokens != null && <span>{span.usage.total_tokens.toLocaleString("zh-CN")} Tokens</span>}
              {span.error_info && <span className="span-danger">报错</span>}
              <ChevronDown size={15} aria-hidden="true" />
            </span>
            <span className="span-track" aria-hidden="true"><i data-type={type} data-error={Boolean(span.error_info)}
              style={{ marginLeft: `${100 * elapsed / length}%`, width: `${100 * (span.duration ?? 0) / length}%` }} /></span>
          </summary>
          <div className="span-detail">
            <p className="muted">距首条记录 {durationText(elapsed)}{span.model ? ` · ${span.model}` : ""}</p>
            <JsonView value={{ input: span.input, output: span.output, usage: span.usage, error: span.error_info,
              span_id: span.id, parent_span_id: span.parent_span_id }} />
          </div>
        </details>;
      })}
    </section>
  );
}
