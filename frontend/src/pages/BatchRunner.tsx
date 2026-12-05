import { useEffect, useState } from "react";
import { api, post, pretty, RecordData } from "../api";
import { Badge, Panel } from "../components";

type Props = {
  cases: RecordData[];
  registry: RecordData;
  modelConfigured: boolean;
  onRun: (id: string) => void;
  fail: (message: string) => void;
};

export function BatchRunner({ cases, registry, modelConfigured, onRun, fail }: Props) {
  const [selected, setSelected] = useState<string[]>([]);
  const [algorithmId, setAlgorithmId] = useState("normalize_filter");
  const [parameters, setParameters] = useState("{}");
  const [batch, setBatch] = useState<RecordData | null>(null);
  const [busy, setBusy] = useState(false);
  const algorithm = registry.algorithms.find((item: RecordData) => item.id === algorithmId);
  const modelUnavailable = algorithm?.needs_model && !modelConfigured;
  const available = cases.filter(item => item.event_count > 0);

  useEffect(() => {
    setSelected(previous => previous.filter(id => cases.some(item => item.id === id)));
  }, [cases]);

  useEffect(() => {
    if (!batch) return;
    const pending = batch.jobs.some((job: RecordData) => ["queued", "running"].includes(job.state));
    if (!pending) return;
    const timer = window.setInterval(() => {
      api(`/batches/${batch.id}`)
        .then(setBatch)
        .catch(error => fail(error.message));
    }, 2000);
    return () => window.clearInterval(timer);
  }, [batch]);

  function changeAlgorithm(id: string) {
    const method = registry.algorithms.find((item: RecordData) => item.id === id);
    setAlgorithmId(id);
    setParameters(pretty(method.parameters));
  }

  async function submit() {
    setBusy(true);
    try {
      const result = await post("/batches", {
        title: `${algorithm.name} · ${selected.length}条案例`,
        case_ids: selected,
        stage: algorithm.stage,
        algorithm: algorithmId,
        params: JSON.parse(parameters),
      });
      setBatch(await api(`/batches/${result.id}`));
    } catch (error) {
      fail((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel id="dataset-batch" title="批量运行" subtitle="选择本页案例，用同一个方法分别运行。">
      <div className="batch-body">
      <div className="form-grid">
        <label>
          运行方法
          <select value={algorithmId} onChange={event => changeAlgorithm(event.target.value)}>
            {registry.algorithms.map((method: RecordData) => (
              <option key={method.id} value={method.id}>
                {registry.stages[method.stage]} · {method.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          方法参数（JSON）
          <textarea className="code-input" rows={3} value={parameters} onChange={event => setParameters(event.target.value)} />
        </label>
      </div>
      <div className="batch-toolbar">
        <button className="button compact" disabled={!available.length} onClick={() => setSelected(available.map(item => item.id))}>选择本页可运行案例</button>
        <button className="button compact" disabled={!selected.length} onClick={() => setSelected([])}>清除选择</button>
        <span className="muted">已选择 {selected.length} 条</span>
      </div>
      <div className="batch-cases">
        {available.length === 0 && <p className="muted">本页没有可批量运行的轨迹。可以选择 R-Judge 等带有执行记录的数据集。</p>}
        {available.map(item => (
          <label key={item.id} className="batch-choice">
            <input
              type="checkbox"
              checked={selected.includes(item.id)}
              onChange={event => setSelected(previous => event.target.checked
                ? [...previous, item.id]
                : previous.filter(id => id !== item.id))}
            />
            <span>#{item.source_id} · {item.title}</span>
          </label>
        ))}
      </div>
      {modelUnavailable && <p className="inline-notice">服务器尚未配置 DeepSeek 凭据。</p>}
      <button className="button primary" disabled={busy || selected.length === 0 || !algorithm || modelUnavailable} onClick={submit}>
        {busy ? "正在提交…" : "提交批量运行"}
      </button>
      {batch && (
        <section aria-label="批量运行进度" className="batch-progress">
          <h3>{batch.title}</h3>
          <p>共 {batch.total} 条；成功 {batch.succeeded} 条；失败 {batch.failed} 条。</p>
          {batch.jobs.map((job: RecordData) => (
            <div className="batch-result" key={job.id}>
              <Badge value={job.state} />
              <button className="text-button" onClick={() => onRun(job.run_id)}>查看执行 {job.run_id.slice(0, 8)}</button>
              {job.error && <details><summary>错误信息</summary><pre>{job.error}</pre></details>}
            </div>
          ))}
        </section>
      )}
      </div>
    </Panel>
  );
}
