import { useState } from "react";
import { FileJson, FolderInput, X } from "lucide-react";
import { api } from "../api";

type Props = {
  onClose: () => void;
  onImported: () => void;
  fail: (message: string) => void;
};

export function DatasetUpload({ onClose, onImported, fail }: Props) {
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    try {
      await api("/datasets/upload", { method: "POST", body: form });
      onImported();
      onClose();
    } catch (error) {
      fail((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop">
      <section className="modal">
        <div className="modal-header">
          <h2><FolderInput size={21} />导入数据集</h2>
          <button className="icon-button" onClick={onClose} aria-label="关闭"><X size={21} /></button>
        </div>
        <form className="modal-content" onSubmit={submit}>
          <label>数据集名称<input name="name" required placeholder="例如：本周故障案例" /></label>
          <label>来源<input name="source" required placeholder="仓库地址或采集来源" /></label>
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
          <p className="muted">原始文件保留，人工标签和后续算法输出分别保存。</p>
          <button className="button primary" disabled={busy} type="submit">{busy ? "正在导入…" : "导入并建立目录"}</button>
        </form>
      </section>
    </div>
  );
}
