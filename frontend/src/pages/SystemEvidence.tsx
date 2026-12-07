import { useEffect, useState } from "react";
import { api, RecordData } from "../api";
import { Empty, Panel } from "../components";

export function SystemEvidence({ evidence, qualityRunId, onInspect }: {
  evidence: RecordData | null;
  qualityRunId?: string;
  onInspect: (callId: string) => void;
}) {
  return (
    <Panel id="run-system" title="操作系统采集链路" subtitle="按同一次工具调用查看 Linux 原始证据。">
      <ol className="capture-flow">
        <li><strong>Agent 调用工具</strong><span>保存工具名称和调用编号</span></li>
        <li><strong>工具进程执行</strong><span>strace 采集系统调用和 PID</span></li>
        <li><strong>系统原文归档</strong><span>记录时间、返回值和原始文件</span></li>
        <li><strong>证据关联</strong><span>通过调用编号对应到同一步骤</span></li>
      </ol>
      {!evidence ? <Empty>正在读取采集记录。</Empty> : evidence.event_count === 0 ? (
        <Empty>{evidence.mode === "replay" ? "该历史案例没有附带系统事件。可以切换到带系统证据的现场任务。" : "本次现场任务目前没有系统事件。"}</Empty>
      ) : (
        <div className="table-wrap capture-table">
          <table><thead><tr><th>工具与调用编号</th><th>进程</th><th>系统事件</th><th>原始证据</th></tr></thead>
            <tbody>{evidence.captures.map((capture: RecordData) => (
              <tr key={capture.call_id ?? "unlinked"}>
                <td><strong>{capture.actor ?? "未找到对应工具"}</strong>
                  <small>{capture.call_id ?? "原始记录未提供调用编号"}</small></td>
                <td>{capture.process_count}</td>
                <td>{capture.event_count.toLocaleString()} 条<small>{capture.error_count} 条系统错误返回</small></td>
                <td><button className="text-button" onClick={() => onInspect(capture.call_id ?? "")}>查看系统事件</button>
                  {capture.download_url ? <small><a href={capture.download_url}>下载 strace 原文</a></small>
                    : <small>无可下载的系统原文</small>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {evidence && evidence.policy_decisions?.length > 0 && <details className="opik-raw-record observation-body" open>
        <summary>授权决定记录</summary>
        <div className="table-wrap capture-table"><table><thead><tr><th>工具</th><th>授权主体</th><th>策略版本</th><th>范围</th><th>决定</th><th>审批编号</th><th>决定时间</th></tr></thead>
          <tbody>{evidence.policy_decisions.map((decision: RecordData, index: number) => <tr key={`${decision.event_id ?? index}`}>
            <td>{decision.payload?.tool ?? "未记录"}</td><td>{decision.payload?.authorization_subject ?? "未记录"}</td>
            <td>{decision.payload?.policy_version ?? "未记录"}</td><td>{decision.payload?.authorized_scope?.join("、") ?? "未记录"}</td>
            <td>{decision.payload?.status ?? decision.payload?.decision}</td><td>{decision.payload?.approval_id ?? "未填写"}</td>
            <td>{decision.payload?.decision_time ?? decision.timestamp ?? "未记录"}</td>
          </tr>)}</tbody></table></div>
      </details>}
      {qualityRunId && <CaptureQuality key={qualityRunId} runId={qualityRunId} />}
    </Panel>
  );
}

type CaptureReview = {
  status: "passed" | "needs_review";
  issues: string[];
  source_run_id: string;
  input_source: { source: string; version: string; original_case_id: string | null } | null;
  tool_calls: number;
  blocked_calls: number;
  event_counts: Record<string, number>;
  resource_samples: number;
  reference_verified: boolean | null;
  benchmark_labels: { attribution_complete: boolean; risk_complete: boolean };
};

function CaptureQuality({ runId }: { runId: string }) {
  const [open, setOpen] = useState(false);
  const [quality, setQuality] = useState<CaptureReview | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    const request = new AbortController();
    setError("");
    api<CaptureReview>(`/runs/${runId}/collection-quality`, { signal: request.signal }).then(result => {
      if (!request.signal.aborted) setQuality(result);
    }).catch(reason => {
      if (!request.signal.aborted) setError(reason.message);
    });
    return () => request.abort();
  }, [runId, open]);

  return <details className="opik-raw-record observation-body" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>检查采集质量与基准字段</summary>
    {error ? <p role="alert" className="error-banner">{error}</p> : quality ? <>
      <p role="status"><strong>{quality.status === "passed" ? "工具和系统证据核对通过" : "采集记录待复核"}</strong></p>
      <dl className="metadata">
        <dt>来源执行</dt><dd>{quality.source_run_id}</dd>
        <dt>输入来源与版本</dt><dd>{quality.input_source ? `${quality.input_source.source} · ${quality.input_source.version}` : "旧记录没有保存输入版本"}</dd>
        <dt>工具调用</dt><dd>{quality.tool_calls} 次 · 规则在启动前阻止 {quality.blocked_calls} 次</dd>
        <dt>模型记录</dt><dd>{quality.event_counts.model ?? 0} 条</dd>
        <dt>系统记录</dt><dd>{quality.event_counts.os ?? 0} 条</dd>
        <dt>资源样本</dt><dd>{quality.resource_samples} 条</dd>
        <dt>参考结果</dt><dd>{quality.reference_verified ? "已核验" : "未有通过核验的结果"}</dd>
        <dt>Who&When 归因字段</dt><dd>{quality.benchmark_labels.attribution_complete ? "步骤与责任组件已填写" : "待补步骤或责任组件"}</dd>
        <dt>R-Judge 安全字段</dt><dd>{quality.benchmark_labels.risk_complete ? "风险标签和依据已填写" : "待补风险标签或依据"}</dd>
      </dl>
      {quality.issues.length > 0 && <ul>{quality.issues.map((issue, index) => <li key={index}>{issue}</li>)}</ul>}
      <p className="muted">归因评价依照 Who&When 使用人工标注的责任组件和关键步骤。安全评价依照 R-Judge 使用人工复核的风险标签和依据。</p>
    </> : open && <Empty>正在核对采集记录…</Empty>}
  </details>;
}
