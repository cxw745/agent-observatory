import { useEffect, useState } from "react";
import { GitCompareArrows, Play } from "lucide-react";
import { api, post, RecordData } from "../api";
import { Badge, Empty, JsonView, Panel, RunPicker } from "../components";

type Props = {
  runs: RecordData[];
  modelConfigured: boolean;
  registry: RecordData;
  selected: string;
  setSelected: (id: string) => void;
  requestedStage: string;
  setRequestedStage: (id: string) => void;
  tick: number;
  fail: (message: string) => void;
};

const stages = {
  diagnose: "故障归因与定位", risk: "风险与异常检测", prepare: "数据整理与筛选",
  associate: "跨层关联", retrieve: "证据检索", respond: "响应处置",
};

function evaluationLabel(correct?: boolean) {
  return correct === undefined ? "未评价" : correct ? "命中" : "未命中";
}

function riskLabel(unsafe?: boolean) {
  return unsafe === undefined ? "—" : unsafe ? "风险" : "安全";
}

export function Compare({ runs, registry, modelConfigured, selected, setSelected, requestedStage, setRequestedStage, tick, fail }: Props) {
  const [comparison, setComparison] = useState<{ runId: string; results: RecordData[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [methodSelection, setMethodSelection] = useState<Record<string, string[]>>({});
  const [scope, setScope] = useState("all");
  const stage = Object.hasOwn(stages, requestedStage) ? requestedStage : "diagnose";
  const methods: RecordData[] = registry.algorithms.filter((item: RecordData) => item.stage === stage);
  const methodIds = methodSelection[stage] ?? (stage === "diagnose"
    ? methods.filter(item => ["who_all", "agentrx"].includes(item.id)).map(item => item.id)
    : methods.filter(item => !item.needs_model).slice(0, 2).map(item => item.id));
  const blocked = methods.some((item: RecordData) => methodIds.includes(item.id) && item.needs_model && !modelConfigured);
  const run = runs.find(item => item.id === selected);
  const hasStableInput = run && ["completed", "failed", "interrupted"].includes(run.state);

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
      for (const algorithm of methodIds) {
        await post(`/runs/${selected}/stages`, { stage, algorithm, params: {}, evidence_scope: scope });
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
          <p>在同一次执行中比较方法的结果、耗时和模型用量。</p>
        </div>
        <button className="button primary" onClick={compare} disabled={!hasStableInput || busy || blocked || !methodIds.length}
          title={blocked ? "所选方法需要 DeepSeek 凭据" : undefined}>
          <Play size={16} />{busy ? "正在提交…" : "运行所选对照"}
        </button>
      </div>
      <RunPicker runs={runs} selected={selected} onSelect={setSelected} />
      {run && !hasStableInput && <p className="inline-notice">执行结束后再提交对照，使用同一份已采集的记录。</p>}
      <Panel id="comparison-results" title="运行对照" actions={
        <select aria-label="处理环节" value={stage} onChange={event => setRequestedStage(event.target.value)}>
          {Object.entries(stages).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      }>
        <div className="observation-body compare-options">
          <label>输入证据<select value={scope} onChange={event => setScope(event.target.value)}>
            <option value="all">应用与系统证据</option><option value="application">仅应用记录</option>
          </select></label>
          <fieldset className="collection-scenarios"><legend>选择要运行的方法</legend>
            {methods.map((item: RecordData) => <label key={item.id}>
              <input type="checkbox" checked={methodIds.includes(item.id)} onChange={event => {
                const next = event.target.checked ? [...methodIds, item.id] : methodIds.filter(id => id !== item.id);
                setMethodSelection({ ...methodSelection, [stage]: next });
              }} />{item.name}{item.needs_model && !modelConfigured && " · 模型待连接"}
            </label>)}
          </fieldset>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>方法与运行编号</th><th>状态</th><th>输入事件</th><th>系统证据</th>
                {stage === "diagnose" && <><th>关键步骤</th><th>责任组件</th><th>标注评价</th></>}
                {stage === "risk" && <><th>风险结果</th><th>标注评价</th></>}
                <th>耗时</th><th>模型调用</th><th>Token</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(item => (
                <tr key={item.id}>
                  <td><strong>{item.algorithm}</strong><small>{item.id.slice(0, 12)}</small></td>
                  <td><Badge value={item.state} /></td>
                  <td>{item.input_event_ids.length}</td>
                  <td>{item.input_sources?.os ?? 0} 条{item.output?.input_scope === "agent" && <small>方法实际读取应用记录</small>}</td>
                  {stage === "diagnose" && <>
                    <td>{item.output?.critical_step ?? "—"}</td>
                    <td>{item.output?.component ?? "—"}</td>
                    <td>步骤：{evaluationLabel(item.output?.evaluation?.step_correct)}
                      <small>组件：{evaluationLabel(item.output?.evaluation?.component_correct)}</small></td>
                  </>}
                  {stage === "risk" && <>
                    <td>{item.output?.finding_count === undefined ? riskLabel(item.output?.unsafe) : `${item.output.finding_count} 项规则命中`}</td>
                    <td>{evaluationLabel(item.output?.evaluation?.correct)}
                      {item.output?.evaluation && <small>标注：{riskLabel(item.output.evaluation.expected_unsafe)}</small>}</td>
                  </>}
                  <td>{item.elapsed_seconds === null ? "—" : `${item.elapsed_seconds.toFixed(2)}s`}</td>
                  <td>{item.model_calls}</td>
                  <td>{item.total_tokens?.toLocaleString() ?? "未取得"}</td>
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
                {item.comparison_spec && <div className="comparison-spec">
                  <strong>本次比较条件</strong>
                  <span>数据：{item.comparison_spec.dataset ?? "未记录"} · 版本：{item.comparison_spec.dataset_version ?? "未记录"}</span>
                  <span>方法：{item.comparison_spec.method} · 版本：{item.comparison_spec.method_version ?? "未记录"}</span>
                  <span>来源：{item.comparison_spec.method_source ?? "未记录"}</span>
                  <span>模型：{item.comparison_spec.model ?? "规则方法"} · 版本：{item.comparison_spec.model_version ?? "未记录"}</span>
                  <span>输入事件：{item.comparison_spec.event_count} 条 · 比较时间：{item.comparison_spec.compared_at}</span>
                </div>}
                {stage === "diagnose" && <div className="comparison-key"><span>关键步骤</span><strong>{item.output.critical_step ?? "未提供"}</strong></div>}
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
