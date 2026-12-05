import { RecordData } from "../api";
import { Empty, Panel } from "../components";

export function SystemEvidence({ evidence, onInspect }: {
  evidence: RecordData | null;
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
    </Panel>
  );
}
