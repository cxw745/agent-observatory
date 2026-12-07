# 如何接入新算法

如果新算法要回答「问题从哪一步开始、涉及哪个组件、依据是什么」，接入 `diagnose`。保留现有 Who&When 和 AgentRx，再登记一个新编号。这样可以直接在同一次执行上运行两种方法，查看定位结果与证据。

## 每个环节的输入输出

| 环节编号 | 输入 | 当前方法 | 输出 |
| --- | --- | --- | --- |
| `prepare` | 原始事件、来源与类型条件 | `normalize_filter` | 选中的事件编号、数量和重复项 |
| `associate` | Agent、工具与系统事件 | `identity_graph` | 关系图、关联依据和未关联数量 |
| `risk` | 执行记录 | `system_rules`、`rjudge_two_pass` | 异常或风险、证据和解释 |
| `retrieve` | 查询、事件范围和数量限制 | `fts5_bm25` | 相关事件编号、得分和片段 |
| `diagnose` | 任务要求、选定执行记录 | `who_all`、`who_stepwise`、`who_binary`、`agentrx` | 原因、组件、步骤、证据编号和评价 |
| `respond` | 执行记录、用户选择 | `manual_review`、`retry_task`、`restore_file_access` | 操作编号、实际变化和后续执行编号 |

Who&When 和 AgentRx 当前使用 Agent 消息及工具记录，输出标记 `input_scope=agent`。读取 Linux 数据的算法可以从同一次运行的事件中选取系统调用、工具回执和资源样本。

安全案例的默认流程使用R-Judge进行风险判断、AgentRx分析约束与违规。普通故障默认使用系统错误规则与Who&When。R-Judge原始数据的标签与风险描述独立保存，模型输入保留作者的角色与交互格式。安全场景下AgentRx的完整验证尚待完成。

## 接入步骤

1. 在 [backend/stages](../backend/stages/) 中编写 `async def 方法名(context: Context, params: dict) -> dict`。如果单独新建模块，将它加入 [backend/jobs.py](../backend/jobs.py) 的模块导入列表，服务启动时才会执行登记。
2. 使用 [registry.register](../backend/stages/registry.py) 登记独立 `id`、`stage`、`name`、`description`、`version` 和 `source`。有参数时提供默认值和 Pydantic `parameter_model`。需要模型时声明 `needs_model=True`。
3. 从 `context.run["task"]` 读取任务，从 `context.events` 读取本次实际分配的事件。每条事件有 `event_id`、`source`、`step`、`call_id` 和 `payload`，文件字段为 `raw_ref`。查看全部字段可参考 [Event 定义](../backend/schemas.py)。任务中间结果可以保存到 `context.directory`。
4. 返回可序列化的 JSON 字典。筛选和检索返回 `event_ids`，供下一项方法选作输入。归因结果使用下表字段，人工标签在计算完成后用于评价。复用 [models.evaluate](../backend/stages/models.py) 可获得现有步骤与组件指标。
5. 重启服务并查看 `GET /api/algorithms`。登记成功后，「执行与处理」「方法与来源」及比较页会根据环节读取方法列表。第三方程序的输入输出转换放在对应目录即可。[算法适配目录](../backend/integrations/)

若方法使用模型，通过 `context.model_base_url` 调用本次任务的模型网关，沿用平台的模型记录和用量统计。[现有模型方法](../backend/stages/models.py)

样本原文件有时包含作者标签。使用 `context.events` 作为推断数据，计算完成后再读取标注进行评价。

| 诊断输出 | 含义 |
| --- | --- |
| `cause` | 原因说明 |
| `component` | 相关 Agent、工具、服务或环境。无法定位时返回 `null` |
| `critical_step` | 平台事件的 `step` 值。保留原始编号映射，无法定位时返回 `null` |
| `evidence_ids` | 支持结论的原始事件编号 |
| `explanation` | 分析依据 |
| `input_scope` | 实际读取的数据范围，例如现有基线使用 `agent` |
| `evaluation` | 有标签时记录步骤、组件等评价。没有对应标签时保留不可评价状态 |

## 提交并检查一次

工作台里选择一条已有执行，在「六个处理环节」点选新方法。API 提交使用 `POST /api/runs/{run_id}/stages`，字段为 `stage`、`algorithm`、`params`，可结合 `evidence_scope` 和 `input_job_id` 指定输入。以下示例核对系统已有的整理方法。

```json
{"stage":"prepare","algorithm":"normalize_filter","params":{"sources":["tool","os"]},"evidence_scope":"all"}
```

- `evidence_scope=all` 使用本次执行留存的各类证据。`application` 只选择 Agent、模型和工具记录。模型分析产生的新事件会被排除。
- `input_job_id` 指向同一次执行中已成功且返回 `event_ids` 的方法。平台使用这些编号与当前证据范围的交集。
- `GET /api/jobs/{job_id}` 查看状态和完整结果。`GET /api/runs/{run_id}/comparison` 查看输入来源、耗时和模型用量。验证位置见[现场采集与跨层证据](cross-layer-collection.md)。

## 怎样公平比较

先用一条已标注的短轨迹确认结果能关联到原事件；检查预测为空时可正常呈现。再用同一批执行记录、同一证据范围与基线比较。要测 Linux 证据的影响时，固定方法和参数，只切换输入范围。用同一标签核对关键步骤和责任组件，并记录失败情况、耗时和模型用量。

每个处理任务完成时都会保存比较条件，包括数据集名称与版本、案例编号、模型、方法编号与版本、方法来源、实际输入事件编号、事件数量和比较时间。比较页面会直接展示这些条件，任务结果与导出文件也会保留相同字段，复测时可以确认两种方法读取了同一批证据。

人工标签独立保存，诊断输入不包含正确答案。评价在算法完成后读取标签；没有标签时不计算正确率。AgentRx返回未定位时保留空步骤，评价计为未命中。

接入时准备方法代码或调用入口、依赖版本、一条代表性输入和期望输出字段。需要和已有基线对照时，再提供相应标签和评价口径。

有可公开的实验结果后，在演示页的「新算法与对照评估」发布方法版本、数据版本、样本数量、采用的证据范围和实际指标。将论文与实现地址登记在 [引用与实现索引](sources.md) 和 [方法页链接配置](../frontend/src/references.ts)，通过方法编号关联。
