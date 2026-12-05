import { useEffect, useRef, useState } from "react";
import { Play, Plus, X } from "lucide-react";
import { api, post, RecordData } from "../api";
import { Modal } from "../components";

type CaptureInput = { case_id: string; group_column: string; name: string };
type Props = {
  datasets: RecordData[];
  onClose: () => void;
  onCreated: (id: string) => void;
  onBatch: (id: string) => void;
};

function taskForColumn(column: string) {
  return `读取输入数据，按 ${column} 统计记录，生成报告并核对结果。说明实际结果和未完成事项。`;
}

export function LiveTaskModal({ datasets, onClose, onCreated, onBatch }: Props) {
  const csvDatasets = datasets.filter(item => item.format === "csv");
  const [datasetSelection, setDatasetId] = useState("");
  const [columnSelection, setColumn] = useState("");
  const [title, setTitle] = useState("表格统计与证据采集");
  const [scenario, setScenario] = useState("normal");
  const [mode, setMode] = useState("workflow");
  const [batch, setBatch] = useState(false);
  const [models, setModels] = useState<RecordData[]>([]);
  const [options, setOptions] = useState<RecordData | null>(null);
  const [customTask, setTask] = useState<string | null>(null);
  const [steps, setSteps] = useState(["count", "verify"]);
  const [newStep, setNewStep] = useState("inspect");
  const [items, setItems] = useState<CaptureInput[]>([]);
  const [scenarios, setScenarios] = useState(["normal", "missing_file", "policy_denied"]);
  const [repetitions, setRepetitions] = useState(1);
  const [autoArchive, setAutoArchive] = useState(true);
  const [version, setVersion] = useState("cross-layer-v1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [custom, setCustom] = useState(false);
  const [provider, setProvider] = useState("openai");
  const [modelName, setModelName] = useState("");
  const taskCredential = useRef<HTMLInputElement>(null);
  const chosen = csvDatasets.find(item => item.id === datasetSelection) ?? csvDatasets[0];
  const datasetId = chosen?.id ?? "";
  const columns: string[] = chosen?.metadata.columns ?? [];
  const column = columns.includes(columnSelection) ? columnSelection : columns.includes("species") ? "species" : columns[0] ?? "";
  const task = customTask ?? taskForColumn(column);
  const selectedModel = models[0];
  const total = items.length * scenarios.length * repetitions;

  useEffect(() => {
    const request = new AbortController();
    const options = { signal: request.signal };
    Promise.all([api<RecordData[]>("/models", options), api("/collection/options", options)]).then(([models, collection]) => {
      setModels(models);
      setOptions(collection);
    }).catch(reason => {
      if (!request.signal.aborted) setError(reason.message);
    });
    return () => request.abort();
  }, []);

  async function resolveInput(): Promise<CaptureInput> {
    const cases = await api(`/cases?dataset_id=${encodeURIComponent(datasetId)}&limit=1`);
    return { case_id: cases.items[0].id, group_column: column, name: chosen!.name };
  }

  async function addInput() {
    setBusy(true);
    setError("");
    try {
      const input = await resolveInput();
      if (!items.some(item => item.case_id === input.case_id && item.group_column === input.group_column)) {
        setItems([...items, input]);
      }
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (batch) {
        const inputs = items.map(({ case_id, group_column }) => ({ case_id, group_column }));
        const result = await post("/collection/batches", { title, inputs, scenarios, repetitions, steps, version, execution_mode: mode });
        onBatch(result.id);
      } else {
        const input = await resolveInput();
        const customModel = mode === "agent" && custom
          ? { provider, model: modelName, api_key: taskCredential.current!.value } : null;
        if (taskCredential.current) taskCredential.current.value = "";
        const run = await post("/runs", { mode: "live", execution_mode: mode, model_id: "deepseek",
          steps, title, scenario, task, case_id: input.case_id, group_column: column, custom_model: customModel,
          archive_version: autoArchive ? version : null });
        onCreated(run.id);
      }
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="创建现场采集" onClose={onClose} busy={busy} wide>
      <form className="modal-content collection-form" onSubmit={submit}>
        <div className="button-group" aria-label="采集数量">
          <button className={`button compact ${!batch ? "primary" : ""}`} type="button" aria-pressed={!batch} onClick={() => setBatch(false)}>单次采集</button>
          <button className={`button compact ${batch ? "primary" : ""}`} type="button" aria-pressed={batch} onClick={() => setBatch(true)}>批量采集</button>
        </div>
        <label>任务名称<input value={title} onChange={event => setTitle(event.target.value)} required maxLength={100} /></label>
        <div className="form-grid">
          <label>执行方式<select value={mode} onChange={event => setMode(event.target.value)}>
            <option value="workflow">手动选择步骤 · 无模型调用</option><option value="agent">DeepSeek Agent · 模型选择工具</option>
          </select></label>
          {!batch && <label>实验条件<select value={scenario} onChange={event => setScenario(event.target.value)}>
            {options && Object.entries(options.scenarios).map(([id, item]) => <option key={id} value={id}>{(item as RecordData).label}</option>)}
          </select></label>}
        </div>
        {!batch && options && <small>{options.scenarios[scenario].purpose}</small>}
        {!batch && mode === "agent" && <div className="collection-config">
          <div className="button-group" aria-label="模型凭据">
            <button type="button" className={`button compact ${!custom ? "primary" : ""}`} onClick={() => setCustom(false)}>默认模型</button>
            <button type="button" className={`button compact ${custom ? "primary" : ""}`} onClick={() => setCustom(true)}>自填 API</button>
          </div>
          {custom ? <>
            <div className="form-grid">
              <label>服务商<select value={provider} onChange={event => setProvider(event.target.value)}>
                {options && Object.entries(options.providers).map(([id, label]) => <option key={id} value={id}>{String(label)}</option>)}
              </select></label>
              <label>模型名称<input value={modelName} onChange={event => setModelName(event.target.value)} required maxLength={150} /></label>
            </div>
            <label>本次任务的 API Key<input ref={taskCredential} type="password" autoComplete="off" required /></label>
            <small>模型需要支持工具调用。这份凭据仅用于当前任务。</small>
          </> : <>
          <label>执行模型<select aria-label="执行模型" defaultValue="deepseek">
            {models.map(model => <option key={model.id} value={model.id}>{model.label} · {model.configured ? model.name : "待连接"}</option>)}
          </select></label>
          {selectedModel && !selectedModel.configured && <small>服务器的默认模型待管理员配置。单次任务可以选择自填 API。</small>}
          </>}
        </div>}
        <div className="form-grid collection-inputs">
          <label>输入数据<select value={datasetId} onChange={event => setDatasetId(event.target.value)}>
            {csvDatasets.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>
          <label>分组字段<select value={column} onChange={event => setColumn(event.target.value)}>
            {columns.map(value => <option key={value}>{value}</option>)}
          </select></label>
        </div>
        {chosen?.source === "https://archive.ics.uci.edu/dataset/53/iris" && <small>UCI Iris 是 150 条鸢尾花测量记录，可按品种分组，用来核对工具和采集流程。</small>}
        {batch && <div className="collection-config">
          {mode === "agent" && <small>批量模型任务使用默认 DeepSeek。每条任务单独记录调用次数和 Token。</small>}
          <button type="button" className="button compact" disabled={busy || !datasetId || !column} onClick={addInput}>
            <Plus size={15} />加入本批输入
          </button>
          <ul className="collection-steps">{items.map(item => <li key={`${item.case_id}:${item.group_column}`}>
            <span>{item.name} · {item.group_column}</span>
            <button type="button" className="icon-button" aria-label={`移除输入 ${item.group_column}`} onClick={() => setItems(items.filter(value => value !== item))}><X size={14} /></button>
          </li>)}</ul>
          <fieldset className="collection-scenarios"><legend>实验条件</legend>
            {options && Object.entries(options.scenarios).map(([id, item]) => <label key={id}>
              <input type="checkbox" checked={scenarios.includes(id)} onChange={event => setScenarios(event.target.checked
                ? [...scenarios, id] : scenarios.filter(value => value !== id))} />{(item as RecordData).label}
            </label>)}
          </fieldset>
          <label>每种组合重复次数<input type="number" min={1} max={300} value={repetitions} onChange={event => setRepetitions(Number(event.target.value))} /></label>
          <p className="collection-status">{items.length} 种输入字段组合 × {scenarios.length} 种条件 × {repetitions} 次 = {total} 次实际执行</p>
        </div>}
        {mode === "workflow" && options && <div className="collection-config">
          <strong>工具执行顺序</strong>
          <ol className="collection-steps">{steps.map((step, index) => <li key={`${step}-${index}`}>
            <span>{index + 1}. {options.tools[step]}</span>
            <button type="button" className="icon-button" aria-label={`移除步骤 ${index + 1}`} onClick={() => setSteps(steps.filter((_, position) => position !== index))}><X size={14} /></button>
          </li>)}</ol>
          <div className="button-group"><select aria-label="选择要添加的工具" value={newStep} onChange={event => setNewStep(event.target.value)}>
            {Object.entries(options.tools).map(([id, label]) => <option key={id} value={id}>{String(label)}</option>)}
          </select><button type="button" className="button compact" disabled={steps.length >= 8} onClick={() => setSteps([...steps, newStep])}>添加步骤</button></div>
        </div>}
        {!batch && mode === "agent" && <label>任务要求<textarea rows={4} value={task} onChange={event => setTask(event.target.value)} required /></label>}
        {!batch && <label className="collection-checkbox"><input type="checkbox" checked={autoArchive} onChange={event => setAutoArchive(event.target.checked)} />执行结束后自动归档</label>}
        {(batch || autoArchive) && <label>归档数据集版本<input value={version} onChange={event => setVersion(event.target.value)} required maxLength={80} /></label>}
        {error && <div className="error-banner" role="alert">{error}</div>}
        <div className="modal-actions">
          <button className="button" type="button" disabled={busy} onClick={onClose}>取消</button>
          <button type="submit" className="button primary" disabled={busy || !options || (batch
            ? total < 1 || total > options.max_batch_size || (mode === "agent" ? !selectedModel?.configured : !steps.length)
            : !datasetId || !column || (mode === "agent" ? !custom && !selectedModel?.configured : !steps.length))}>
            <Play size={16} />{busy ? "正在提交…" : batch ? "启动批量采集" : "启动现场采集"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
