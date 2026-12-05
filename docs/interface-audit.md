# 平台接口与演示范围

更新日期为 2026 年 12 月 6 日。

| 环节 | 输入与输出 | 已提供的入口与范围 |
| --- | --- | --- |
| 现场执行 | 输入任务、表格与执行方式，输出事件、统计报告和核查结果 | `POST /api/runs`。可选固定步骤或模型 Agent，当前工具围绕表格统计 |
| 批量采集 | 输入数据、实验条件和重复次数，输出执行与归档进度 | `POST /api/collection/batches`、`GET /api/batches/{batch_id}` |
| 数据与回放 | 输入公开轨迹或自己归档的记录，建立独立回放 | 数据导入、列表、筛选、标签修订、回放和批量处理均有接口。只有任务定义的评价目录可以浏览 |
| 系统采集 | 保存工具进程的系统调用和 AgentSight 资源采样 | 事件页按来源查询。`GET /api/runs/{run_id}/resources`返回已完成采集的进程 RSS 峰值与样本数 |
| 证据定位 | 选用整理、关联、检测、检索或归因方法，输出方法结果及证据编号 | `GET /api/algorithms`和`POST /api/runs/{run_id}/stages`。Who&When、R-Judge、AgentRx 归因与风险基线主要使用应用记录 |
| 比较与处置 | 对比同次执行的不同方法，登记复核或受控重试 | `GET /api/runs/{run_id}/comparison`、`GET /api/runs/{run_id}/observation`。处置范围见安全演示说明 |
| 报告与原文 | 下载 Markdown 报告、JSON 原始事件和已生成的统计 CSV | `report`、`export`和`artifacts/report.csv`分别提供三种文件 |

Linux RSS 是一个进程在采样时占用的常驻内存。工作台按进程显示峰值，不能合计为整台主机或远端 GPU 的占用。Agent 在一次任务中会携带历史消息和工具返回。跨任务长期记忆目前没有独立存储和检索接口。

安全演示使用 R-Judge 等历史轨迹。现场任务的 OS 与内存来自实际采集。AgentDojo、AgentHarm、XSTest、OR-Bench 的目录条目尚未在本平台逐条执行。现有 Agent-SafetyBench 和 WorkBench 材料以已有配对记录形式登记，详见数据说明。数据集选用取决于要验证的能力，没有统一指定数据集。

应用与 OS 归因的接入位置为 `diagnose`。当前用 `run_id`、`call_id` 和 PID 关联现场证据。比较页可按同一次执行切换输入证据范围。受控授权放行、规则拦截与 Linux 权限拒绝均有实际记录。密码学签名与长期记忆属于设计预留。

## 本次现场验证

cxw-745 上的 DeepSeek Agent 读取 Iris 输入，调用查看、统计与核查工具，生成三组各 50 条的 CSV。该次执行采集了 11,075 条系统事件和 7 条资源样本，报告核对通过并保存到数据集。Opik 记录了三次模型调用，工作台可查看其中的输入、输出和用量。

现场执行编号为 `3a8f66afdb214464986fa7a24044fa63`。历史回放、批次和模型调用可以分别检查。安全和归因效果需要用各自的带标签案例衡量。[真实案例](https://cxw745.github.io/agent-observatory/#cases)
