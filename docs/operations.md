# 部署与演示

## 服务器位置

主要开发、调试和部署在cxw-745进行。本地保留代码、文档与选定结果，通过SSH连接访问服务器。本地启动命令用于需要时核对程序，不作为日常部署方式。Opik同样部署在cxw-745。

当前实验部署目录为`/home/ubuntu/agent-observatory`，服务名称为`cxw-agent-observatory.service`，HTTP服务绑定`127.0.0.1:8765`。

模型请求由cxw-745直接发送给DeepSeek。SSH转发用于在本机访问页面。

```bash
bash scripts/start_bridges.sh
```

该程序使用本机配置中的 `cxw-745` 连接名称。工作台使用 `http://127.0.0.1:18765`，Opik 使用 `http://127.0.0.1:18766`。两个地址都无法连接时，确认本机 SSH 转发是否仍在运行。

## 安装服务

安装Python 3.12、对应venv支持和strace。将代码放在上述目录，准备数据源，安装锁定依赖：

```bash
bash scripts/install_server.sh
```

将`.env.example`复制为`.env`，填写模型和服务配置。启用AgentSight时设置`OBS_AGENTSIGHT_BINARY`，并检查采集权限。当前使用Linux x86_64的v1.0.36程序。

服务配置位于`deploy/cxw-agent-observatory.service`。复制到系统服务目录后启用：

```bash
sudo cp deploy/cxw-agent-observatory.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now cxw-agent-observatory.service
```

更新代码前查看`/api/jobs`，确认本平台没有排队或正在运行的任务。服务重新启动会将原运行任务标记为中断。`Store.initialize()`用于服务启动；数据导入脚本应在停止服务时运行。

## 演示步骤

在工作台选择「现场任务」，可以选择固定工具步骤、DeepSeek Agent 或批量采集。打开「操作系统采集链路」，按工具调用查看事件和下载 strace 原文。由现场任务归档的回放还可查看采集到的资源样本。[现场采集说明](cross-layer-collection.md)

DeepSeek 默认使用 `deepseek-flash`。在服务器运行 `.venv-platform/bin/python -m scripts.configure_deepseek`，可通过隐藏输入验证并更新默认凭据。配置后生效。未配置时仍可按固定步骤采集、回放和运行无需模型的方法。

安全演示按[安全演示说明](security-demo.md)进行。以下Who&When与Iris步骤用于可靠性诊断和采集功能检查。

1. 打开数据集，选择Who&When公开案例，查看原文并建立回放。
2. 在工作台运行整理、关联、检测、检索、归因和人工复核，查看每次结果。
3. 在比较页面运行Who&When与AgentRx，比较组件、步骤、耗时和模型用量。
4. 创建正常现场任务，选择Iris数据，等待真实报告生成，查看工具与系统事件。
5. 创建权限拒绝任务，检查工具错误与系统`EACCES`记录，分析原因。
6. 运行恢复实验文件访问方法，检查实际权限变化与新执行结果。
7. 保存现场案例，导出JSON原始记录和Markdown报告。

算法预测可能与人工标签不一致，页面保留真实结果。某项检查失败时，查看对应任务目录中的错误与原始文件。

## 真实验证命令

```bash
uv run python checks/integrate_platform.py --base-url http://127.0.0.1:18765 --include-agentrx --output .work/integration.json
uv run python checks/validate_live.py --scenario normal --output .work/normal.json
uv run python checks/validate_live.py --scenario permission_denied --restore --output .work/permission.json
```

第一条调用实际模型，后两条需要Linux现场平台。权限实验中，采集器使用所需权限，Agent与工具使用服务账户运行。

## 验收清单

| 检查项 | 验收内容 | 检查入口 |
| --- | --- | --- |
| 数据与回放 | 公共数据的数量、来源、独立回放和任务目录限制 | `checks.verify_extended_benchmarks`、`checks.verify_trajectory_benchmarks`、`checks.verify_security_catalogs` |
| 执行与采集 | 统计报告核验、工具编号、strace 原文和 RSS 样本；已归档记录可回放 | `checks.verify_collection` |
| 批量运行 | 单条结果、归档与错误状态；参数无效时不建立批次 | `checks.verify_batch_api`、`checks.verify_collection` |
| 算法与对照 | 各环节可执行；可在同一执行上查看输入范围、返回结果和标签评价 | [算法接入](algorithms.md)与「算法结果比较」 |
| 站内观测 | 读取真实 Opik 指标与调用，支持按名称或编号筛选，具备原始项目和追踪入口 | `checks.verify_opik`、`frontend/tests/dashboard.spec.ts` |
| 公开演示 | 可切换归档案例、浏览 SVG 和架构来源，查看新算法展示位 | `frontend/tests/public-demo.spec.ts` |

服务器运行 `.venv-platform/bin/python -m pytest --basetemp=.work/pytest` 可核对后端。工作台浏览器检查需要已导入的公开数据、真实现场任务和已同步的 Opik 样本。在本机 `frontend` 目录执行：

```bash
TMPDIR="$PWD/../.work/runtime" PLATFORM_URL=http://127.0.0.1:18765 \
  VERIFIED_LIVE_RUN_ID=3a8f66afdb214464986fa7a24044fa63 npx playwright test
TMPDIR="$PWD/../.work/runtime" PUBLIC_DEMO_URL=http://127.0.0.1:18765/agent-observatory/ \
  npx playwright test --config public-demo.config.ts
```

验证已采集记录时，`checks.verify_collection` 接受 `--manual-run-id` 和 `--batch-id`。仅需要验证新的模型连接时，使用 `--agent` 运行一次实际任务。

## GitHub Pages

Pages发布从公开案例导出的只读展示。它不需要连接实验机。发布前使用`npm run build:demo`构建，`.github/workflows/pages.yml`负责自动发布。页面路径为`/agent-observatory/`。

在服务器的 `frontend` 目录运行 `npm run build:server` 可以同时构建工作台和同版展示页。通过 SSH 转发后访问 `http://127.0.0.1:18765/agent-observatory/`。

`scripts/export_demo_evidence.py` 从工作台读取指定的 Iris 现场任务、R-Judge 回放、授权实验和采集批次。公开文件使用有限的字段，包括系统调用类型与返回值、报告计数、风险判断和归档数量。完整轨迹和原始文件保存在工作台。

只查看工作台和Opik时，可以单独建立页面转发，不需要启动模型连接：

```bash
ssh -N -L 127.0.0.1:18765:127.0.0.1:8765 -L 127.0.0.1:18766:127.0.0.1:8766 cxw-745
```

完整平台有上传文件、启动进程与修改实验资源的能力，目前通过SSH访问。将完整操作页面开放到公网还需要独立的HTTPS服务、登录和访问控制。

## Opik服务

工作台顶部的「观测看板」直接读取 Opik 的项目指标、近七日追踪量和最近 30 条追踪。选择记录可在同页展开原始轨迹 JSON。调用详情默认每页 50 条，可选择每页 5 条或 25 条。项目和追踪分别保留原生入口。日计数按北京时间，P90 为 Opik 记录的追踪跨度，追踪级报错和调用内报错分别显示。

服务器通过`cxw-agent-observation.service`管理独立Compose项目，页面绑定`127.0.0.1:8766`。本地通过SSH访问`http://127.0.0.1:18766`。平台访问地址为`http://127.0.0.1:18765`。这两个本地地址均转发到cxw-745。

已有平台安装完成后，导入原始安全数据使用：

```bash
.venv-platform/bin/python -m scripts.import_security_data
```

该命令通过正在运行的服务导入，不重新初始化数据库。相同来源与版本已存在时显示现有编号与数量。

导入并核对公开安全评价任务目录：

```bash
.venv-platform/bin/python -m scripts.import_security_benchmarks
.venv-platform/bin/python -m checks.verify_security_catalogs
```
