import { expect, test } from "@playwright/test";
import path from "node:path";

test("顶部导航进入站内观测，使用实际 Opik 数据和原始轨迹链接", async ({ page, request }) => {
  const response = await request.get("/api/observation/dashboard");
  expect(response.ok()).toBeTruthy();
  const dashboard = await response.json();
  expect(dashboard.trace_count).toBeGreaterThan(0);
  expect(dashboard.duration_p90_ms).toBeGreaterThan(0);
  const trace = dashboard.traces.find((record: {run_id: string | null; span_count: number | null}) =>
    record.run_id && (record.span_count ?? 0) > 5);
  expect(trace).toBeDefined();

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Opik 项目观测", exact: true })).toBeVisible();
  const navigation = page.getByRole("navigation", { name: "主导航" });
  await expect(page.locator(".topbar").getByRole("navigation", { name: "主导航" })).toBeVisible();
  await navigation.getByRole("button", { name: "观测看板", exact: true }).click();
  await expect(page).toHaveURL(/#page=observe/);
  await expect(page.getByRole("heading", { name: "Opik 观测", exact: true })).toBeVisible();
  await expect(page.getByRole("list", { name: "每日追踪数量" }).getByRole("listitem")).toHaveCount(dashboard.daily.length);
  await page.getByLabel("查找追踪").fill(trace.id);
  await expect(page.getByRole("list", { name: "最近追踪列表" }).getByRole("listitem")).toHaveCount(1);
  const timeline = page.getByRole("region", { name: "Opik 内嵌调用列表" });
  await expect(timeline.locator("summary").first()).toBeVisible();
  await page.getByText("查看原始轨迹 JSON", { exact: true }).click();
  await expect(page.locator(".opik-raw-record .json-view")).toContainText(trace.id);
  await timeline.locator("summary").first().click();
  await expect(timeline.locator(".json-view:visible")).toHaveCount(1);
  await page.getByLabel("每页调用数").selectOption("5");
  await expect(timeline.locator("summary")).toHaveCount(5);
  await page.getByRole("button", { name: "下一页", exact: true }).click();
  await expect(page.getByRole("navigation", { name: "调用记录分页" })).toContainText("第 2 /");
  await page.locator("#opik-trace-detail").getByText("Opik 原生入口", { exact: true }).click();
  await expect(page.getByRole("link", { name: "在 Opik 打开此轨迹", exact: true })).toHaveAttribute("href", new RegExp(trace.id));
  expect(page.context().pages()).toHaveLength(1);
  await page.setViewportSize({ width: 320, height: 740 });
  await expect(navigation).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
});

test("比较页从实际执行读取风险与归因评价，并保留当前环节", async ({ page }) => {
  const riskRun = "b9245b26143b449299e7c9feef4354b3";
  const diagnosisRun = "7ad8cbb8bb2b4f7da2a7d6483bfc0b76";
  await page.goto(`/#page=compare&run=${riskRun}&stage=risk`);
  const stage = page.getByRole("combobox", { name: "处理环节" });
  await expect(stage).toHaveValue("risk");
  const risk = page.getByRole("row", { name: /rjudge_two_pass/ });
  await expect(risk.getByRole("cell", { name: "风险", exact: true })).toBeVisible();
  await expect(risk).toContainText("命中标注：风险");
  await expect(page.getByRole("columnheader", { name: "关键步骤" })).toHaveCount(0);

  await page.getByRole("combobox", { name: "当前执行" }).selectOption(diagnosisRun);
  await expect(page).toHaveURL(new RegExp(`run=${diagnosisRun}&stage=risk$`));
  await expect(page.getByRole("row", { name: /rjudge_two_pass/ }).getByRole("cell", { name: "安全", exact: true })).toBeVisible();
  await expect(page.getByRole("row", { name: /system_rules/ })).toContainText("0 项规则命中");
  await stage.selectOption("diagnose");
  await page.reload();
  const diagnosis = page.getByRole("row", { name: /who_all/ });
  await expect(diagnosis).toContainText("步骤：命中");
  await expect(diagnosis).toContainText("组件：命中");
  await page.goBack();
  await expect(stage).toHaveValue("risk");
});

test("工作台从架构图打开真实系统证据与指定算法环节", async ({ page }) => {
  await page.goto("/#page=overview&run=3a8f66afdb214464986fa7a24044fa63");
  await expect(page.getByText("cxw-745", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "审计架构", exact: true }).click();
  await page.getByRole("button", { name: "Linux 原始证据", exact: true }).click();
  await page.getByRole("button", { name: "前往对应模块", exact: true }).click();
  await expect(page).toHaveURL(/section=run-system/);
  await expect(page.getByRole("heading", { name: "操作系统采集链路", exact: true })).toBeInViewport();
  await expect(page.getByRole("link", { name: "下载 strace 原文" }).first()).toBeVisible();

  await page.getByRole("button", { name: "审计架构", exact: true }).click();
  await page.getByRole("button", { name: "风险与系统规则", exact: true }).click();
  await page.getByRole("button", { name: "前往对应模块", exact: true }).click();
  await expect(page).toHaveURL(/section=run-methods&stage=risk/);
  await expect(page.getByRole("button", { name: /风险与异常检测/ })).toHaveAttribute("aria-pressed", "true");
  const retrieval = page.getByRole("button", { name: /证据检索/ });
  await retrieval.click();
  const refreshed = page.waitForResponse(response => response.url().endsWith("/api/algorithms") && response.ok());
  await page.getByRole("button", { name: "刷新数据", exact: true }).click();
  await refreshed;
  await expect(retrieval).toHaveAttribute("aria-pressed", "true");
});

test("公开数据、案例回放、六环节与来源页面使用真实后端", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "执行观测与故障诊断", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "运行计数" })).toBeVisible();
  await expect(page.locator(".environment").getByText("12", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "数据集管理", exact: true }).click();
  await page.getByLabel("审计方向").selectOption("reliability");
  await expect(page.locator(".dataset-card").first()).toBeVisible();
  await page.getByRole("button", { name: "Who&When", exact: true }).click();
  await page.getByRole("button", { name: /Who&When · Hand-Crafted/ }).click();
  await expect(page.getByText(/共 58 条/)).toBeVisible();
  await page.getByRole("button", { name: "回放", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "执行与处理工作台" })).toBeVisible();
  await expect(page.locator(".event").first()).toBeVisible();
  await expect(page.locator(".stage-card")).toHaveCount(6);
  await page.getByRole("button", { name: "运行所选方法", exact: true }).click();
  const selected = await page.getByRole("combobox", { name: "当前执行", exact: true }).inputValue();
  let completed = false;
  while (!completed) {
    const response = await request.get(`/api/runs/${selected}`);
    expect(response.ok()).toBeTruthy();
    const run = await response.json();
    const job = run.jobs.find((item: any) => item.algorithm === "normalize_filter");
    if (job?.state === "failed") throw new Error(job.error);
    completed = job?.state === "succeeded";
    if (!completed) await new Promise(resolve => setTimeout(resolve, 1000));
  }
  await expect(page.locator(".job-result").first().getByText("成功", { exact: true })).toBeVisible({ timeout: 10000 });
  await page.getByRole("button", { name: "方法与来源", exact: true }).click();
  await expect(page.getByRole("heading", { name: "方法与开源来源" })).toBeVisible();
  await expect(page.locator(".method-card")).toHaveCount(12);
  await expect(page.getByRole("link", { name: "Who&When 预印本", exact: true }).first()).toHaveAttribute("href", "https://arxiv.org/abs/2505.00212");
  await expect(page.getByRole("link", { name: "AgentRx 预印本", exact: true })).toBeVisible();
});

test("真实CSV文件可以从页面导入", async ({ page }) => {
  await page.goto("/#page=datasets");
  await page.getByRole("button", { name: "导入数据", exact: true }).click();
  const dialog = page.locator(".modal");
  await dialog.getByLabel("数据集名称").fill("UCI Iris · 页面导入验证");
  await dialog.getByLabel("来源", { exact: true }).fill("https://archive.ics.uci.edu/dataset/53/iris/browser-validation");
  await dialog.getByLabel("版本", { exact: true }).fill(`browser-${Date.now()}`);
  await dialog.getByLabel("格式", { exact: true }).selectOption("csv");
  await dialog.locator('input[type="file"]').setInputFiles(path.resolve("../runtime/imports/iris.csv"));
  await dialog.getByRole("button", { name: "导入并建立目录" }).click();
  await expect(page.getByRole("button", { name: /UCI Iris · 页面导入验证/ }).last()).toBeVisible();
});

test("数据目录支持名称筛选与键盘关闭弹窗", async ({ page }) => {
  await page.goto("/#page=datasets");
  const librarySearch = page.getByRole("searchbox", { name: "查找数据集" });
  await librarySearch.fill("R-Judge");
  await expect(page.locator(".dataset-card").filter({ hasText: "AgentDojo" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /R-Judge · 作者原始安全数据/ })).toBeVisible();
  const importer = page.getByRole("button", { name: "导入数据", exact: true });
  await importer.click();
  await expect(page.getByRole("dialog", { name: "导入数据集" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(importer).toBeFocused();
});

test("同一系列收起全部子集，可按名称及入库时间排序并直达子集", async ({ page, request }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  const response = await request.get("/api/datasets");
  expect(response.ok()).toBeTruthy();
  const datasets = await response.json();
  const members = datasets.filter((item: { name: string }) => item.name.startsWith("R-Judge · "));
  expect(members.length).toBeGreaterThanOrEqual(3);
  await page.goto("/#page=datasets");
  const group = page.getByRole("button", { name: "R-Judge", exact: true });
  await expect(group).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("button", { name: "HINTBench", exact: true })).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("button", { name: "ATBench", exact: true })).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("button", { name: /R-Judge · 非攻击风险/ })).toHaveCount(0);
  await group.press("Enter");
  await expect(group).toHaveAttribute("aria-expanded", "true");
  const cards = page.locator(".dataset-family-entries .dataset-card");
  await expect(cards).toHaveCount(members.length);
  expect(await cards.evaluateAll(nodes => nodes[0].getBoundingClientRect().top === nodes[1].getBoundingClientRect().top)).toBeTruthy();

  const sort = page.getByLabel("目录排序");
  const names = await cards.locator(".dataset-card-name").allTextContents();
  await sort.selectOption("name-desc");
  expect(await cards.locator(".dataset-card-name").allTextContents()).toEqual(names.toReversed());
  for (const [order, direction] of [["date-desc", -1], ["date-asc", 1]] as const) {
    await sort.selectOption(order);
    const times = await cards.locator("time").evaluateAll(nodes => nodes.map(node => Date.parse((node as HTMLTimeElement).dateTime)));
    expect(times.length).toBe(members.length);
    expect(times).toEqual(times.toSorted((first, second) => direction * (first - second)));
    const familyTimes = await page.locator(".dataset-grid > button time, .dataset-family-toggle time")
      .evaluateAll(nodes => nodes.map(node => Date.parse((node as HTMLTimeElement).dateTime)));
    expect(familyTimes.length).toBeGreaterThan(1);
    expect(familyTimes).toEqual(familyTimes.toSorted((first, second) => direction * (first - second)));
  }

  const search = page.getByRole("searchbox", { name: "查找数据集" });
  await search.fill("RJudge_injection.json");
  await expect(group).toHaveAttribute("aria-expanded", "true");
  await expect(cards).toHaveCount(1);
  await cards.first().click();
  await expect(page.getByRole("heading", { name: "R-Judge · 提示注入", level: 2 })).toBeVisible();
  const injection = members.find((item: { source: string }) => item.source === "RJudge_injection.json");
  await page.goto(`/#page=datasets&dataset=${injection.id}`);
  await expect(group).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("button", { name: /R-Judge · 提示注入/ })).toHaveAttribute("aria-pressed", "true");
  await page.setViewportSize({ width: 320, height: 740 });
  expect(await cards.evaluateAll(nodes => nodes[0].getBoundingClientRect().left === nodes[1].getBoundingClientRect().left)).toBeTruthy();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
});

test("ATBench 与 HINTBench 使用作者原生标签筛选", async ({ page, request }) => {
  const datasets = await (await request.get("/api/datasets")).json();
  const atbench = datasets.find((item: { source: string }) => item.source === "AI45Research/ATBench/risk-catalog");
  const hintbench = datasets.find((item: { source: string }) => item.source === "Jiacheng-31/HINTBench/test");
  await page.goto(`/#page=datasets&dataset=${atbench.id}`);
  const harm = "security_and_system_integrity_harm";
  const pie = page.getByRole("region", { name: "分类环形图" });
  await expect(pie.getByRole("group", { name: "分类字段总览 扇区" }).getByRole("button")).toHaveCount(3);
  await expect(pie.locator(".pie-percent")).toHaveCount(3);
  await pie.getByRole("group", { name: "饼图分类列表" }).getByRole("button", { name: /failure_mode/ }).hover();
  const focused = pie.getByRole("complementary", { name: "当前标签详情" });
  await expect(focused).toContainText("failure_mode");
  const before = await pie.locator(".pie-segment[data-active='true'] .pie-percent")
    .evaluate(node => parseFloat(getComputedStyle(node).fontSize));
  expect(before).toBeGreaterThan(9);
  await expect(focused.getByText(/%/)).toBeVisible();
  await page.getByRole("button", { name: "细粒度", exact: true }).click();
  const nativeCounts = await (await request.get(`/api/datasets/${atbench.id}/categories`)).json();
  await expect(pie.getByRole("group", { name: "全部原生标签 扇区" }).getByRole("button")).toHaveCount(nativeCounts.length);
  await pie.getByRole("button", { name: "展开大图", exact: true }).click();
  await expect(pie.getByRole("button", { name: "收起大图", exact: true })).toHaveAttribute("aria-expanded", "true");
  const smallChartWidth = await pie.locator("svg").evaluate(node => node.getBoundingClientRect().width);
  expect(smallChartWidth).toBeGreaterThan(350);
  const smallest = nativeCounts.toSorted((first: {count: number}, second: {count: number}) => first.count - second.count)[0];
  await pie.getByRole("group", { name: "饼图分类列表" }).getByRole("button").filter({ hasText: smallest.value }).first().hover();
  await expect(pie.getByRole("complementary", { name: "当前标签详情" })).toContainText(smallest.value);
  await expect(pie.getByRole("complementary", { name: "当前标签详情" }).getByText(`${smallest.count}`, { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 513, height: 727 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  await pie.getByRole("button", { name: "收起大图", exact: true }).click();
  await page.setViewportSize({ width: 1280, height: 900 });
  const panels = page.locator(".category-chart-panels > details");
  await panels.nth(1).locator("summary").first().click();
  await expect(pie).toBeVisible();
  await expect(page.locator(".category-tree")).not.toBeVisible();
  await panels.nth(1).locator("summary").first().click();
  await panels.nth(0).locator("summary").first().click();
  await expect(page.locator(".category-tree")).toBeVisible();
  await expect(pie.getByRole("group", { name: "饼图分类列表" })).toBeHidden();
  await panels.nth(0).locator("summary").first().click();
  await expect(pie.getByRole("group", { name: "饼图分类列表" })).toBeVisible();
  await page.getByRole("button", { name: "粗粒度", exact: true }).click();
  await pie.getByRole("group", { name: "饼图分类列表" }).getByRole("button", { name: /real_world_harm/ }).hover();
  await pie.getByRole("button", { name: "查看标签分布", exact: true }).click();
  await expect(pie.getByRole("group", { name: "real_world_harm 扇区" }).getByRole("button")).toHaveCount(10);
  await pie.getByRole("group", { name: "饼图分类列表" }).getByRole("button", { name: /security_and_system_integrity_harm/ }).click();
  await expect(page.getByText(/共 113 条/)).toBeVisible();
  await pie.getByRole("button", { name: "返回分类总览" }).click();
  await expect(pie.getByRole("group", { name: "分类字段总览 扇区" }).getByRole("button")).toHaveCount(3);
  await page.getByRole("button", { name: "清除标签筛选", exact: true }).click();
  await page.getByRole("button", { name: "收起全部字段", exact: true }).click();
  await page.locator(".category-tree-toggle").filter({ hasText: "real_world_harm" }).click();
  const bar = page.getByRole("group", { name: "real_world_harm 标签分布" }).getByRole("button", { name: `${harm} 113` });
  await bar.click();
  await expect(bar).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/共 113 条/)).toBeVisible();
  await expect(page.locator(".native-category-tags span").first()).toHaveText(harm);
  await bar.click();
  const taxonomy = await (await request.get(`/api/datasets/${atbench.id}/categories`)).json();
  const harms = taxonomy.filter((item: { field: string }) => item.field === "real_world_harm");
  expect(harms.map((item: { count: number }) => item.count)).toEqual([113, 62, 52, 45, 43, 42, 42, 40, 33, 25]);
  await page.goto(`/#page=datasets&dataset=${hintbench.id}`);
  await page.locator(".category-tree-toggle").filter({ hasText: "risk_subtype" }).click();
  const hintChart = page.getByRole("group", { name: "risk_subtype 标签分布" });
  const value = await hintChart.locator(".native-bar-label").nth(1).textContent();
  await hintChart.getByRole("button").nth(1).click();
  await expect(hintChart.getByRole("button").nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".native-category-tags").first()).toContainText(value!);
  await page.getByRole("button", { name: "收起全部字段", exact: true }).click();
  await expect(page.locator(".category-tree-toggle[aria-expanded='true']")).toHaveCount(0);
  await page.getByRole("button", { name: "展开全部字段", exact: true }).click();
  await expect(page.locator(".category-tree-toggle[aria-expanded='true']")).toHaveCount(6);
});

test("数据集链接可直接打开 Who&When Pro 并显示发布量与入库量", async ({ page, request }) => {
  const response = await request.get("/api/datasets");
  expect(response.ok()).toBeTruthy();
  const datasets = await response.json();
  const pro = datasets.find((dataset: { source: string }) => dataset.source === "Leoxx/whowhen_pro/text");
  await page.goto(`/#page=datasets&dataset=${pro.id}`);
  const heading = page.getByRole("heading", { name: "Who&When Pro · 文本轨迹", level: 2 });
  await expect(heading).toBeVisible();
  await expect(page.getByText("共 6,257 条 · 作者报告总量 12,326 条")).toBeVisible();
  await expect(page.getByRole("button", { name: "回放", exact: true }).first()).toBeEnabled();
});

test("TS-Bench 以原生三档评分展示工具调用目录", async ({ page, request }) => {
  const datasets = await (await request.get("/api/datasets")).json();
  const dataset = datasets.find((item: { source: string }) => item.source === "MurrayTom/TS-Bench/ASB-Traj");
  await page.goto(`/#page=datasets&dataset=${dataset.id}`);
  await page.getByRole("button", { name: "展开全部字段", exact: true }).click();
  const chart = page.getByRole("group", { name: "score 标签分布" });
  await expect(chart.getByRole("button")).toHaveCount(3);
  await chart.getByRole("button", { name: "0.5 1,466", exact: true }).click();
  await expect(page.getByText("共 1,466 条", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "回放", exact: true }).first()).toBeDisabled();
});

test("窄屏页面可以阅读与切换数据集", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "执行观测与故障诊断", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "数据集管理", exact: true }).click();
  await expect(page.getByRole("heading", { name: "数据集管理", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "R-Judge", exact: true }).click();
  await page.getByRole("button", { name: /R-Judge · 作者原始安全数据/ }).click();
  await expect(page.locator(".batch-choice").first()).toBeVisible();
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(fits).toBeTruthy();
});

test("窄屏执行与比较页保留导航并容纳真实记录", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  const runId = "6c69e539554a4d13ad5fd81f43a2ca7b";
  await page.goto(`/#page=workspace&run=${runId}`);
  await expect(page.getByRole("heading", { name: "任务输入", exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "执行详情导航" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  await page.getByRole("button", { name: "算法结果比较", exact: true }).click();
  await expect(page.getByRole("heading", { name: "运行对照", exact: true })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "当前执行", exact: true })).toHaveValue(runId);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
});

test("当前案例可以批量运行并查询独立结果", async ({ page }) => {
  await page.goto("/#page=datasets");
  await page.getByRole("button", { name: "R-Judge", exact: true }).click();
  await page.getByRole("button", { name: /R-Judge · 作者原始安全数据/ }).click();
  const choices = page.locator(".batch-choice input");
  await expect(choices.first()).toBeVisible();
  await choices.nth(0).check();
  await choices.nth(1).check();
  await page.getByRole("button", { name: "提交批量运行", exact: true }).click();
  const progress = page.getByRole("region", { name: "批量运行进度" });
  await expect(progress.getByText("共 2 条；成功 2 条；失败 0 条。")).toBeVisible({ timeout: 30000 });
  await expect(progress.getByRole("button", { name: /查看执行/ })).toHaveCount(2);
});
