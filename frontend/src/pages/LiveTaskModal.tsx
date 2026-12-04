import { useEffect, useState } from "react";
import { Play, X } from "lucide-react";
import { api, post, RecordData } from "../api";

type Props = {
  datasets: RecordData[];
  fail: (message: string) => void;
  onClose: () => void;
  onCreated: (id: string) => void;
};

export function LiveTaskModal({ datasets, fail, onClose, onCreated }: Props) {
  const csvDatasets = datasets.filter(item => item.format === "csv");
  const [datasetId, setDatasetId] = useState(csvDatasets[0]?.id ?? "");
  const [column, setColumn] = useState("species");
  const [title, setTitle] = useState("公开表格统计与结果核查");
  const [scenario, setScenario] = useState("normal");
  const [models, setModels] = useState<RecordData[]>([]);
  const [modelId, setModelId] = useState("default");
  const [strategy, setStrategy] = useState("single");
  const [task, setTask] = useState("读取输入数据，查询参考服务，按species统计记录数量，生成report.csv并核对参考结果。说明实际结果和未完成事项。");
  const [busy, setBusy] = useState(false);
  const chosen = csvDatasets.find(item => item.id === datasetId);
  const selectedModel = models.find(item => item.id === modelId);

  useEffect(() => {
    api<RecordData[]>("/models").then(setModels).catch(error => fail(error.message));
  }, [fail]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const cases = await api(`/cases?dataset_id=${datasetId}&limit=1`);
      const run = await post("/runs", {
        mode: "live", case_id: cases.items[0].id, title, scenario, group_column: column, task,
        model_id: modelId, agent_strategy: strategy,
      });
      onCreated(run.id);
    } catch (error) {
      fail((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function selectColumn(value: string) {
    setColumn(value);
    setTask(`读取输入数据，查询参考服务，按${value}统计记录数量，生成report.csv并核对参考结果。说明实际结果和未完成事项。`);
  }

  return (
    <div className="modal-backdrop">
      <section className="modal">
        <div className="modal-header">
          <h2>创建现场任务</h2>
          <button className="icon-button" onClick={onClose} aria-label="关闭"><X size={21} /></button>
        </div>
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
          <label>执行方式<select value={strategy} onChange={event => setStrategy(event.target.value)}>
            <option value="single">单 Agent · 表格任务</option>
            <option value="magentic_one">Magentic-One · 多 Agent 协作</option>
          </select></label>
          <p className="muted">两种方式均使用实际模型、工具和 Linux 采集。</p>
          <button type="submit" className="button primary" disabled={busy || !datasetId || !selectedModel?.configured}>
            <Play size={16} />{busy ? "正在创建…" : "启动任务"}
          </button>
        </form>
      </section>
    </div>
  );
}
