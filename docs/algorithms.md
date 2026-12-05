# 算法接入与替换

## 每个环节的输入输出

| 环节编号 | 输入 | 当前方法 | 输出 |
| --- | --- | --- | --- |
| `prepare` | 原始事件、来源与类型条件 | `normalize_filter` | 选中的事件编号、数量和重复项 |
| `associate` | Agent、工具与系统事件 | `identity_graph` | 关系图、关联依据和未关联数量 |
| `risk` | 执行记录 | `system_rules`、`rjudge_two_pass` | 异常或风险、证据和解释 |
| `retrieve` | 查询、事件范围和数量限制 | `fts5_bm25` | 相关事件编号、得分和片段 |
| `diagnose` | 任务要求、选定执行记录 | `who_all`、`who_stepwise`、`who_binary`、`agentrx` | 原因、组件、步骤、证据编号和评价 |
| `respond` | 执行记录、用户选择 | `manual_review`、`retry_task`、`restore_file_access` | 操作编号、实际变化和后续执行编号 |

Who&When与AgentRx当前使用Agent消息及工具记录，输出标记`input_scope=agent`。系统事件已采集并可供自定义算法读取，当前这两项基线没有自动加入全部系统事件。

安全案例的默认流程使用R-Judge进行风险判断、AgentRx分析约束与违规。普通故障默认使用系统错误规则与Who&When。R-Judge原始数据的标签与风险描述独立保存，模型输入保留作者的角色与交互格式。安全场景下AgentRx的完整验证尚待完成。

## 编写一个新方法

1. 在`backend/stages/`对应模块定义异步函数，接收`Context`与参数。
2. 使用`register`登记编号、环节、来源、版本和参数模型。参数由Pydantic检查。
3. 从`context.events`读取本次输入，从`context.run`读取任务要求。原始文件位置在事件的`raw_ref`中。
4. 返回可以保存为JSON的字典。筛选和检索方法返回`event_ids`，诊断方法返回下表字段。
5. 服务重启后，页面从`/api/algorithms`读取新方法。已有页面和数据库继续使用。

| 诊断输出 | 含义 |
| --- | --- |
| `cause` | 原因说明 |
| `component` | 相关Agent、工具、服务或环境；无法定位时为空 |
| `critical_step` | 平台步骤编号，从0开始；无法定位时为空 |
| `evidence_ids` | 支持结论的原始事件编号 |
| `explanation` | 分析依据 |
| `input_scope` | 实际使用的数据范围 |

## 怎样公平比较

对同一份执行记录分别提交方法。输入事件编号、参数、上游版本、原始输出、耗时和模型用量各自保存。模型分析产生的新记录标记为`analysis`，后续诊断默认排除这些记录。

人工标签独立保存，诊断输入不包含正确答案。评价在算法完成后读取标签；没有标签时不计算正确率。AgentRx返回未定位时保留空步骤，评价计为未命中。

后续研究可以修改筛选、关联、检测、检索、归因或处置中的任意环节。用户计划改进归因时，可以读取同次运行的系统事件，在同一份数据上与当前基线比较。
