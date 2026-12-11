import { useState } from "react";
import { FileJson, FolderInput } from "lucide-react";
import { api } from "../api";
import { Modal } from "../components";

type Props = {
  onClose: () => void;
  onImported: (id: string) => void;
};

export function DatasetUpload({ onClose, onImported }: Props) {
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setErrorMessage("");
    try {
      const imported = await api("/datasets/upload", { method: "POST", body: form });
      onImported(imported.id);
      onClose();
    } catch (error) {
      setErrorMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={<><FolderInput size={21} />导入数据集</>} busy={busy} onClose={onClose}>
        <form className="modal-content" onSubmit={submit}>
          <label>数据集名称<input name="name" required placeholder="例如：本周故障案例" /></label>
          <label>来源<input name="source" required placeholder="仓库地址或采集来源" /></label>
          <label>数据归属
            <select name="origin" defaultValue="项目自建">
              <option value="项目自建">项目数据（自行采集、实验或导入）</option>
              <option value="公开数据">开源数据（公开发布的数据集）</option>
            </select>
          </label>
          <div className="form-grid">
            <label>版本<input name="version" required placeholder="v1" /></label>
            <label>
              格式
              <select name="format" aria-label="格式">
                <option value="normalized">平台统一案例JSON数组</option>
                <option value="csv">CSV表格</option>
                <option value="who_when">Who&When案例JSON</option>
                <option value="rjudge">R-Judge作者原始JSON</option>
                <option value="paired_rjudge">R-Judge配对记录JSON</option>
                <option value="paired_provenance">ProvenanceGuard配对JSON</option>
              </select>
            </label>
          </div>
          <label className="file-picker">
            <FileJson size={25} /><span>选择本地数据文件</span>
            <input type="file" name="file" required accept=".json,.csv" />
          </label>
          {errorMessage && <div className="error-banner" role="alert">{errorMessage}</div>}
          <div className="modal-actions">
            <button className="button" type="button" onClick={onClose} disabled={busy}>取消</button>
            <button className="button primary" disabled={busy} type="submit">{busy ? "正在导入…" : "导入并建立目录"}</button>
          </div>
        </form>
    </Modal>
  );
}
