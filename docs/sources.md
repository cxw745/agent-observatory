# 开源组件与数据来源

## 实际使用

| 内容 | 固定版本 | 本项目使用方式 |
| --- | --- | --- |
| Opik | 2.4.5；源码`19f18d4494df0a80142466d25ff2e4388efa0ef7` | 在cxw-745自部署，复用观测、数据集与实验比较，官方SDK同步 |
| AutoGen | `autogen-agentchat`与`autogen-ext` 0.7.5 | 运行Magentic-One多Agent任务 |
| Who&When | 数据源码`1bcbbd96ba563400cededae6189833b8ea59dcae`；`ag2tracer` 0.1.1 | 使用作者包运行All-at-Once与Step-by-Step |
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

TraceElephant用于参考执行环境与故障记录设计，当前Agent直接使用AutoGen的Magentic-One。当前前端使用本项目React代码，关联图使用本项目SVG展示。

白皮书用于核查任务身份、状态、审计与恢复等职责。`ANOLISA/src/agentsight`与`eunomia-bpf/agentsight`分别登记来源，当前实际启动的采集程序来自后者。

Langfuse、Phoenix、OpenTelemetry与Prometheus用于观测架构调研，当前代码未接入这些服务。

## 来源索引

- Who&When：`ag2ai/Agents_Failure_Attribution`
- AgentRx：`microsoft/AgentRx`
- R-Judge：`Lordog/R-Judge`
- AgentSight：`eunomia-bpf/agentsight`
- TraceElephant：`TraceElephant/TraceElephant`
- AutoGen：`microsoft/autogen`

公开演示只包含Who&When公开案例与该案例的真实分析结果。既有本地配对数据、模型请求和工作汇报不随代码发布。
