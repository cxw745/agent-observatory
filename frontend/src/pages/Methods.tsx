import { Boxes } from "lucide-react";
import { RecordData } from "../api";
import { Panel } from "../components";

export function Methods({ registry }: { registry: RecordData }) {
  return (
    <>
      <div className="section-intro">
        <div>
          <span className="eyebrow">METHOD REGISTRY</span>
          <h1>方法与开源来源</h1>
          <p>方法按环节登记，版本、参数和数据输入在运行记录中保留。</p>
        </div>
      </div>
      {Object.entries(registry.stages).map(([id, name]) => (
        <Panel key={id} title={String(name)}>
          <div className="method-grid">
            {registry.algorithms.filter((method: RecordData) => method.stage === id).map((method: RecordData) => (
              <article className="method-card" key={method.id}>
                <span className="method-icon"><Boxes size={20} /></span>
                <h3>{method.name}</h3>
                <p>{method.description}</p>
                <dl className="metadata">
                  <dt>版本</dt><dd>{method.version}</dd>
                  <dt>模型调用</dt><dd>{method.needs_model ? "需要" : "无需模型"}</dd>
                  <dt>来源</dt>
                  <dd>{method.source.startsWith("http")
                    ? <a href={method.source} target="_blank" rel="noreferrer">开源仓库或文档</a>
                    : method.source}</dd>
                </dl>
                <code>{method.id}</code>
              </article>
            ))}
          </div>
        </Panel>
      ))}
    </>
  );
}
