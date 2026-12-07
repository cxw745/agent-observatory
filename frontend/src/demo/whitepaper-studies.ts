type SourceLink = { label: string; href: string };

type WhitepaperStudy = {
  id: string;
  name: string;
  scope: string;
  status: string;
  design: string;
  current: string;
  reuse: string;
  sources: SourceLink[];
  repositories: SourceLink[];
};

const nuwax = "https://sch.nuwax.com/reports/agentos-whitepaper.pdf";
const blade = "https://www.bladeai.com.cn/documents/whitepapers/blade-agentic-os-whitepaper-v0.1.pdf";
const handbook = "https://aliyun.github.io/ai-agent-handbook";
const anolisa = "https://github.com/agentic-os-org/ANOLISA";

export const whitepaperStudies: WhitepaperStudy[] = [
  {
    id: "nuwax",
    name: "女娲 AgentOS",
    scope: "编排、工具运行与平台治理",
    status: "白皮书与组件源码",
    design: "执行前可审批工具、插件和 MCP 调用，在工具运行时用 Hook 记录或约束操作。观测依赖请求和会话编号，发布后可以查询和恢复产物版本。",
    current: "我们记录工具启动前的策略决定、调用编号、回执和 Linux 返回。人工复核发生在执行后的分析环节。",
    reuse: "参考 Nuwax 的审批与 Hook 边界，为受控工具保存审批人、授权范围、策略版本和调用结果。若需要独立执行环境，再核查 RCoder 的沙箱日志能否回到同一个调用编号。",
    sources: [
      { label: "白皮书全文", href: nuwax },
      { label: "7.3 安全机制", href: `${nuwax}#page=18` },
      { label: "7.4 观测与审计、7.5 版本", href: `${nuwax}#page=19` },
    ],
    repositories: [
      { label: "项目总览", href: "https://github.com/nuwax-ai/nuwax" },
      { label: "全部项目", href: "https://github.com/nuwax-ai" },
      { label: "后端 · Apache-2.0", href: "https://github.com/nuwax-ai/nuwax-backend" },
      { label: "执行引擎 · MIT", href: "https://github.com/nuwax-ai/nuwaxcode" },
      { label: "RCoder · Apache-2.0", href: "https://github.com/nuwax-ai/rcoder" },
      { label: "MCP Proxy · MIT 或 Apache-2.0", href: "https://github.com/nuwax-ai/mcp-proxy" },
    ],
  },
  {
    id: "blade",
    name: "Blade Agentic OS",
    scope: "任务运行、分层评测与受控改进",
    status: "公开技术交流版",
    design: "白皮书用 Trace 和 Span 描述任务及父子调用，建议同时保存工具回执、重试和人工确认。分层评测结合规则、模型评审和人工抽检，变更先过回归再发布。",
    current: "我们已有执行与调用编号、Opik 调用链、人工复核及重跑记录。工作台可以在相同案例上比较方法。",
    reuse: "把数据集版本、模型版本、证据范围和人工参与条件写入固定回归配置。用正常、权限拒绝、依赖故障三类已标注样本，核对变更前后的命中率和证据。对应运行组件源码待核实。",
    sources: [
      { label: "白皮书 v0.1", href: blade },
      { label: "4.8 任务轨迹和分层评测", href: `${blade}#page=15` },
      { label: "8.4 运维与恢复", href: `${blade}#page=20` },
      { label: "8.5 安全控制面", href: `${blade}#page=21` },
      { label: "官网白皮书入口", href: "https://www.bladeai.com.cn/products/whitepapers/blade-agentic-os/" },
    ],
    repositories: [],
  },
  {
    id: "handbook",
    name: "阿里云 AI Agent Handbook",
    scope: "运行治理、跨层诊断与数据回归",
    status: "公开手册与文档仓库",
    design: "把 Agent、网关和执行环境的记录关联到同一任务。失败案例用于分析错误位置和责任范围，经人工核对后进入回归集，再验证提示、技能或运行设置的修改。",
    current: "我们能从模型和工具轨迹查到 Linux 系统调用，也能保存样本和人工标签。公开基准与现场采集分别保留来源。",
    reuse: "让失败案例经人工确认后进入固定回归集，同时记录任务、方法、证据和版本。从第 13 章借鉴原始内容与聚合指标的访问范围，为完整输入输出保留独立权限。",
    sources: [
      { label: "全文目录", href: `${handbook}/contents.html` },
      { label: "第 10 章 异步任务", href: `${handbook}/run/chapter-10.html` },
      { label: "第 13 章 可观测性", href: `${handbook}/governance/chapter-13.html` },
      { label: "第 14 章 Agent 安全", href: `${handbook}/governance/chapter-14.html` },
      { label: "第 16 章 质量验证", href: `${handbook}/governance/chapter-16.html` },
      { label: "第 19 章 轨迹数据", href: `${handbook}/optimization/chapter-19.html` },
      { label: "第 22 章 失败案例", href: `${handbook}/optimization/chapter-22.html` },
      { label: "第 23 章 受控改进", href: `${handbook}/optimization/chapter-23.html` },
    ],
    repositories: [{ label: "手册文档仓库 · Apache-2.0", href: "https://github.com/aliyun/ai-agent-handbook" }],
  },
  {
    id: "anolisa",
    name: "阿里云 Agentic OS / ANOLISA",
    scope: "Linux 上的 Agent 运行时和系统组件",
    status: "技术文档与组件源码",
    design: "AgentSight 提供基于 eBPF 的 Agent 与进程观测，AgentSecCore 提供运行安全治理，ws-ckpt 管理工作区检查点与恢复，SkillFS 按需提供技能文件。",
    current: "我们使用 eunomia-bpf 的 AgentSight 构建记录资源，另用 strace 保存 Linux 系统调用。处置支持重跑及恢复实验输入文件权限。",
    reuse: "可优先评估 ws-ckpt，在专用实验目录验证检查点、差异和恢复，并用执行编号保存恢复前后的证据。其原生快照依赖 btrfs，接入前要核对实验机文件系统和服务权限。",
    sources: [
      { label: "阿里云官方组件文档", href: "https://help.aliyun.com/zh/alinux/agentic-os" },
      { label: "ANOLISA 用户手册", href: "https://agentic-os.sh/zh/docs/user-guide/" },
      { label: "ws-ckpt 使用及运行条件", href: "https://agentic-os.sh/docs/user-guide/ws-ckpt/" },
    ],
    repositories: [
      { label: "ANOLISA 主仓库 · Apache-2.0", href: anolisa },
      { label: "AgentSight 源码", href: `${anolisa}/tree/main/src/agentsight` },
      { label: "AgentSecCore 源码", href: `${anolisa}/tree/main/src/agent-sec-core` },
      { label: "ws-ckpt 源码", href: `${anolisa}/tree/main/src/ws-ckpt` },
      { label: "SkillFS 源码", href: `${anolisa}/tree/main/src/skillfs` },
    ],
  },
  {
    id: "wns",
    name: "WNS-Vuram AgentOps",
    scope: "独立的 Agent 运维与评估控制层",
    status: "公开产品白皮书",
    design: "用执行关系图组织模型、工具、检索和重试。Eval-8 按质量与安全维度持续评价，结合提示词版本、发布检查和运行成本管理。",
    current: "我们通过 Opik 和工作台查看耗时、Token、调用与实验结果，并能回查对应的 Linux 原文。",
    reuse: "参考其评价流程，把风险判断、故障步骤命中和资源开销分开报告。模型或提示变化时，保留旧结果并在同一批样本重跑。Eval-8 对应实现源码待核实。",
    sources: [{ label: "AgentOps 白皮书全文", href: "https://s3.wns.com/S3_8/Documents/Whitepapers/PDFFiles/22903/10/AgentOps-The-Missing-Operating-Layer-for-Enterprise-AI-Agents.pdf" }],
    repositories: [],
  },
  {
    id: "astrabricks",
    name: "AstraBricks Agent OS",
    scope: "Harness、运行环境与共享治理服务",
    status: "公开在线白皮书",
    design: "Harness 管理工具和任务步骤，Runtime 负责隔离、资源与执行，Agent OS 提供事件总线、统一治理、人工审批和运行监控。",
    current: "AutoGen 与受控工具负责应用执行，Linux 采集程序负责系统证据，FastAPI 和 Opik 分别管理审计任务与通用观测。",
    reuse: "借鉴层间分工，将运行工具、授权判断和证据查询分别定义字段与入口。记录操作所属任务、许可范围和运行目录，供不同 Agent 框架接入时统一关联。对应组件源码待核实。",
    sources: [{ label: "AstraBricks 架构与治理原文", href: "https://astrabricks.com/insights/the-agent-operating-system-orchestrating-enterprise-ai-at-scale/" }],
    repositories: [],
  },
  {
    id: "linkee",
    name: "灵玑智能体操作系统 V1.0",
    scope: "安全运行时、动态授权与成果追溯",
    status: "官方公告与组件说明",
    design: "发布公告确认 V1.0 白皮书已经发布。星绽的官方说明介绍分层行为审计和运行时防护，执钥介绍按功能、数据、调用范围和有效期的动态授权。",
    current: "我们可以查看实验任务中工具启动前的授权结果，以及启动后的 Linux 事件。授权场景在受控工具上验证。",
    reuse: "把授权主体、工具、输入范围、有效期限和实际操作分开保存，便于事后确认某次操作是否在授权范围内。白皮书全文及对应审计组件源码待核实。",
    sources: [
      { label: "V1.0 官方发布公告", href: "https://kw.beijing.gov.cn/xwdt/kcyx/xwdtscyqld/202612/t20261203_4964457.html" },
      { label: "星绽 · 安全运行时", href: "https://tlaic.ac.cn/research/ec1751ed-0856-4b51-b7be-5f4d798e7bc3/" },
      { label: "执钥 · 授权说明", href: "https://tlaic.ac.cn/research/11696ef0-717b-4217-b3f4-77ff3c9fb5ae/" },
      { label: "灵玑开源社区", href: "https://linkee.ac.cn/" },
    ],
    repositories: [],
  },
];
