# Agent Observatory

一个在浏览器中查看 Agent 执行过程、管理安全数据、分析风险来源的实验平台。工作台部署在 cxw-745，公开演示发布在 GitHub Pages。

可以导入公开案例回放，也可以让 Agent 实际读取 CSV、查询参考服务和生成报告。系统在同一次执行中关联应用记录、工具调用和 Linux 证据。六个处理环节可以分别选择方法。

## 从这里开始

- 看产品架构、白皮书、风险分类和四类真实案例。[打开公开演示](https://cxw745.github.io/agent-observatory/) · [算法评估展示位](https://cxw745.github.io/agent-observatory/#evaluation)
- 在 cxw-745 创建现场任务、查看原文和运行算法。通过 SSH 转发访问。[打开工作台](http://127.0.0.1:18765/) · [打开 Opik](http://127.0.0.1:18766/) · [部署与访问说明](docs/operations.md)
- 接入自己的检测、归因或证据处理算法。[算法接入步骤](docs/algorithms.md)

## 页面与功能

| 页面 | 可以完成的操作 |
| --- | --- |
| 运行总览 | 查看数据数量、近期任务、采集配置和方法数量 |
| 审计架构 | 查看原图六环节和五层的连线，按开源、自研与适配查看分工，进入对应模块验收 |
| 数据集管理 | 导入JSON或CSV、查看原文、修改分类与标签、批量运行 |
| 执行与处理 | 固定步骤、Agent 或批量采集。查看应用轨迹、系统事件、资源样本和原文，归档并回放 |
| 算法结果比较 | 在同一执行上比较所选方法和证据范围，查看标签命中、耗时及模型用量 |
| Opik 观测 | 在站内查看真实项目指标、近七日追踪量、模型与工具调用时间线。按需打开 Opik 原始项目或轨迹 |
| 方法与来源 | 查看方法版本、论文、工具文档和对应代码 |

六个环节分别为：数据整理与筛选、跨层关联、风险与异常检测、证据检索、故障归因与定位、响应处置。当前登记12项方法，包括Who&When、AgentRx、R-Judge，以及筛选、关联、BM25检索和处置方法。

## 启动条件

- Python 3.12及以上、Node.js 20.19及以上、npm。
- 需要运行模型方法时，配置DeepSeek API凭据。
- 现场系统采集需要Linux和strace。AgentSight还需要相应内核支持和采集权限。
- macOS可以运行后端、数据管理、案例回放和诊断；Linux现场采集在实验机上执行。

在项目目录安装依赖、准备公开数据：

```bash
mkdir -p .work/runtime
export TMPDIR="$PWD/.work/runtime"
test -f .env || cp .env.example .env
uv sync --locked
uv run python -m scripts.prepare_sources
uv run python -m scripts.seed_data
```

基础数据包括 R-Judge 原始安全记录、Who&When 原版案例和 Iris 输入表。[论文基准与导入](docs/trajectory-benchmarks.md)

内置模型算法使用服务器默认 DeepSeek。单次现场 Agent 任务也可自填兼容 API。[部署与凭据配置](docs/operations.md)

构建前端并启动服务：

```bash
cd frontend
npm ci
npm run build
cd ..
uv run python -m uvicorn backend.main:app --host 127.0.0.1 --port 8765
```

浏览器访问`http://127.0.0.1:8765`，接口说明在`http://127.0.0.1:8765/docs`。

## 文档索引

| 文档 | 内容 |
| --- | --- |
| [需求与实现说明](需求与实现说明.md) | 产品范围、输入输出、验收条件 |
| [研究与产品实施方案](研究与产品实施方案.md) | 当前程序结构、算法接口与运行方式 |
| [原图与系统架构](docs/architecture.md) | 原架构图的对应关系、采用的技术及能力范围 |
| [部署、数据与产品说明](docs/product-walkthrough.md) | 服务器分工、数据质量、Opik页面与Agent审计区别 |
| [安全演示说明](docs/security-demo.md) | 安全案例、已验证功能、现场采集的后续内容 |
| [接口与演示范围](docs/interface-audit.md) | 现场任务、历史回放、进程内存及已提供的接口 |
| [全链路审计 SVG](frontend/public/audit-chain.svg) | 六环节、五层结构与流程连线，标明开源、自研、适配和设计预留 |
| [现成平台复用](docs/platform-reuse.md) | Opik复用范围、接口分工和不调用模型的验证安排 |
| [部署与演示](docs/operations.md) | 服务器部署、模型连接、演示与验证命令 |
| [现场采集与跨层证据](docs/cross-layer-collection.md) | 手动执行、批量采集、Opik 内嵌与算法比较 |
| [算法接入](docs/algorithms.md) | 六个环节怎样接入和替换算法 |
| [论文基准与导入](docs/trajectory-benchmarks.md) | Who&When Pro、TrajErrBench、AgentRx、HINTBench、ATBench 等来源及实际导入范围 |
| [数据管理](docs/data.md) | 数据格式、来源、标签和采集记录 |
| [引用、开源组件与实现索引](docs/sources.md) | 白皮书、预印本、工具文档、固定版本及代码位置 |
| [架构资料核查](架构资料核查.md) | 白皮书与公开架构资料 |

## Opik接入

Opik 与任务服务分别运行。平台使用官方 Python SDK 同步调用、数据集与实验结果。单次任务处理后可自动同步，批量采集归档后可以按条同步。在工作台顶部打开「观测看板」，选择一条追踪，即可查看调用时间线、输入、输出和报错。通过「查看原始轨迹」打开 Opik 原生页面。

```bash
bash scripts/prepare_opik_source.sh
bash scripts/manage_opik.sh pull
bash scripts/manage_opik.sh up --detach --no-build --pull never
```

上述命令需要Linux容器运行工具。部署配置将Opik页面绑定在`127.0.0.1:8766`，不生成示例数据。启用后在任务服务配置`OBS_OPIK_URL=http://127.0.0.1:8766/api`。配置及验证范围见[现成平台复用说明](docs/platform-reuse.md)。

## 代码索引

| 位置 | 职责 |
| --- | --- |
| [`backend/main.py`](backend/main.py) | HTTP 接口、模型网关和报告导出 |
| [`backend/collection.py`](backend/collection.py) | 现场任务、批量采集和归档 |
| `backend/store.py` | SQLite保存与查询 |
| `backend/datasets.py` | 数据导入、标签和独立回放 |
| `backend/jobs.py` | 后台任务与状态 |
| `backend/execution/` | Agent运行、工具执行与系统采集 |
| [`backend/stages/`](backend/stages/) | 各环节的方法及登记接口 |
| [`backend/integrations/`](backend/integrations/) | 上游算法的输入输出转换 |
| [`backend/observation.py`](backend/observation.py) | Opik 同步、项目指标与追踪明细读取 |
| [`frontend/src/references.ts`](frontend/src/references.ts) | 架构参考、论文与方法代码链接 |
| `frontend/src/` | 完整平台与公开演示页面 |
| `vendor/AgentRx/` | 随项目保留的MIT许可源码及本地模型适配 |
| `scripts/`、`checks/`、`tests/` | 安装、数据准备、真实检查和测试 |

## 公开演示

GitHub Pages 提供可点选的全链路架构、OWASP 风险分类和四类真实案例。可以查看 DeepSeek 在 Iris 任务中采到的系统调用、受控权限对照、R-Judge 历史风险判断，以及 Who&When 归因结果。现场执行、采集和算法运行在实验平台完成。[打开公开演示](https://cxw745.github.io/agent-observatory/) · [架构 SVG](frontend/public/audit-chain.svg)

`npm run build:demo` 构建 GitHub Pages 所需的 `frontend/dist-demo`。自动发布配置在 `.github/workflows/pages.yml`。在服务器运行 `npm run build:server` 同时构建工作台和展示页，可通过 SSH 转发访问。[服务器上的展示页](http://127.0.0.1:18765/agent-observatory/)

## 验证

```bash
uv run pytest --basetemp=.work/pytest
cd frontend
npm run build:server
```

完整工作台浏览器检查使用已导入数据和已采集样本的 cxw-745。公开页检查可以从任何已部署的同版静态页面执行。平台记录程序状态与算法评价两项结果。[验证入口和覆盖范围](docs/operations.md#验收清单)

实验文件、数据库、模型请求、凭据和工作汇报保留在本地，Git忽略规则已包含对应目录。服务器接口绑定本机地址，通过SSH连接访问。
