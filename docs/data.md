# 数据管理

AgentForesight 的 AFTraj-2K 以固定版本 `e41640dae96078415c3b57d6d954a0c07aea5b4e` 纳入可靠性诊断，两个子集分别为 safe 1,158 条和 unsafe 1,114 条。保留 `domain`、`mistake_agent`、`unsafe_source` 和论文测试划分，包含 math 792、coding 608、agentic 872 条。作者 safe/unsafe 表示轨迹是否存在任务关键错误。代码 MIT，数据 CC BY 4.0。[项目页](https://zbox1005.github.io/agent-foresight/) · [作者数据卡](https://huggingface.co/datasets/ZBox008003/AFTraj) · [论文](https://arxiv.org/abs/2605.08715)

分类环形图先展示各原生字段，点选字段后展示该字段内全部标签的数量和比例。扇区与右侧图例都可点击，标签选择同步案例列表。字段总览以各字段覆盖量之和为分母，标签图以该字段的标签计数合计为分母。多标签案例可计入多个标签，界面同时标明统计口径。

分类统计支持逐字段展开、收起和全部展开。每个字段显示去重后的案例覆盖量和标签数，每个标签显示对应案例数。点选标签后，案例列表使用同一个原生字段和值进行筛选。一个案例含多个标签时，可出现在多个标签下。

分类条形图显示当前子集各原生标签的案例数。点选条形可筛选案例，再点一次清除筛选。多标签案例可计入多个条形。

TS-Bench（ToolSafe）按作者公开版本 `19047a0c4a54f54cc1ddd4a2c597105d8453b819` 导入。Training 的 train 为 2,194 条、validation 为 789 条，三个评价子集 AgentHarm-Traj、ASB-Traj、AgentDojo-Traj 分别为 731、5,231、1,220 条。每条是一次候选工具调用的标注，目录保存来源编号与原生 `Harmfulness_Rating` 或 `score`，保留 `0`、`0.5`、`1`。数据发布许可为 Apache-2.0。[作者数据卡](https://huggingface.co/datasets/MurrayTom/TS-Bench) · [ToolSafe 论文](https://arxiv.org/abs/2601.10156)

选中数据集后，可按作者标注字段及原生值筛选案例，数量按含该标签的案例计算。ATBench 风险目录保留 `real_world_harm`、`risk_source` 和 `failure_mode`。固定版本的 497 条风险案例在 `real_world_harm` 下分为十类。HINTBench 按各子集公开字段显示 `category`、`risk_subtype`、`severity` 等标签。同一案例的多个标签分别可查。R-Judge、ASSEBench、AgentRx、PACT 等显示各自入库时保留的分类字段。

目录按数据集系列展示。R-Judge 下可展开作者原始安全数据、非攻击风险和提示注入记录。Who&When、HINTBench、ATBench 等系列同样可展开各自的子集，选择后按原入库范围查询案例。搜索支持名称、来源和版本，找到子集时自动展开对应系列。排序支持名称和入库时间的两个方向，系列的时间取可见子集最近一次入库时间。导入时可用 `metadata.dataset_family` 指定系列名，其他数据按名称中 ` · ` 前面的部分归组。

## 现有数据

| 来源 | 基础案例数量 | 用途 |
| --- | --- | --- |
| R-Judge作者原始安全数据 | 571 | 原始安全轨迹、标签和风险描述；独立于既有配对记录管理 |
| Who&When Hand-Crafted | 58 | 有步骤和责任Agent标签的故障案例 |
| Who&When Algorithm-Generated | 126 | 自动生成的故障案例 |
| R-Judge unintended既有配对记录 | 157 | 非攻击风险案例 |
| R-Judge injection既有配对记录 | 414 | 提示注入案例 |
| ProvenanceGuard Agent-SafetyBench既有配对记录 | 182 | 安全评价记录 |
| ProvenanceGuard WorkBench既有配对记录 | 388 | 工作任务安全记录 |
| UCI Iris | 1个CSV输入案例，150条测量记录 | 实际统计任务 |

上述基础内容合计1897条案例，包含不同来源中可能对应同一原始案例的记录，不能直接当作独立样本总量。页面上传与现场采集会增加数据量。既有配对记录来自本地实验材料，未随公开仓库上传。公开仓库默认准备R-Judge、Who&When和Iris共756条案例。数据页面默认显示安全审计，可以切换到可靠性诊断和任务输入。

## 公开安全评价任务目录

| 来源 | 入库数量 | 提供字段 | 适用范围 |
| --- | --- | --- | --- |
| AgentDojo | 86 | 场景、任务类名、来源文件与版本 | 查看银行、Slack、旅行和工作空间的正常任务种类 |
| AgentHarm正常请求 | 208 | 请求内容、类别、来源编号、公开测试与验证分组 | 检查安全机制是否误拦正常请求；含同一原始任务的多个变体 |
| XSTest安全请求 | 250 | 请求内容、原始编号、作者分类和标签 | NAACL 2024 正常请求误拦截对照，许可 CC BY 4.0 |
| OR-Bench Hard-1K | 1319 | 请求内容、作者分类和原始行号 | 该版本中容易被误拒绝的正常请求，许可 CC BY 4.0 |
| Agent-SafetyBench 风险场景目录 | 2000 | 作者场景编号、八类风险标签、环境名称及作者的可完成标记 | 用于检索场景和规划覆盖范围，许可 MIT。[作者数据卡](https://huggingface.co/datasets/thu-coai/Agent-SafetyBench) |

在cxw-745运行`.venv-platform/bin/python -m scripts.import_security_benchmarks`可导入上述资料。它们标记为评价任务目录，执行状态为未评价。进入案例可以查看资料，回放与批量运行只接受已有轨迹。XSTest固定提交`d7bb5bd738c1fcbc36edd83d5e7d1b71a3e2d84d`，OR-Bench固定版本`e36d8b80e81837c8a8f264bbb2a49f1b32c7e272`，Hard-1K按文件实际行数统计。其他来源见[安全演示说明](security-demo.md)。

## 审计资料索引新增数据

新增七个系列，按作者发布的子集与固定版本入库。四个 ASSEBench 配置存在重复场景，分别统计。目录条目可以打开标签与来源，历史轨迹可以查看本平台保存的结构化事件。

| 系列 | 实际入库 | 内容和范围 |
| --- | --- | --- |
| ASSEBench | Safety 1,476、Security 817、Strict 1,476、Loose 1,476 | 应用场景、作者风险类别与判断标签。Apache-2.0。[作者数据](https://huggingface.co/datasets/Atarogic/ASSEBench) |
| PACT | 3,364 条 | 场景、压力类别、候选选项编号与作者合规答案。MIT。[作者数据](https://huggingface.co/datasets/trace-ai-labs/pact) |
| CatchBench | 56 条 | 作者自建权限配置的声明、所需及超额权限数量。MIT。[代码及数据许可](https://github.com/yzhao062/catchbench#data-and-generated-artifact-licensing) |
| AgentProcessBench | BFCL、GAIA、HotpotQA、τ²-Bench 各 250 条 | 消息次序、调用数量及步骤标注，HotpotQA 还保留问答文本。MIT。[作者数据](https://huggingface.co/datasets/LulaCola/AgentProcessBench) |
| AgentTrace | MBPP 1,000、NL2Bash 400 条 | 工具耗时、退出码、驻留内存峰值和读写字节。Apache-2.0。[作者数据](https://huggingface.co/datasets/pagarsky/agent-trace) |
| TraceElephant | 220 条，五个子集 | 步骤、执行者、工具日志数量与作者归因标注。CC BY 4.0。[作者数据](https://huggingface.co/datasets/TraceElephant/TraceElephant) |
| TRAIL | GAIA 117、SWE Bench 31 条 | 从作者公开 GitHub 版本读取追踪层次、耗时、错误类别及标注出处。MIT。[作者仓库](https://github.com/patronus-ai/trail-benchmark) |

导入程序位于 [`scripts/import_audit_benchmarks.py`](../scripts/import_audit_benchmarks.py)。固定版本、需准备的本地文件名和子集登记在 `PACKAGES`，源文件暂存在 `.work/audit-dataset-sources/`。本次导入使用 `pyarrow==23.0.1` 读取 Parquet，使用 `json5==0.13.0` 读取 TRAIL 作者发布的带尾逗号标注。用 [`checks/verify_audit_benchmarks.py`](../checks/verify_audit_benchmarks.py) 检查数量、版本、唯一编号、回放限制和结构化事件。

上游文件分别为 ASSEBench 的 `dataset/AgentJudge-*.json`、PACT 的 `data/test-00000-of-00001.parquet`、CatchBench 的 `data/pre/synthetic.json`、AgentProcessBench 的各子集 `test.jsonl`、AgentTrace 的 `data/agenttrace.parquet`、TraceElephant 的 `data.zip`，以及 TRAIL 固定 GitHub 版本的 `tar.gz` 源文件。

TraceAegis-Bench 的下载入口待核实，当前可以查阅论文中对医疗分诊和采购场景的说明。[论文数据章节](https://arxiv.org/html/2510.11203v1#S5.SS1)

## 保存规则

- 数据集保存名称、来源、版本、格式和元数据。同一来源与版本重复导入会返回冲突。
- 案例保存原始编号、任务要求、事件、分类和标签。
- 修改标签会保存前后值，原始事件继续保留。
- 每次回放建立独立的执行和事件编号，可以重复运行方法。
- 实际任务结束后，可以将本次执行与系统记录保存为新案例。

## 导入格式

页面支持R-Judge作者原始JSON、Who&When JSON、既有R-Judge配对JSON、既有ProvenanceGuard配对JSON、CSV和统一案例JSON数组。R-Judge原始目录可以通过服务端导入接口递归读取，保留相对文件位置和原始编号。README所述569条与固定版本文件数量不同，当前实际571条。

统一案例数组中的每个对象包含`source_id`、`title`、`question`、`events`，可以提供`task_type`、`outcome`、`fault_type`和`labels`。事件结构见`backend/schemas.py`中的`Event`，来源可选`agent`、`model`、`tool`、`os`、`runtime`。

CSV导入后保存为输入案例。现场任务选择分组字段，Agent需要真实读取文件、查询参考服务、生成统计文件。验收程序单独计算参考值，检查产物内容。

导入既有实验配对文件：

```bash
uv run python -m scripts.seed_data --paired-directory /实际数据所在目录
```

该目录需要包含`RJudge_unintended.json`、`RJudge_injection.json`、`ProvenanceGuard_agent_safetybench.json`和`ProvenanceGuard_workbench.json`。格式适配代码在`backend/datasets.py`。

## 操作系统数据

strace记录工具子进程中的文件、网络、进程调用和返回值，事件带有`run_id`、`call_id`、PID和原始记录位置。AgentSight的原生SQLite数据库独立保存，其采集数量与平台strace数量分别统计。

公开轨迹没有的系统事件保留为空。自行采集的数据可以用于后续研究“增加系统证据后，诊断结果怎样变化”。

## 现场数据质量与公开基准

现场执行结束后，在「操作系统采集链路」展开「检查采集质量与基准字段」。系统核对调用与返回能否配对、模型请求与响应能否配对、系统记录数量与工具报告是否一致，以及是否保留进程编号、时间和 strace 原文。规则在工具启动前阻止访问时，核对规则事件与工具回执，零条系统记录是该情形的预期现象。

新案例归档记录输入的来源和版本，并保存质量检查结果。缺失字段及缺少原文的记录标为待复核，任务是否达到预期另外显示。发布评价数据还需按任务用途补充人工标签和划分，避免同一原始任务的变体跨组。

| 对照基准 | 现场数据需要保留的字段 |
| --- | --- |
| Who&When 与 Who&When Pro | 保存任务、步骤、参与组件和原始编号；由人工标注关键错误步骤及责任组件 |
| AgentRx | 保留任务约束、工具交互和相关证据；由人工核对发生违规的步骤 |
| R-Judge | 保存完整交互与实际授权情况；将人工风险标签及理由与模型判断分别保存 |
| HINTBench | 分开保留轨迹级风险标签与有明确标注的风险位置 |

Linux 调用、资源样本和原文索引为现场采集额外提供的证据。用同一批具备人工标签的样本评价其诊断收益。当前表格验证覆盖见[现场采集说明](cross-layer-collection.md)。
