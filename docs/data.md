# 数据管理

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
