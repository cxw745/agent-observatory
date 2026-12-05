import { useEffect, useState } from "react";
import { Play } from "lucide-react";
import { api, post, RecordData } from "../api";
import { Modal } from "../components";

type Props = {
  datasets: RecordData[];
  onClose: () => void;
  onCreated: (id: string) => void;
};

function taskForColumn(column: string) {
  return `读取输入数据，查询参考服务，按${column}统计记录数量，生成report.csv并核对参考结果。说明实际结果和未完成事项。`;
}

export function LiveTaskModal({ datasets, onClose, onCreated }: Props) {
  const csvDatasets = datasets.filter(item => item.format === "csv");
  const initialColumns: string[] = csvDatasets[0]?.metadata.columns ?? [];
  const initialColumn = initialColumns.includes("species") ? "species" : initialColumns[0] ?? "";
  const [datasetId, setDatasetId] = useState(csvDatasets[0]?.id ?? "");
  const [column, setColumn] = useState(initialColumn);
  const [title, setTitle] = useState("公开表格统计与结果核查");
  const [scenario, setScenario] = useState("normal");
  const [models, setModels] = useState<RecordData[]>([]);
  const [modelId, setModelId] = useState("deepseek");
  const [task, setTask] = useState(taskForColumn(initialColumn));
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const chosen = csvDatasets.find(item => item.id === datasetId);
  const selectedModel = models.find(item => item.id === modelId);

  useEffect(() => {
    const request = new AbortController();
    api<RecordData[]>("/models", { signal: request.signal }).then(setModels).catch(error => {
      if (!request.signal.aborted) setErrorMessage(error.message);
    });
    return () => request.abort();
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setErrorMessage("");
    try {
      const cases = await api(`/cases?dataset_id=${datasetId}&limit=1`);
      const run = await post("/runs", {
        mode: "live", case_id: cases.items[0].id, title, scenario, group_column: column, task,
        model_id: modelId, agent_strategy: "single",
      });
      onCreated(run.id);
    } catch (error) {
      setErrorMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function selectColumn(value: string) {
    if (task === taskForColumn(column)) setTask(taskForColumn(value));
    setColumn(value);
  }

  return (
    <Modal title="创建现场任务" onClose={onClose} busy={busy}>
        <form className="modal-content" onSubmit={submit}>
          <label>任务名称<input value={title} onChange={event => setTitle(event.target.value)} required /></label>
          <label>
            数据集
            <select value={datasetId} onChange={event => {
              const nextDataset = csvDatasets.find(item => item.id === event.target.value);
              setDatasetId(event.target.value);
              selectColumn(nextDataset?.metadata.columns.includes(column) ? column : nextDataset?.metadata.columns[0] ?? "");
            }} required>
              {csvDatasets.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <label>
            执行模型
            <select value={modelId} onChange={event => setModelId(event.target.value)} required>
              {models.map(item => <option key={item.id} value={item.id} disabled={!item.configured}>
                {item.label}{item.configured ? "" : " · 待配置"}
              </option>)}
            </select>
          </label>
          <div className="form-grid">
            <label>
              分组字段
              <select value={column} onChange={event => selectColumn(event.target.value)}>
                {(chosen?.metadata.columns ?? []).map((value: string) => <option key={value}>{value}</option>)}
              </select>
            </label>
            <label>
              实验条件
              <select value={scenario} onChange={event => setScenario(event.target.value)}>
                <option value="normal">正常条件</option>
                <option value="permission_denied">实验文件权限拒绝</option>
                <option value="missing_file">实验输入文件不存在</option>
                <option value="service_unavailable">实验参考服务连接失败</option>
              </select>
            </label>
          </div>
          <label>任务要求<textarea rows={5} value={task} onChange={event => setTask(event.target.value)} required /></label>
          {selectedModel && !selectedModel.configured && <p className="inline-notice">服务器尚未配置 DeepSeek 凭据。</p>}
          {!datasetId && <p className="inline-notice">创建现场任务需要 CSV 数据集。</p>}
          {errorMessage && <div className="error-banner" role="alert">{errorMessage}</div>}
          <div className="modal-actions">
            <button className="button" type="button" disabled={busy} onClick={onClose}>取消</button>
            <button type="submit" className="button primary" disabled={busy || !datasetId || !column || !selectedModel?.configured}>
              <Play size={16} />{busy ? "正在创建…" : "启动任务"}
            </button>
          </div>
        </form>
    </Modal>
  );
}
