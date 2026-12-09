import { useState } from "react";

export type CategoryCount = { field: string; value: string; count: number; covered: number };

export function CategoryOverview({ categories, datasetCount, field, value, onSelect }: {
  categories: CategoryCount[];
  datasetCount: number;
  field: string;
  value: string;
  onSelect: (field: string, value: string) => void;
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const fields = new Map<string, CategoryCount[]>();
  for (const category of categories) {
    const items = fields.get(category.field) ?? [];
    items.push(category);
    fields.set(category.field, items);
  }

  function setAll(open: boolean) {
    setExpanded(Object.fromEntries([...fields.keys()].map(name => [name, open])));
  }

  return <details className="native-category-chart" open>
    <summary>分类统计 · {datasetCount.toLocaleString()} 条案例 · {fields.size} 个字段</summary>
    <p>字段数量按案例去重。点击标签筛选，再点一次清除。</p>
    <div className="category-tree-controls">
      <button type="button" className="text-button" onClick={() => setAll(true)}>展开全部字段</button>
      <button type="button" className="text-button" onClick={() => setAll(false)}>收起全部字段</button>
      {value && <button type="button" className="text-button" onClick={() => onSelect(field, "")}>清除标签筛选</button>}
    </div>
    <div className="category-tree">
      {[...fields.entries()].map(([name, items]: [string, CategoryCount[]]) => {
        const open = expanded[name] ?? name === field;
        const largest = Math.max(...items.map(item => item.count));
        return <section key={name} className="category-tree-field">
          <button type="button" className="category-tree-toggle" aria-expanded={open}
            onClick={() => setExpanded(previous => ({ ...previous, [name]: !open }))}>
            <strong>{name}</strong>
            <small>{items[0].covered.toLocaleString()} 条案例 · {items.length} 个标签</small>
          </button>
          {open && <div className="native-category-bars" role="group" aria-label={`${name} 标签分布`}>
            {items.map(item => {
              const selected = field === name && value === item.value;
              return <button type="button" key={item.value} aria-pressed={selected}
                onClick={() => onSelect(name, selected ? "" : item.value)}>
                <span className="native-bar-label">{item.value}</span>
                <span className="native-bar-track" aria-hidden="true"><span style={{ width: `${100 * item.count / largest}%` }} /></span>
                <strong>{item.count.toLocaleString()}</strong>
              </button>;
            })}
          </div>}
        </section>;
      })}
    </div>
  </details>;
}
