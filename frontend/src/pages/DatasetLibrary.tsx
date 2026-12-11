import { useId, useState } from "react";
import { ChevronDown, Database, Layers3, Search } from "lucide-react";
import { RecordData } from "../api";
import { Empty, Panel } from "../components";
import "./dataset-library.css";

type SortOrder = "name-asc" | "name-desc" | "date-desc" | "date-asc";
type DatasetGroup = { name: string; entries: RecordData[] };
type Props = {
  datasets: RecordData[];
  dataset: string;
  domain: string;
  search: string;
  origin: "open" | "project";
  onOrigin: (origin: "open" | "project") => void;
  onSelect: (id: string) => void;
  onDomain: (domain: string) => void;
  onSearch: (search: string) => void;
  onClear: () => void;
};

export function datasetOrigin(item: RecordData): "open" | "project" {
  const origin = item.metadata.origin;
  return item.source === "agent-observatory/live" || item.version.startsWith("browser-") || item.source.includes("/browser-validation")
    || ["项目自建", "实际执行与系统采集", "既有真实实验配对文件", "本地导入"].includes(String(origin))
    ? "project" : "open";
}

const byName = new Intl.Collator("zh-CN", { numeric: true, sensitivity: "base" });
const dateLabel = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeZone: "Asia/Shanghai" });

function datasetFamily(item: RecordData): string {
  return item.metadata.dataset_family ?? item.name.split(" · ")[0];
}

function groupDatasets(datasets: RecordData[], domain: string): DatasetGroup[] {
  const groups = new Map<string, DatasetGroup>();
  for (const item of datasets) {
    if (domain && item.audit_domain !== domain && !item.case_domains?.includes(domain)) continue;
    const name = datasetFamily(item);
    const group = groups.get(name) ?? { name, entries: [] };
    group.entries.push(item);
    groups.set(name, group);
  }
  return Array.from(groups.values());
}

function compareEntries(first: { name: string; timestamp: number }, second: { name: string; timestamp: number }, sort: SortOrder) {
  const alphabetic = byName.compare(first.name, second.name);
  if (sort === "name-asc") return alphabetic || second.timestamp - first.timestamp;
  if (sort === "name-desc") return -alphabetic || second.timestamp - first.timestamp;
  const chronological = first.timestamp - second.timestamp;
  return (sort === "date-asc" ? chronological : -chronological) || alphabetic;
}

function DatasetCard({ item, selected, nested = false, onSelect }: {
  item: RecordData;
  selected: boolean;
  nested?: boolean;
  onSelect: (id: string) => void;
}) {
  const timestamp = new Date(item.created_at);
  const kind = item.metadata.record_kind;
  return <button type="button" className="dataset-card" data-nested={nested}
    aria-pressed={selected} onClick={() => onSelect(item.id)}>
    <span className="dataset-icon"><Database size={18} aria-hidden="true" /></span>
    <span className="dataset-card-main">
      <strong className="dataset-card-name">{item.name}</strong>
      <span className="dataset-card-source" title={item.source}>{item.metadata.description ?? item.source}</span>
    </span>
    <span className="dataset-card-meta">
      <span className="dataset-entry-type">
        {kind && <span className="dataset-kind" data-kind={kind}>{kind === "benchmark_catalog" ? "评价任务目录" : "可回放轨迹"}</span>}
        <span className="dataset-version" title={item.version}>{item.version}</span>
      </span>
      <time dateTime={item.created_at} title="入库时间">{dateLabel.format(timestamp)}</time>
    </span>
    <span className="dataset-count"><strong>{item.case_count.toLocaleString()}</strong><small>条<span className="dataset-count-label">案例</span></small></span>
  </button>;
}

function DatasetFamily({ name, items, count, timestamp, selected, open, onToggle, onSelect }: {
  name: string;
  items: RecordData[];
  count: number;
  timestamp: number;
  selected: string;
  open: boolean;
  onToggle: () => void;
  onSelect: (id: string) => void;
}) {
  const contents = useId();
  const label = useId();
  const active = items.some(item => item.id === selected);
  return <section className={`dataset-family${active ? " selected" : ""}`}>
    <button type="button" className="dataset-family-toggle" aria-labelledby={label} aria-expanded={open}
      aria-controls={contents} onClick={onToggle}>
      <span className="dataset-icon"><Layers3 size={18} aria-hidden="true" /></span>
      <strong className="dataset-family-heading" id={label}>{name}</strong>
      <span className="dataset-family-meta">
        <small>{items.length === count ? `${count} 个子集或版本` : `匹配 ${items.length} / ${count} 组`}</small>
        <time dateTime={new Date(timestamp).toISOString()} title="最近入库时间">{dateLabel.format(timestamp)}</time>
      </span>
      <span className="dataset-chevron"><ChevronDown size={16} aria-hidden="true" /></span>
    </button>
    <div id={contents} className="dataset-family-entries" hidden={!open}>
      {open && items.map(item => <DatasetCard key={item.id} item={item} selected={item.id === selected} nested onSelect={onSelect} />)}
    </div>
  </section>;
}

export function DatasetLibrary({ datasets, dataset, domain, search, origin, onOrigin, onSelect, onDomain, onSearch, onClear }: Props) {
  const [sort, setSort] = useState<SortOrder>("name-asc");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const needle = search.trim().toLowerCase();
  const sourceDatasets = datasets.filter(item => datasetOrigin(item) === origin);
  const groups = groupDatasets(sourceDatasets, domain).map(group => {
    const items = group.entries.filter(item => `${group.name} ${item.name} ${item.source} ${item.version}`.toLowerCase().includes(needle))
      .map(item => ({ item, name: item.name as string, timestamp: Date.parse(item.created_at) }))
      .sort((first, second) => compareEntries(first, second, sort));
    return { name: group.name, count: group.entries.length, items: items.map(entry => entry.item),
      timestamp: Math.max(...items.map(entry => entry.timestamp)) };
  }).filter(group => group.items.length > 0).sort((first, second) => compareEntries(first, second, sort));

  return <Panel title="数据集目录" actions={<button className="text-button" onClick={() => {
    setExpanded({});
    onClear();
  }}>全部数据</button>}>
    <div className="filters library-filters">
      <label className="search-input">查找数据集
        <span className="input-icon"><Search size={16} aria-hidden="true" /><input type="search" value={search}
          onChange={event => { setExpanded({}); onSearch(event.target.value); }} placeholder="名称、来源或版本" /></span>
      </label>
      <label>审计方向
        <select value={domain} onChange={event => onDomain(event.target.value)}>
          <option value="security">安全审计</option>
          <option value="reliability">可靠性诊断</option>
          <option value="task_input">任务输入</option>
          <option value="unclassified">未分类</option>
          <option value="">全部方向</option>
        </select>
      </label>
      <label>目录排序
        <select value={sort} onChange={event => setSort(event.target.value as SortOrder)}>
          <option value="name-asc">名称 A–Z</option>
          <option value="name-desc">名称 Z–A</option>
          <option value="date-desc">入库时间 · 最新优先</option>
          <option value="date-asc">入库时间 · 最早优先</option>
        </select>
      </label>
    </div>
    <div className="dataset-origin-switch" role="tablist" aria-label="数据来源">
      <button role="tab" aria-selected={origin === "open"} onClick={() => onOrigin("open")}>开源数据 <span>{datasets.filter(item => datasetOrigin(item) === "open").length}</span></button>
      <button role="tab" aria-selected={origin === "project"} onClick={() => onOrigin("project")}>项目数据 <span>{datasets.filter(item => datasetOrigin(item) === "project").length}</span></button>
    </div>
    <p className="dataset-origin-hint">{origin === "open" ? "公开发布的数据集与基准任务。" : "现场采集、自建实验和本地导入的数据，可用于持续扩充项目数据集。"}</p>
    {origin === "project" && <a className="dataset-capture-link" href="#page=workspace">前往现场任务与批量采集</a>}
    <div className="dataset-grid" role="region" aria-label="数据集系列">
      {groups.map(group => {
        const open = expanded[group.name] ?? Boolean(needle || group.items.some(item => item.id === dataset));
        return group.count === 1 ? <DatasetCard key={group.name} item={group.items[0]} selected={group.items[0].id === dataset} onSelect={onSelect} />
          : <DatasetFamily key={group.name} name={group.name} items={group.items} count={group.count} timestamp={group.timestamp} selected={dataset} open={open}
            onToggle={() => setExpanded(values => ({ ...values, [group.name]: !open }))} onSelect={onSelect} />;
      })}
    </div>
    {groups.length === 0 && <Empty>{datasets.length ? "没有匹配的数据集。" : "正在读取数据集…"}</Empty>}
  </Panel>;
}
