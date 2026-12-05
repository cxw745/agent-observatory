# 论文基准与算法接入

| 来源 | cxw-745 中的数据 | 可做的评价与现有算法 |
| --- | --- | --- |
| Who&When | 184 条，分为 58 条人工案例和 126 条算法生成案例 | 用责任 Agent 与错误步骤标签评价故障归因。已接入作者 `ag2tracer` 的 All-at-Once、Step-by-Step 和 Binary Search |
| AgentRx | 作者 GitHub 的 Magentic-One 44 条，包含原始故障标注 | 已接入作者的静态约束、动态约束、违规检查与诊断模块。原作者步骤从 1 开始，平台显示从 0 开始，适配时统一映射 |
| HINTBench | 固定提交的测试文件 536 条和验证文件 80 条，分别保存 | 提供轨迹级风险标签以及作者风险位置。R-Judge 可用作二分类基线。作者的多风险步骤评分仍需单独接入 |
| ATBench | 新版 1,000 条发布数据中的 503 条安全轨迹对照 | 可以回放并检查误报。当前导入的对照组只支持评价安全轨迹，不能据此计算整体准确率或风险召回率 |
| AttriGuard | 论文使用 AgentDojo 与 ASB。作者在 Zenodo 发布代码与实验材料 | 适合参考运行时工具调用归因和拦截。现有工作台的 `diagnose` 主要分析已经保存的轨迹。尚未将 AttriGuard 接入工具拦截 |

HINTBench 论文 v2 报告 596 条，仓库首页另列 709 条。平台固定仓库版本并记录实际两个文件的数量。历史轨迹只用于分析，按来源步骤归档，系统调用和内存保持缺失。HINTBench 的 `action` 单独字段在工作台只标明该步骤记录了工具动作。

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

论文与来源：[HINTBench 论文](https://arxiv.org/html/2604.13954v2) · [HINTBench 仓库](https://github.com/Jiacheng-31/HINTBench) · [AgentRx](https://github.com/microsoft/AgentRx) · [ATBench 数据](https://huggingface.co/datasets/AI45Research/ATBench) · [AttriGuard 论文](https://arxiv.org/html/2603.10749) · [AttriGuard 公开材料](https://zenodo.org/records/20308739)。
