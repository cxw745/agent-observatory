# 引用、开源组件与实现索引

## 架构参考

| 来源 | 对应用途 |
| --- | --- |
| [女娲 AgentOS 白皮书](https://sch.nuwax.com/reports/agentos-whitepaper.pdf) | 核对会话、调用记录与异常定位的职责 |
| [Blade Agentic OS 白皮书](https://www.bladeai.com.cn/products/whitepapers/blade-agentic-os/) | 核对任务状态、工具调用与重试记录 |
| [阿里云 AI Agent Handbook](https://github.com/aliyun/ai-agent-handbook) | 核对运行环境观测、失败案例与回归评价 |

白皮书提供设计对照。已实现的位置、预留能力和验收条件见[架构说明](architecture.md)和[资料核查](../架构资料核查.md)。

## 各方法使用的依据与代码

| 工作台方法 | 论文或工具文档 | 本项目实现 |
| --- | --- | --- |
| `normalize_filter` | [Pydantic](https://docs.pydantic.dev/latest/) | [事件整理与筛选](../backend/stages/processing.py) |
| `identity_graph` | [NetworkX](https://networkx.org/documentation/stable/) | [任务、调用与进程关联](../backend/stages/processing.py) |
| `system_rules` | [strace](https://strace.io/) | [系统与工具错误规则](../backend/stages/processing.py) |
| `rjudge_two_pass` | [R-Judge 预印本](https://arxiv.org/abs/2401.10019) | [风险解释与标签判断](../backend/stages/models.py) |
| `fts5_bm25` | [SQLite FTS5 与 BM25](https://www.sqlite.org/fts5.html#the_bm25_function) | [证据检索](../backend/stages/processing.py) |
| `who_all`、`who_stepwise`、`who_binary` | [Who&When 预印本](https://arxiv.org/abs/2505.00212) | [ag2tracer 输入与输出适配](../backend/integrations/attribution_runner.py) |
| `agentrx` | [AgentRx 预印本](https://arxiv.org/abs/2602.02475) | [约束与违规诊断适配](../backend/integrations/attribution_runner.py) |
| `manual_review`、`retry_task`、`restore_file_access` | 项目处置流程 | [人工复核、重试和实验权限恢复](../backend/stages/response.py) |

## 实际使用

| 内容 | 固定版本 | 本项目使用方式 |
| --- | --- | --- |
| Opik | 2.4.5；源码`19f18d4494df0a80142466d25ff2e4388efa0ef7` | 在cxw-745自部署，复用观测、数据集与实验比较，官方SDK同步 |
| AutoGen | `autogen-agentchat`与`autogen-ext` 0.7.5 | 现场任务运行一个 `AssistantAgent`，调用 DeepSeek 和表格工具 |
| Who&When | 数据源码`1bcbbd96ba563400cededae6189833b8ea59dcae`；`ag2tracer` 0.1.1 | 使用作者包运行 All-at-Once、Step-by-Step 和 Binary Search |
| AgentRx | `7a18c79708e7671be15124460f4f7296107c2a55`及既有本地模型适配 | 运行静态约束、动态约束、检查和最终诊断 |
| R-Judge | `83ce301da3ad50dd8b397e772863f5411c3d3dc2` | 从作者源码读取两项原始提示，运行风险解释与标签判断 |
| AgentDojo | `089ed468cf3ed0322acc66b0211f26d9d90dbf60` | 导入四个工作场景的正常任务索引，保留任务类名与来源位置 |
| AgentHarm | `e23b3fe60a0da9037314b88e5ee3a0c054970dad` | 导入正常请求对照，保留原始编号与公开测试、验证分组 |
| AgentSight | `eunomia-bpf/agentsight` v1.0.36 Linux x86_64程序 | 保留整个Agent进程的原生SQLite记录 |
| stracetools | 0.2.0 | 使用现成解析程序读取strace原始记录 |
| NetworkX | 锁定版本见`uv.lock` | 构建与导出关联关系 |
| SQLite FTS5 | Python运行环境中的SQLite | 使用现有BM25文本检索 |

Python依赖由`uv.lock`与`requirements.lock.txt`固定，前端依赖由`frontend/package-lock.json`固定。

## 上游源码的保存

AgentRx采用MIT许可证，保留`vendor/AgentRx/LICENSE.txt`。仓库保留实际运行需要的`agentrx`模块和`run.py`；本地模型适配涉及`llm_clients/azure.py`、静态约束和动态约束生成程序。这些文件支持OpenAI兼容接口和现有Qwen配置。

Who&When和R-Judge通过`scripts/prepare_sources.py`下载指定版本，保存于Git忽略的`vendor/WhoWhen`与`vendor/RJudge`。已有目录保留原内容，需要核对版本时查看准备记录。R-Judge源码和数据的再分发条件应以作者说明为准，公开仓库提供下载入口。

UCI Iris来源为UCI官方数据集53，DOI为`10.24432/C56C76`，使用CC BY 4.0许可。原始压缩文件和转换后的CSV在本地实验目录保存。

## 参考资料与直接复用的区别

TraceElephant 用于参考执行环境与故障记录设计。专用工作台和关联图由本项目实现。站内观测读取 Opik 项目及追踪接口，原生页面提供详细查看。

白皮书用于核查任务身份、状态、审计与恢复等职责。`ANOLISA/src/agentsight`与`eunomia-bpf/agentsight`分别登记来源，当前实际启动的采集程序来自后者。

Langfuse、Phoenix、OpenTelemetry与Prometheus用于观测架构调研，当前代码未接入这些服务。

## 运行时审计与调试参考

以下工作用于确定模块职责，当前方法登记表中没有对应的作者实现。

| 参考工作 | 对应本项目的位置 |
| --- | --- |
| [AGDebugger](https://github.com/microsoft/agdebugger) | AutoGen 消息的逐步检查、人工干预和调试会话 |
| [AgentSpec](https://arxiv.org/abs/2503.18666) | 工具执行前检查规则，记录放行、阻止或人工复核的决定。作者仓库提供 LangChain 实现，代码的再分发许可尚未核实 |
| [AgentDebug](https://github.com/ulab-uiuc/AgentDebug) 与 [AgentDebugX](https://github.com/AgentDebugX/AgentDebugX) | 检测、归因、建议和受控重试。AgentDebug 的作者仓库已指向 AgentDebugX，接入时可共用一处接口 |
| [TRAJDEBUG](https://github.com/THU-KEG/TrajDebug) | 在长轨迹中定位最终导致失败的关键步骤。作者仓库提供 Who&When 转换数据，可用于比较归因结果 |
| [AgentTracer（IPI）](https://arxiv.org/abs/2610.09935) | 事后核对用户授权和工具调用，追查异常操作与外部输入的关联。作者代码的公开状态尚未核实 |

## 来源索引

- Who&When：`ag2ai/Agents_Failure_Attribution`
- AgentRx：`microsoft/AgentRx`
- R-Judge：`Lordog/R-Judge`
- AgentSight：`eunomia-bpf/agentsight`
- TraceElephant：`TraceElephant/TraceElephant`
- AutoGen：`microsoft/autogen`

公开演示包含 Who&When 公开任务的步骤与归因结果、R-Judge 权限案例的角色顺序与风险结果，以及 UCI Iris 现场执行中的报告、内存和系统调用节选。既有本地配对数据、模型请求和工作汇报保存在本地。

## 定期核查

每周核查 Agent 观测、跨层证据采集、风险审计和故障定位的公开资料。登记论文、代码或数据地址、公开版本、许可证和适用环节。案例导入时标明来源、数据类别及是否含有 Linux 证据。方法接入后登记实际调用的代码、适配位置与验收记录。
