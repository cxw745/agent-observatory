import { useState } from "react";
import { ChevronDown, ExternalLink, RefreshCw } from "lucide-react";
import { RecordData } from "../api";
import { Badge, Empty, Panel } from "../components";
import { TraceReader } from "./TraceReader";

type Props = {
  runId: string;
  observation?: RecordData;
  latest?: RecordData;
  busy: boolean;
  onSync: () => void;
  onLocal: () => void;
};

export function ObservationPanel({ runId, observation, latest, busy, onSync, onLocal }: Props) {
  const [expanded, setExpanded] = useState(false);
  const links = observation?.output;
  const pending = latest?.state === "queued" || latest?.state === "running";
  const failed = latest?.state === "failed" || latest?.state === "interrupted";

  return (
    <Panel id="run-opik" title="Opik 观测" subtitle="在当前页面查看原始轨迹、每项调用的输入输出和错误。"
      actions={<div className="button-group">
        <button className="button compact" onClick={onLocal}>查看本地原始记录</button>
        <button className="button compact" onClick={onSync} disabled={busy || pending}>
          <RefreshCw size={15} />{failed ? "重新同步" : "写入 Opik"}
        </button>
      </div>}>
      <div className="observation-body">
        {latest && <p className="opik-sync-status" role="status">最近同步 <Badge value={latest.state} />
          {links?.verified_at && <span>最近核验 {new Date(links.verified_at).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })}</span>}
        </p>}
        {failed && <div className="error-banner panel-feedback" role="alert">{latest.error?.trim().split("\n").at(-1)}</div>}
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
                <ChevronDown size={16} />{expanded ? "收起原始轨迹" : "在此查看原始轨迹"}
              </button>
            </div>
            <details className="opik-raw-record">
              <summary>Opik 原生入口</summary>
              <div className="action-group">
              <a className="button compact" href={links.project_url} target="_blank" rel="noreferrer">打开Opik项目</a>
              <a className="button compact" href={links.trace_url} target="_blank" rel="noreferrer"><ExternalLink size={14} />Opik 调用轨迹</a>
              {links.dataset_url && <a className="button compact" href={links.dataset_url} target="_blank" rel="noreferrer">Opik 数据集</a>}
              {links.collection_dataset_url && <a className="button compact" href={links.collection_dataset_url} target="_blank" rel="noreferrer">Opik 采集数据集</a>}
              {links.experiment_url && <a className="button compact" href={links.experiment_url} target="_blank" rel="noreferrer">Opik 实验结果</a>}
              </div>
            </details>
            {expanded && <TraceReader path={`/runs/${runId}/observation`} revision={observation?.id} />}
          </>
        ) : <Empty>本次执行还没有 Opik 记录。</Empty>}
      </div>
    </Panel>
  );
}
