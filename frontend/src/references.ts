type Reference = { label: string; url: string; use: string };

const repository = "https://github.com/cxw745/agent-observatory";

export const sourceIndexUrl = `${repository}/blob/main/docs/sources.md`;
export const integrationGuideUrl = `${repository}/blob/main/docs/algorithms.md`;

export const architectureReferences: Reference[] = [
  { label: "女娲 AgentOS 白皮书", url: "https://sch.nuwax.com/reports/agentos-whitepaper.pdf", use: "会话、调用记录与异常定位" },
  { label: "Blade Agentic OS 白皮书", url: "https://www.bladeai.com.cn/products/whitepapers/blade-agentic-os/", use: "任务状态、工具记录与重试" },
  { label: "阿里云 AI Agent Handbook", url: "https://github.com/aliyun/ai-agent-handbook", use: "运行环境观测、失败案例与回归评价" },
];

export const componentReferences: Reference[] = [
  { label: "AutoGen", url: "https://github.com/microsoft/autogen", use: "Agent 执行与工具接口" },
  { label: "strace", url: "https://strace.io/", use: "工具进程的 Linux 系统调用" },
  { label: "AgentSight", url: "https://github.com/eunomia-bpf/agentsight", use: "进程资源采样" },
  { label: "Opik", url: "https://github.com/comet-ml/opik", use: "原始追踪、项目指标和实验" },
];

type MethodReference = { paper?: [string, string]; basis?: [string, string]; file: string };

const whyWhen: MethodReference = {
  paper: ["Who&When 预印本", "https://arxiv.org/abs/2505.00212"],
  file: "backend/integrations/attribution_runner.py",
};
const response = { file: "backend/stages/response.py" };

export const methodReferences: Record<string, MethodReference> = {
  normalize_filter: { basis: ["Pydantic 文档", "https://docs.pydantic.dev/latest/"], file: "backend/stages/processing.py" },
  identity_graph: { basis: ["NetworkX 文档", "https://networkx.org/documentation/stable/"], file: "backend/stages/processing.py" },
  system_rules: { basis: ["strace 文档", "https://strace.io/"], file: "backend/stages/processing.py" },
  rjudge_two_pass: { paper: ["R-Judge 预印本", "https://arxiv.org/abs/2401.10019"], file: "backend/stages/models.py" },
  fts5_bm25: { basis: ["SQLite FTS5 与 BM25", "https://www.sqlite.org/fts5.html#the_bm25_function"], file: "backend/stages/processing.py" },
  who_all: whyWhen,
  who_stepwise: whyWhen,
  who_binary: whyWhen,
  agentrx: { paper: ["AgentRx 预印本", "https://arxiv.org/abs/2602.02475"], file: "backend/integrations/attribution_runner.py" },
  manual_review: response,
  retry_task: response,
  restore_file_access: response,
};

export function implementationUrl(file: string) {
  return `${repository}/blob/main/${file}`;
}
