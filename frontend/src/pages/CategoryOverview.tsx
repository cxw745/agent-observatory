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
  const [pieField, setPieField] = useState("");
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
    <CategoryPie categories={pieField ? fields.get(pieField)! : [...fields].map(([name, items]) => ({
      field: name, value: name, count: items[0].covered, covered: items[0].covered,
    }))} name={pieField || "分类字段总览"} selected={pieField === field ? value : ""}
      onBack={pieField ? () => setPieField("") : undefined}
      onSelect={item => {
        if (!pieField) {
          setPieField(item.field);
          setExpanded(previous => ({ ...previous, [item.field]: true }));
        } else onSelect(pieField, value === item.value && field === pieField ? "" : item.value);
      }} />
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

const pieColors = ["#356e8b", "#238574", "#8375ac", "#b58c51", "#568fa2", "#ac6c7c", "#74884e", "#6c83b1", "#aa7857", "#877d69", "#457b79", "#917c9b"];

function CategoryPie({ categories, name, selected, onSelect, onBack }: {
  categories: CategoryCount[];
  name: string;
  selected: string;
  onSelect: (item: CategoryCount) => void;
  onBack?: () => void;
}) {
  const total = categories.reduce((sum, item) => sum + item.count, 0);
  let offset = 0;
  return <section className="category-pie" aria-label="分类环形图">
    <header><strong>{name}</strong>{onBack && <button className="text-button" onClick={onBack}>返回分类总览</button>}</header>
    <p>{onBack ? "比例分母为当前字段的标签计数合计，多标签案例可计入多项。" : "比例分母为各字段覆盖案例数的合计。同一案例可覆盖多个字段。"}</p>
    <div className="category-pie-layout">
      <svg viewBox="0 0 240 240" role="group" aria-label={`${name} 扇区`}>
        {categories.map((item, index) => {
          const fraction = item.count / total;
          const start = offset;
          offset += fraction;
          return <circle key={item.value} cx="120" cy="120" r="82" fill="none" stroke={pieColors[index % pieColors.length]}
            strokeWidth={selected === item.value ? 38 : 30} pathLength="100" strokeDasharray={`${fraction * 100} ${100 - fraction * 100}`}
            strokeDashoffset={-start * 100} transform="rotate(-90 120 120)" role="button" tabIndex={0}
            aria-label={`${item.value} ${item.count} ${(fraction * 100).toFixed(1)}%`} aria-pressed={selected === item.value}
            onClick={() => onSelect(item)} onKeyDown={event => {
              if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect(item); }
            }}><title>{item.value} · {item.count} · {(fraction * 100).toFixed(1)}%</title></circle>;
        })}
        <text x="120" y="116" textAnchor="middle">{categories.length} {onBack ? "个标签" : "个字段"}</text>
        <text x="120" y="140" textAnchor="middle" className="pie-total">计数 {total.toLocaleString()}</text>
      </svg>
      <div className="category-pie-legend" role="group" aria-label="饼图分类列表">
        {categories.map((item, index) => <button key={item.value} type="button" aria-pressed={selected === item.value}
          onClick={() => onSelect(item)}><i style={{ background: pieColors[index % pieColors.length] }} aria-hidden="true" />
          <span>{item.value}</span><strong>{item.count.toLocaleString()}</strong><small>{(100 * item.count / total).toFixed(1)}%</small>
        </button>)}
      </div>
    </div>
  </section>;
}
