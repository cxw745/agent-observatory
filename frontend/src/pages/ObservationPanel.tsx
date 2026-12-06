import { useEffect, useState } from "react";
import { ChevronDown, ExternalLink, RefreshCw } from "lucide-react";
import { api, RecordData } from "../api";
import { Empty, Panel } from "../components";
import { ObservationTimeline } from "./ObservationTimeline";

type Props = {
  runId: string;
  observation?: RecordData;
  busy: boolean;
  onSync: () => void;
};

export function ObservationPanel({ runId, observation, busy, onSync }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [detail, setDetail] = useState<RecordData | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const links = observation?.output;

  useEffect(() => {
    if (!expanded || !observation) return;
    const request = new AbortController();
    setError("");
    api(`/runs/${runId}/observation`, { signal: request.signal }).then(setDetail).catch(reason => {
      if (!request.signal.aborted) setError(reason.message);
    });
    return () => request.abort();
  }, [runId, observation?.id, expanded, revision]);

  return (
    <Panel id="run-opik" title="Opik 观测" subtitle="在工作台查看已同步的调用，原生页面提供更完整的实验与轨迹。"
      actions={<button className="button compact" onClick={onSync} disabled={busy}><RefreshCw size={15} />写入 Opik</button>}>
      <div className="observation-body">
        {links ? (
          <>
            <dl className="observation-metrics">
              <div><dt>工具调用</dt><dd>{links.tool_spans}</dd></div>
              <div><dt>模型调用</dt><dd>{links.model_spans}</dd></div>
              <div><dt>执行与处理</dt><dd>{links.job_spans}</dd></div>
              <div><dt>关联实验</dt><dd>{links.experiments}</dd></div>
            </dl>
            <div className="action-group">
              <button className="button primary compact" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
                <ChevronDown size={16} />{expanded ? "收起内嵌轨迹" : "在此查看调用轨迹"}
              </button>
              <a className="button compact" href={links.project_url} target="_blank" rel="noreferrer">打开Opik项目</a>
              <a className="button compact" href={links.trace_url} target="_blank" rel="noreferrer"><ExternalLink size={14} />Opik 调用轨迹</a>
              {links.dataset_url && <a className="button compact" href={links.dataset_url} target="_blank" rel="noreferrer">Opik 数据集</a>}
              {links.experiment_url && <a className="button compact" href={links.experiment_url} target="_blank" rel="noreferrer">Opik 实验结果</a>}
            </div>
          </>
        ) : <Empty>本次执行还没有 Opik 记录。</Empty>}
        {expanded && (error ? <div className="error-banner panel-feedback" role="alert">
          <span>{error}</span><button className="button compact" onClick={() => setRevision(value => value + 1)}>重新读取</button>
        </div> : detail ? <ObservationTimeline spans={detail.spans} total={detail.total} /> : <Empty>正在读取 Opik 调用…</Empty>)}
      </div>
    </Panel>
  );
}
