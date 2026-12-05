import { useEffect, useState } from "react";
import { api, RecordData } from "../api";
import { Badge, Empty, Panel } from "../components";

export function CollectionBatches({ selected, onSelect, onRun, tick, fail }: {
  selected: string;
  onSelect: (id: string) => void;
  onRun: (id: string) => void;
  tick: number;
  fail: (error: string) => void;
}) {
  const [batches, setBatches] = useState<RecordData[]>([]);
  const [detail, setDetail] = useState<RecordData | null>(null);
  useEffect(() => {
    api<RecordData[]>("/collection/batches").then(setBatches).catch(error => fail(error.message));
  }, [selected, fail]);
  useEffect(() => {
    if (!selected) return;
    const request = new AbortController();
    api(`/batches/${selected}`, { signal: request.signal }).then(setDetail).catch(error => {
      if (!request.signal.aborted) fail(error.message);
    });
    return () => request.abort();
  }, [selected, tick, fail]);
  const batch = detail?.id === selected ? detail : null;
  const archived = batch?.jobs.find((job: RecordData) => job.output?.archive_dataset_id)?.output;

  return (
    <Panel id="collection-batches" title="采集批次" subtitle="执行环境按队列逐项处理，归档数量同时包含正常结果和实际记录到的故障。">
      <div className="observation-body">
        <label>最近批次<select value={selected} onChange={event => onSelect(event.target.value)}>
          <option value="">选择批次</option>
          {batches.map(item => <option key={item.id} value={item.id}>{item.title} · {item.id.slice(0, 8)}</option>)}
        </select></label>
        {batch ? <>
          <p className="collection-status" role="status">共 {batch.total} 次 · 已完成采集 {batch.succeeded} 次 · 采集失败 {batch.failed} 次 · 中断 {batch.interrupted} 次</p>
          {archived && <a className="button compact" href={`#page=datasets&dataset=${archived.archive_dataset_id}`}>查看归档数据集</a>}
          <div className="table-wrap collection-batch-table"><table aria-label="批次执行">
            <thead><tr><th>执行</th><th>采集进度</th><th>实际结果</th><th>入库</th></tr></thead>
            <tbody>{batch.jobs.map((job: RecordData) => <tr key={job.id}>
              <td><button className="text-button" onClick={() => onRun(job.run_id)}>{job.run_id.slice(0, 8)}</button></td>
              <td><Badge value={job.state} /></td>
              <td>{job.output?.policy_result === "blocked" ? "规则已阻止"
                : job.output?.task_correct === undefined ? "—" : job.output.task_correct ? "任务完成" : "记录到故障"}</td>
              <td>{job.output?.archive_case_id ? "已保存" : "—"}</td>
            </tr>)}</tbody>
          </table></div>
        </> : <Empty>{selected ? "正在读取批次…" : "选择一个批次查看执行进度。"}</Empty>}
      </div>
    </Panel>
  );
}
