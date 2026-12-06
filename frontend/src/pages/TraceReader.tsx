import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { api } from "../api";
import { Empty, JsonView } from "../components";
import { ObservationTimeline, type ObservedSpan } from "./ObservationTimeline";

type TracePage = {
  available?: boolean;
  raw_trace: Record<string, unknown>;
  trace_url?: string;
  total: number;
  page: number;
  page_size: number;
  spans: ObservedSpan[];
};

export function TraceReader({ path, revision, showNativeLink = false }: {
  path: string;
  revision?: string;
  showNativeLink?: boolean;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [retry, setRetry] = useState(0);
  const [rawOpen, setRawOpen] = useState(false);
  const [result, setResult] = useState<TracePage | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const request = new AbortController();
    setError("");
    setResult(null);
    api<TracePage>(`${path}?page=${page}&page_size=${pageSize}`, { signal: request.signal }).then(payload => {
      if (!request.signal.aborted) setResult(payload);
    }).catch(reason => {
      if (!request.signal.aborted) setError(reason.message);
    });
    return () => request.abort();
  }, [path, page, pageSize, retry, revision]);

  if (error) return <div className="error-banner panel-feedback" role="alert">
    <span>{error}</span><button className="button compact" onClick={() => setRetry(value => value + 1)}>重新读取</button>
  </div>;
  if (!result) return <Empty>正在读取 Opik 原始轨迹…</Empty>;
  if (result.available === false) return <Empty>等待 Opik 完成第一次同步。</Empty>;
  const pages = Math.max(1, Math.ceil(result.total / result.page_size));

  return <>
    <details className="opik-raw-record" onToggle={event => setRawOpen(event.currentTarget.open)}>
      <summary>查看原始轨迹 JSON</summary>
      {rawOpen && <JsonView value={result.raw_trace} />}
    </details>
    <ObservationTimeline spans={result.spans} total={result.total} />
    {result.total > 0 && <nav className="pagination opik-pagination" aria-label="调用记录分页">
      <label>每页调用数 <select value={pageSize} onChange={event => {
        setPage(1);
        setPageSize(Number(event.target.value));
      }}>
        {[5, 25, 50].map(size => <option value={size} key={size}>{size} 条</option>)}
      </select></label>
      <span>第 {result.page} / {pages} 页</span>
      <button className="button compact" disabled={page === 1} onClick={() => setPage(page - 1)}>上一页</button>
      <button className="button compact" disabled={page >= pages} onClick={() => setPage(page + 1)}>下一页</button>
    </nav>}
    {showNativeLink && result.trace_url && <details className="opik-raw-record">
      <summary>Opik 原生入口</summary>
      <a className="button compact" href={result.trace_url} target="_blank" rel="noreferrer">
        <ExternalLink size={14} />在 Opik 打开此轨迹
      </a>
    </details>}
  </>;
}
