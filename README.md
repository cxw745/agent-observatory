# Agent Observatory

一个在浏览器中查看Agent执行过程、管理安全数据、分析风险来源的实验平台。主要开发、调试与部署环境为cxw-745，本地保存代码与文档备份。

可以导入公开案例重新分析，也可以让Agent实际读取CSV、查询参考服务、生成报告，同时记录工具调用和Linux系统调用。六个处理环节分别管理，后续可以替换其中任意一个算法。

## 页面与功能

| 页面 | 可以完成的操作 |
| --- | --- |
| 运行总览 | 查看数据数量、近期任务、采集配置和方法数量 |
| 数据集管理 | 导入JSON或CSV、查看原文、修改分类与标签、批量运行 |
| 执行与处理 | 创建现场任务或回放，运行六个环节，查看系统事件及关联关系，下载有归档的 strace 原文 |
| 算法结果比较 | 比较同一记录上的诊断、耗时、模型调用和token用量 |
| 方法与来源 | 查看每项方法的来源、版本和参数 |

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
uv sync --locked
uv run python -m scripts.prepare_sources
uv run python -m scripts.seed_data
cp .env.example .env
```

在服务器`.env`中配置`OBS_DEEPSEEK_API_KEY`。默认导入R-Judge的571条原始安全记录、Who&When的184条案例和一个Iris输入案例，分别分类。既有实验配对数据通过`--paired-directory`单独导入。论文轨迹数据与下载版本见[基准与算法接入](docs/trajectory-benchmarks.md)。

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
| [全链路审计 SVG](frontend/public/audit-chain.svg) | 六环节与五层结构，标明 Demo 功能、Linux 证据源和设计预留 |
| [现成平台复用](docs/platform-reuse.md) | Opik复用范围、接口分工和不调用模型的验证安排 |
| [部署与演示](docs/operations.md) | 服务器部署、模型连接、演示与验证命令 |
| [现场采集与跨层证据](docs/cross-layer-collection.md) | 手动执行、批量采集、Opik 内嵌与算法比较 |
| [算法接入](docs/algorithms.md) | 六个环节怎样接入和替换算法 |
| [基准与算法接入](docs/trajectory-benchmarks.md) | Who&When、AgentRx、HINTBench、ATBench与AttriGuard的用途 |
| [数据管理](docs/data.md) | 数据格式、来源、标签和采集记录 |
| [开源组件](docs/sources.md) | 来源、固定版本、使用方式和许可证 |
| [架构资料核查](架构资料核查.md) | 白皮书与公开架构资料 |

## Opik接入

Opik与任务服务分别运行。使用固定版本2.4.5，数据集和实验结果通过官方Python SDK写入。任务成功或失败后自动同步，也可以在工作台点击“写入Opik”。同步成功后可打开Opik项目，并通过执行编号回到原始证据。

```bash
bash scripts/prepare_opik_source.sh
bash scripts/manage_opik.sh pull
bash scripts/manage_opik.sh up --detach --no-build --pull never
```

上述命令需要Linux容器运行工具。部署配置将Opik页面绑定在`127.0.0.1:8766`，不生成示例数据。启用后在任务服务配置`OBS_OPIK_URL=http://127.0.0.1:8766/api`。配置及验证范围见[现成平台复用说明](docs/platform-reuse.md)。

## 代码索引

| 位置 | 职责 |
| --- | --- |
| `backend/main.py` | HTTP接口、模型调用记录和报告导出 |
| `backend/store.py` | SQLite保存与查询 |
| `backend/datasets.py` | 数据导入、标签和独立回放 |
| `backend/jobs.py` | 后台任务与状态 |
| `backend/execution/` | Agent运行、工具执行与系统采集 |
| `backend/stages/` | 六个环节的方法 |
| `backend/integrations/` | 上游诊断代码的输入输出转换 |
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
npm run build
PLATFORM_URL=http://127.0.0.1:8765 npx playwright test
```

测试使用真实公开数据和实际HTTP服务。模型方法还需要运行[真实算法检查](checks/integrate_platform.py)；现场采集和恢复需要运行[现场检查](checks/validate_live.py)。程序完成与算法预测正确分别记录。

实验文件、数据库、模型请求、凭据和工作汇报保留在本地，Git忽略规则已包含对应目录。服务器接口绑定本机地址，通过SSH连接访问。
