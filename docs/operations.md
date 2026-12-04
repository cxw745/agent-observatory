# 部署与演示

## 服务器位置

当前实验部署目录为`/home/ubuntu/agent-observatory`，服务名称为`cxw-agent-observatory.service`，HTTP服务绑定`127.0.0.1:8765`。

模型使用A40-123已有的Qwen3-14B服务。`cxw-745`到该模型的直接访问未通过，实验使用本机SSH转发连接。运行时需要保持连接程序运行。

```bash
bash scripts/start_bridges.sh
```

该程序使用本机配置中的`cxw-745`和`A40-123`连接名称。启动后访问`http://127.0.0.1:18765`。本机18331端口用于模型中转，18765端口用于平台访问；服务器18331端口接收模型转发。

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

## GitHub Pages

Pages发布从公开案例导出的只读展示。它不需要连接实验机。发布前使用`npm run build:demo`构建，`.github/workflows/pages.yml`负责自动发布。页面路径为`/agent-observatory/`。

完整平台有上传文件、启动进程与修改实验资源的能力，目前通过SSH访问。将完整操作页面开放到公网还需要独立的HTTPS服务、登录和访问控制。
