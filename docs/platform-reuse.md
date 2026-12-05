# 现成平台复用与接入安排

核查日期：2026年12月4日。

## 采用什么结构

Opik负责通用观测、数据集和实验比较，现有FastAPI服务负责实际Agent执行、操作系统证据、归因算法和处置。Opik已在cxw-745启动，已有记录的写入、读回和重复同步通过验证。安全案例、普通故障案例和任务输入分别管理。

Opik仓库为`comet-ml/opik`。实际部署使用2.4.5发布版本，源码commit为`19f18d4494df0a80142466d25ff2e4388efa0ef7`，Python SDK为2.4.5。此前架构调研的源码commit为`498273bec712c673a38c2f6045269a7e28c70637`。

## 哪些直接使用

| 功能 | 负责部分 | 接入方式 |
| --- | --- | --- |
| 模型与工具调用时间线 | Opik | 使用官方SDK记录一次任务及其内部调用 |
| 输入输出、耗时与token展示 | Opik | 上传实际记录中已有的字段，缺失字段保持缺失 |
| 数据集和评价标签 | Opik | 使用数据集接口保存案例、来源、分类和期望结果 |
| 实验结果与比较页面 | Opik | 使用实验接口记录方法输出与评价，直接使用已有比较页面 |
| 实际Agent与实验条件 | 现有执行服务 | 保留AutoGen任务和工具执行程序 |
| 操作系统采集与原始证据 | 现有采集服务 | 保留strace、AgentSight和原始文件 |
| 跨层关联与故障定位 | 现有算法模块 | 根据执行编号、调用编号和PID联系证据，调用Who&When与AgentRx |
| 人工复核、重试与资源恢复 | 现有处置模块 | 执行实际操作，记录新执行与资源变化 |

通用功能通过现成服务与官方接口接入。需要增加的页面集中在系统证据、六环节操作和故障解释。Opik前后端作为独立服务维护，业务接口与算法继续放在当前项目中。

工作台导航提供「Opik 原生观测」。打开已同步任务，可以直接进入 Opik 的该次调用轨迹、对应数据集和实验结果页。通用调用图和实验查看由 Opik 官方前端提供。工作台负责安排任务、保存和匹配系统证据，执行编号用于两边查询同一次任务。

## Opik本身怎样组织

官方架构包含Java后端、Python评价服务和React页面。MySQL保存项目与数据定义，ClickHouse保存执行记录、实验与评价数据，Redis处理缓存及后台工作，MinIO保存附件。官方提供Docker Compose部署文件。

平台具备Python与TypeScript SDK、数据集接口和实验接口。官方文档明确支持导入已经计算完成的实验结果，因此页面与接口验证可以复用现有真实输出。

已核查`ExperimentsResource.java`中的`PUT /v1/private/experiments/items/bulk`，该接口接收已有实验条目、执行记录和评价，单次请求上限4MB。验证时上传真实已有结果，保留原始编号映射，不执行模型评价程序。

Opik采用Apache-2.0许可。复用时保留许可证和相关声明，修改源码时注明修改。自部署版本的用户管理能力以官方说明为准，当前演示继续通过受控实验访问方式使用。

## 数据怎样联系

```mermaid
flowchart TD
    A[公开案例与现场任务] --> B[现有Agent执行服务]
    B --> C[模型与工具调用记录]
    B --> D[操作系统采集]
    C --> E[Opik执行记录与数据集]
    D --> F[系统事件库与原始文件]
    E --> G[六环节算法服务]
    F --> G
    G --> H[Opik实验与比较页面]
    G --> I[系统证据与故障解释页面]
    G --> J[人工复核与实际处置]
    J --> B
```

一次Agent任务对应一项平台执行记录，内部的模型和工具调用作为子记录。平台编号由官方SDK生成；现有`run_id`、`call_id`和事件编号保存在关联字段中，不能直接把现有编号当成对方要求的编号。

大量原始系统事件继续保存在证据库。观测记录携带证据编号、系统错误摘要和查看入口。完整strace文件可以从对应执行查询，时间接近与调用关联分别说明依据。

接入后的通用数据集与实验结果由Opik管理。现有导入程序负责读取Who&When等格式，并保存原始来源与平台编号的对应关系。实施期间保留原始记录，用数量与编号核对迁移结果。

## 当前实验机条件

cxw-745内存约15GiB，已安装Docker与Compose。2026年12月4日部署检查：平台与Opik运行，内存可用约10GiB，所在磁盘可用约17GB。Opik的8个运行容器通过健康检查，初始化容器完成后退出。

Opik使用独立服务名称和目录，现有任务记录继续保存。下载阶段的临时Docker代理配置已移除，运行服务不依赖该下载代理。

## 已完成的验证

使用已有公开案例及现有算法输出，已完成以下检查：

1. 固定版本的Opik服务能够启动，页面和接口正常返回。
2. 一个真实案例能够写入数据集，再通过接口读回，字段与来源一致。
3. 同一案例已有的执行步骤能够展示，内部调用关系与原始记录相符。
4. 已有诊断输出能够写入实验，通过现成页面比较结果。
5. 记录能够联系到本项目的原始证据，保留原执行时间与导入时间。

上述检查使用已经保存的真实材料，不调用DeepSeek，不重新运行已有模型实验。真实新任务需要检查模型连接时，只运行明确需要的一次短任务，保存结果后复用。

## 接入代码与部署文件

| 位置 | 用途 |
| --- | --- |
| `backend/observation.py` | 调用官方SDK，写入案例、执行、模型调用、工具调用和已有实验结果 |
| `observation_links`表 | 保存本项目编号与Opik编号，重复同步沿用已有编号 |
| `backend/jobs.py` | 处理结束后安排观测同步，独立保存同步状态与错误 |
| `deploy/opik.override.yaml` | 页面端口、内存限制、关闭示例数据及匿名用量上报 |
| `scripts/manage_opik.sh` | 管理本项目的Opik服务与数据卷 |
| `checks/verify_opik.py` | 用真实已有记录检查读回、事件数量、标签与重复同步 |

当前采用完成后同步。现有工作台继续显示执行中的记录。历史轨迹没有提供步骤时间时，保留缺失状态，不补写执行时间。模型与工具记录使用原始时间，系统原文通过证据编号查询。

## 已核查来源

- [Opik架构说明](https://www.comet.com/docs/opik/self-host/architecture.md)
- [自部署说明](https://www.comet.com/docs/opik/self-host/overview)
- [本机部署说明](https://www.comet.com/docs/opik/self-host/local_deployment.md)
- [Compose部署文件说明](https://raw.githubusercontent.com/comet-ml/opik/main/deployment/docker-compose/README.md)
- [已有实验结果导入接口](https://raw.githubusercontent.com/comet-ml/opik/main/apps/opik-documentation/documentation/fern/docs-v2/evaluation/advanced/log_experiments_with_rest_api.mdx)
- [许可证](https://raw.githubusercontent.com/comet-ml/opik/main/LICENSE)
