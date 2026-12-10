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
  const [granularity, setGranularity] = useState("coarse");
  const fields = new Map<string, CategoryCount[]>();
  for (const category of categories) {
    const items = fields.get(category.field) ?? [];
    items.push(category);
    fields.set(category.field, items);
  }

  function setAll(open: boolean) {
    setExpanded(Object.fromEntries([...fields.keys()].map(name => [name, open])));
  }

  return <div className="category-chart-panels">
    <details className="native-category-chart" open>
    <summary>分类统计 · {datasetCount.toLocaleString()} 条案例 · {fields.size} 个字段</summary>
    <div className="category-tree-controls" role="group" aria-label="饼图粒度">
      <button className="button compact" aria-pressed={granularity === "coarse"} onClick={() => { setGranularity("coarse"); setPieField(""); }}>粗粒度</button>
      <button className="button compact" aria-pressed={granularity === "fine"} onClick={() => { setGranularity("fine"); setPieField(""); }}>细粒度</button>
    </div>
    <CategoryPie categories={granularity === "fine" ? categories : pieField ? fields.get(pieField)! : [...fields].map(([name, items]) => ({
      field: name, value: name, count: items[0].covered, covered: items[0].covered,
    }))} name={granularity === "fine" ? "全部原生标签" : pieField || "分类字段总览"} selected={value} selectedField={field}
      labelView={granularity === "fine" || Boolean(pieField)}
      onBack={pieField ? () => setPieField("") : undefined}
      onSelect={item => {
        if (!pieField && granularity === "coarse") {
          setPieField(item.field);
          setExpanded(previous => ({ ...previous, [item.field]: true }));
        } else onSelect(item.field, value === item.value && field === item.field ? "" : item.value);
      }} />
    </details>
    <details className="native-category-chart" open>
    <summary>分类柱状图 · {fields.size} 个字段</summary>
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
  </details></div>;
}

const pieColors = ["#356e8b", "#238574", "#8375ac", "#b58c51", "#568fa2", "#ac6c7c", "#74884e", "#6c83b1", "#aa7857", "#877d69", "#457b79", "#917c9b"];

function CategoryPie({ categories, name, selected, selectedField, labelView, onSelect, onBack }: {
  categories: CategoryCount[];
  name: string;
  selected: string;
  selectedField: string;
  labelView: boolean;
  onSelect: (item: CategoryCount) => void;
  onBack?: () => void;
}) {
  const [hovered, setHovered] = useState("");
  const [enlarged, setEnlarged] = useState(false);
  const total = categories.reduce((sum, item) => sum + item.count, 0);
  const focused = categories.find(item => `${item.field}:${item.value}` === hovered)
    ?? categories.find(item => item.field === selectedField && item.value === selected);
  let offset = 0;
  return <section className={`category-pie${enlarged ? " enlarged" : ""}`} aria-label="分类环形图">
    <header><strong>{name}</strong><div className="button-group">
      <button className="button compact" aria-expanded={enlarged} onClick={() => setEnlarged(!enlarged)}>{enlarged ? "收起大图" : "展开大图"}</button>
      {onBack && <button className="text-button" onClick={onBack}>返回分类总览</button>}
    </div></header>
    <p>{labelView ? "比例分母为已展示标签的计数合计，多标签案例可计入多项。" : "比例分母为各字段覆盖案例数的合计。同一案例可覆盖多个字段。"}</p>
    <div className="category-pie-layout">
      <svg viewBox="0 0 240 240" role="group" aria-label={`${name} 扇区`}>
        {categories.map((item, index) => {
          const fraction = item.count / total;
          const start = offset;
          offset += fraction;
          const key = `${item.field}:${item.value}`;
          const angle = (start + fraction / 2) * Math.PI * 2 - Math.PI / 2;
          const active = hovered === key || selectedField === item.field && selected === item.value;
          return <g key={key} className="pie-segment" data-active={active}
            onMouseEnter={() => setHovered(key)}>
          <circle cx="120" cy="120" r="82" fill="none" stroke={pieColors[index % pieColors.length]}
            strokeWidth={active ? 38 : 30} pathLength="100" strokeDasharray={`${fraction * 100} ${100 - fraction * 100}`}
            strokeDashoffset={-start * 100} transform="rotate(-90 120 120)" role="button" tabIndex={0}
            aria-label={`${item.field} ${item.value} ${item.count} ${(fraction * 100).toFixed(1)}%`} aria-pressed={selectedField === item.field && selected === item.value}
            onFocus={() => setHovered(key)}
            onClick={() => onSelect(item)} onKeyDown={event => {
              if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect(item); }
            }}><title>{item.field} / {item.value} · {item.count} · {(fraction * 100).toFixed(1)}%</title></circle>
          <text className="pie-percent" data-small={fraction < .035} x={120 + Math.cos(angle) * 82}
            y={120 + Math.sin(angle) * 82} textAnchor="middle" dominantBaseline="central">{(fraction * 100).toFixed(1)}%</text>
          </g>;
        })}
        <text x="120" y="116" textAnchor="middle">{categories.length} {labelView ? "个标签" : "个字段"}</text>
        <text x="120" y="140" textAnchor="middle" className="pie-total">计数 {total.toLocaleString()}</text>
      </svg>
      <div className="category-pie-sidebar">
        <aside className="pie-focus-card" aria-label="当前标签详情" aria-live="polite">
          {focused ? <>
            <small>{focused.field}</small><strong className="pie-focus-name">{focused.value}</strong>
            <dl><div><dt>标签比例</dt><dd>{(100 * focused.count / total).toFixed(1)}%</dd></div>
              <div><dt>案例数量</dt><dd>{focused.count.toLocaleString()}</dd></div></dl>
            <button className="button compact" onClick={() => onSelect(focused)}>{labelView ? "查看对应案例" : "查看标签分布"}</button>
          </> : <p>悬浮或选择一个扇区，在这里查看完整标签和比例。</p>}
        </aside>
      <div className="category-pie-legend" role="group" aria-label="饼图分类列表">
        {categories.map((item, index) => <button key={`${item.field}:${item.value}`} type="button" aria-pressed={selectedField === item.field && selected === item.value}
          onMouseEnter={() => setHovered(`${item.field}:${item.value}`)} onFocus={() => setHovered(`${item.field}:${item.value}`)}
          onClick={() => onSelect(item)}><i style={{ background: pieColors[index % pieColors.length] }} aria-hidden="true" />
          <span>{item.value}{labelView && <span className="pie-field-name">{item.field}</span>}</span><strong>{item.count.toLocaleString()}</strong><small>{(100 * item.count / total).toFixed(1)}%</small>
        </button>)}
      </div>
      </div>
    </div>
  </section>;
}
