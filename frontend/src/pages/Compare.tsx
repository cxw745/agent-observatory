import { useEffect, useState } from "react";
import { GitCompareArrows, Play } from "lucide-react";
import { api, post, RecordData } from "../api";
import { Badge, Empty, JsonView, Panel, RunPicker } from "../components";

type Props = {
  runs: RecordData[];
  modelConfigured: boolean;
  selected: string;
  setSelected: (id: string) => void;
  tick: number;
  fail: (message: string) => void;
};

const stages = {
  diagnose: "故障归因与定位", risk: "风险与异常检测", prepare: "数据整理与筛选",
  associate: "跨层关联", retrieve: "证据检索", respond: "响应处置",
};

export function Compare({ runs, modelConfigured, selected, setSelected, tick, fail }: Props) {
  const [comparison, setComparison] = useState<{ runId: string; results: RecordData[] } | null>(null);
  const [stage, setStage] = useState("diagnose");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!selected) return;
    const request = new AbortController();
    api<RecordData[]>(`/runs/${selected}/comparison`, { signal: request.signal }).then(results => {
      if (!request.signal.aborted) setComparison({ runId: selected, results });
    }).catch(error => {
      if (!request.signal.aborted) fail(error.message);
    });
    return () => request.abort();
  }, [selected, tick]);

  async function compare() {
    setBusy(true);
    try {
      for (const algorithm of ["who_all", "agentrx"]) {
        await post(`/runs/${selected}/stages`, { stage: "diagnose", algorithm, params: {} });
      }
    } catch (error) {
      fail((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const filtered = comparison?.runId === selected ? comparison.results.filter(item => item.stage === stage) : [];
  return (
    <>
      <div className="section-intro">
        <div>
          <h1>算法结果比较</h1>
          <p>在同一次执行中比较方法的定位结果、耗时和模型用量。</p>
        </div>
        <button className="button primary" onClick={compare} disabled={!selected || busy || !modelConfigured}
          title={modelConfigured ? undefined : "服务器尚未配置 DeepSeek 凭据"}>
          <Play size={16} />运行两项诊断基线
        </button>
      </div>
      <RunPicker runs={runs} selected={selected} onSelect={setSelected} />
      <Panel title="运行对照" actions={
        <select aria-label="处理环节" value={stage} onChange={event => setStage(event.target.value)}>
          {Object.entries(stages).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      }>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>方法与运行编号</th><th>状态</th><th>输入事件</th><th>关键步骤</th><th>责任组件</th>
                <th>耗时</th><th>模型调用</th><th>Token</th><th>定位评价</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(item => (
                <tr key={item.id}>
                  <td><strong>{item.algorithm}</strong><small>{item.id.slice(0, 12)}</small></td>
                  <td><Badge value={item.state} /></td>
                  <td>{item.input_event_ids.length}</td>
                  <td>{item.output?.critical_step ?? "—"}</td>
                  <td>{item.output?.component ?? "—"}</td>
                  <td>{item.elapsed_seconds === null ? "—" : `${item.elapsed_seconds.toFixed(2)}s`}</td>
                  <td>{item.model_calls}</td>
                  <td>{item.total_tokens?.toLocaleString() ?? "未取得"}</td>
                  <td>{item.output?.evaluation?.step_correct === undefined
                    ? "未提供定位标签"
                    : item.output.evaluation.step_correct ? "准确" : "未命中"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {filtered.length === 0 && <Empty><GitCompareArrows size={28} />
          <p>{!selected ? "请选择要比较的执行。" : comparison?.runId !== selected ? "正在读取运行结果…" : "当前执行尚无该环节的运行结果。"}</p>
        </Empty>}
      </Panel>
      <div className="comparison-grid">
        {filtered.map(item => (
          <Panel
            key={item.id} title={item.algorithm}
            subtitle={`${item.input_event_ids.length}条输入事件 · ${item.id.slice(0, 12)}`}
            actions={<Badge value={item.state} />}
          >
            {item.error ? <pre className="error-pre">{item.error}</pre> : item.output ? (
              <>
                <div className="comparison-key"><span>关键步骤</span><strong>{item.output.critical_step ?? "未提供"}</strong></div>
                <p className="preserve-lines">{item.output.cause ?? item.output.explanation ?? "此方法返回结构化结果。"}</p>
                <details><summary>完整结果与评价</summary><JsonView value={item.output} /></details>
              </>
            ) : <Empty>等待后台执行</Empty>}
          </Panel>
        ))}
      </div>
    </>
  );
}
