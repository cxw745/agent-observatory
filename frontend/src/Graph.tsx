import { RecordData } from "./api";

export function RelationshipGraph({ graph }: { graph: RecordData }) {
  const nodes = graph.nodes
    .filter((node: RecordData) => ["run", "call", "process"].includes(node.type))
    .slice(0, 60);
  const columns: Record<string, number> = { run: 0, call: 1, process: 2 };
  const counts: Record<string, number> = { run: 0, call: 0, process: 0 };
  const positions = new Map<string, { x: number; y: number }>();
  for (const node of nodes) {
    positions.set(node.id, { x: 50 + columns[node.type] * 240, y: 70 + counts[node.type] * 70 });
    counts[node.type] += 1;
  }
  const height = Math.max(190, Math.max(...Object.values(counts)) * 70 + 70);
  const edges = graph.edges.filter((edge: RecordData) => positions.has(edge.source) && positions.has(edge.target));

  return (
    <div className="graph">
      <div className="graph-legend"><span>任务</span><span>工具调用</span><span>系统进程</span></div>
      <svg viewBox={`0 0 760 ${height}`} role="img" aria-label="任务、工具调用与系统进程关系图">
        {edges.map((edge: RecordData, index: number) => {
          const start = positions.get(edge.source)!;
          const end = positions.get(edge.target)!;
          const curve = `M${start.x + 170},${start.y + 20} C${start.x + 220},${start.y + 20} ${end.x - 45},${end.y + 20} ${end.x},${end.y + 20}`;
          return (
            <path key={index} d={curve} fill="none" stroke="#b7c9dc" strokeWidth="2">
              <title>{edge.basis}</title>
            </path>
          );
        })}
        {nodes.map((node: RecordData) => {
          const point = positions.get(node.id)!;
          const fill = { run: "#e8eefb", call: "#e8f6f2", process: "#fff2dd" }[node.type as string];
          return (
            <g key={node.id}>
              <rect x={point.x} y={point.y} width="170" height="42" rx="7" fill={fill} stroke="#d8e2ec" />
              <text x={point.x + 10} y={point.y + 26} fontSize="13" fill="#22344b">
                {node.type === "call" ? `${node.label.slice(0, 16)}…` : node.label.slice(0, 20)}
                <title>{node.label}</title>
              </text>
            </g>
          );
        })}
      </svg>
      <small>展示任务、调用与进程；完整事件关系保存在该环节的结果中。</small>
    </div>
  );
}
