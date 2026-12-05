# 论文基准与算法接入

| 来源 | cxw-745 中的数据 | 可做的评价与现有算法 |
| --- | --- | --- |
| Who&When | 184 条，分为 58 条人工案例和 126 条算法生成案例 | 用责任 Agent 与错误步骤标签评价故障归因。已接入作者 `ag2tracer` 的 All-at-Once、Step-by-Step 和 Binary Search |
| Who&When Pro | 6,257 条文本轨迹，覆盖 16 个文本来源。作者报告全量 12,326 条，另含图像、界面和视频 | 保留各框架的原始责任 Agent、错误位置和错误类型。可回放和筛选，Pro 作者的评分规则仍待接入 |
| TrajErrBench | 400 条 τ²-Bench 中文轨迹。作者全量 486 条，另外有 86 条软件维护轨迹 | 保留中文交互和作者标注的关键错误步骤。同一案例的英文版本不重复计数 |
| AgentErrorBench | ALFWorld 100 条，WebShop 50 条。作者报告共 200 条，另有 GAIA 50 条 | 可回放虚拟家务和模拟购物任务，保留关键错误步骤 |
| AgentRx | Magentic-One 44 条，零售客服 29 条。论文报告共 170 条 | 保留原始故障标注和回放步骤。已接入 AgentRx 诊断模块。Hugging Face 全量包需要账户访问权限 |
| HINTBench | 测试文件 536 条、验证文件 80 条、重建风险文件 30 条，共 646 条 | 提供轨迹级风险标签。源文件提供的风险位置继续保留 |
| ATBench | 同一发布中的 503 条安全轨迹对照、497 条风险标签目录 | 安全轨迹可回放。风险目录提供原始编号和标签，当前可回放数据用于检查安全轨迹误报 |
| AttriGuard | 论文使用 AgentDojo 与 ASB。作者在 Zenodo 发布代码与实验材料 | 适合参考运行时工具调用归因和拦截。现有工作台的 `diagnose` 主要分析已经保存的轨迹。尚未将 AttriGuard 接入工具拦截 |

HINTBench 论文 v2 报告 596 条，仓库首页另列 709 条。固定提交中的三个公开文件合计 646 条，按文件分别显示。历史轨迹按来源步骤归档。HINTBench 的 `action` 字段只标记该步骤记录了工具动作。

Who&When Pro 的文本数据固定为 Hugging Face 版本 `0bd196c8a040841c4ae167ab33cc8151de246f1f`，许可为 CC BY 4.0。作者标签与执行记录分别保存。工作台位置使用统一编号，原作者的轮次、步骤和位置保留在标签与事件字段中。[作者数据](https://huggingface.co/datasets/Leoxx/whowhen_pro) · [作者项目页](https://whowhenpro.github.io/)

归因模块统一输出原因、步骤、组件与证据编号。每项算法独立登记，后续可以在 `diagnose` 中加入读取同次 OS 证据的算法。运行与评价分别保存，作者的正确标签不进入模型输入。Who&When 与 AgentRx 代码已接入，旧模型实验与新的 DeepSeek 实验各自保留模型名。

## 实验机上的来源版本

| 源文件 | 固定版本 | 工作目录 |
| --- | --- | --- |
| AgentRx GitHub `data/magentic_dataset/` 与 `data/ground_truth/magentic_one_ground_truth.json` | `7a18c79708e7671be15124460f4f7296107c2a55` | `.work/paper-review/AgentRx/data` |
| HINTBench GitHub `data/hintbench.json`、`data/hintbench_val.json` | `1210cd54ebc9b0a1f3a9c4ff122705b7b3cb208b` | `.work/paper-review/` |
| ATBench Hugging Face `ATBench/test.json` | `4476ef92ed8f85c8d58d8a5b9dfdf55aa7893138` | `.work/paper-review/atbench_test.json` |

准备源文件后，在运行中的服务器平台上导入并检查：

```bash
.venv-platform/bin/python -m scripts.import_trajectory_benchmarks
.venv-platform/bin/python -m checks.verify_trajectory_benchmarks
```

扩充数据使用 `scripts.import_extended_benchmarks`。脚本读取 `.work/paper-review/` 中固定版本的文本轨迹和源文件。Who&When Pro 的 `data/text.jsonl` 放在 `WhoWhenPro/text.jsonl`。TrajDebug、HINTBench 和 AgentRx 的数据目录分别放在 `TrajDebug-data/`、`HINTBench-current/` 和 `AgentRx-upstream/`。来源版本登记在脚本中。

```bash
.venv-platform/bin/python -m scripts.import_extended_benchmarks
.venv-platform/bin/python -m checks.verify_extended_benchmarks
```

论文与来源：[HINTBench 论文](https://arxiv.org/html/2604.13954v2) · [HINTBench 仓库](https://github.com/Jiacheng-31/HINTBench) · [AgentRx](https://github.com/microsoft/AgentRx) · [ATBench 数据](https://huggingface.co/datasets/AI45Research/ATBench) · [AttriGuard 论文](https://arxiv.org/html/2603.10749) · [AttriGuard 公开材料](https://zenodo.org/records/20308739)。
