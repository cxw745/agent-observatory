import { expect, test } from "@playwright/test";

const runId = process.env.VERIFIED_LIVE_RUN_ID ?? "9ca781912db547b59d4ffd5a07f8d8b8";

test("真实运行展示报告、内存和模型选择", async ({ page }) => {
  await page.goto(`/#page=workspace&run=${runId}`);
  await expect(page.getByRole("heading", { name: "任务输入", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "操作系统采集链路", exact: true })).toBeVisible();
  const traceLink = page.getByRole("link", { name: "下载 strace 原文" }).first();
  await expect(traceLink).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), traceLink.click()]);
  expect(download.suggestedFilename()).toMatch(/^[0-9a-f]{32}\.strace$/);
  expect(await download.failure()).toBeNull();
  await page.getByRole("button", { name: "查看系统事件", exact: true }).first().click();
  await expect(page.getByLabel("事件来源")).toHaveValue("os");
  await expect(page.locator(".event-os").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "进程内存", exact: true })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "RSS 峰值" })).toBeVisible();
  await expect(page.getByRole("link", { name: "下载统计 CSV" })).toBeVisible();
  await page.getByRole("button", { name: "现场任务", exact: true }).click();
  await page.getByLabel("执行方式").selectOption("agent");
  const model = page.getByRole("combobox", { name: "执行模型" });
  await expect(model.locator('option[value="deepseek"]')).toHaveCount(1);
  await expect(model.locator("option")).toHaveCount(1);
  await page.getByRole("button", { name: "自填 API", exact: true }).click();
  const providers = page.getByLabel("服务商");
  await expect(providers.locator('option[value="openai"]')).toHaveCount(1);
  await expect(providers.locator('option[value="openrouter"]')).toHaveCount(1);
  await expect(page.getByLabel("本次任务的 API Key")).toHaveAttribute("type", "password");
});

test("按编号切换执行并通过浏览器返回，证据始终对应当前任务", async ({ page }) => {
  const replayId = "f7989d3c53514fa099aef8249690b700";
  await page.goto(`/#page=workspace&run=${runId}`);
  await expect(page.getByRole("link", { name: "下载统计 CSV" })).toBeVisible();
  await page.getByLabel("运行方式").selectOption("replay");
  await page.getByRole("searchbox", { name: "查找执行" }).fill(replayId);
  const picker = page.getByRole("combobox", { name: "当前执行", exact: true });
  await expect(picker.locator("option")).toHaveCount(3);
  await picker.selectOption(replayId);
  await expect(page).toHaveURL(new RegExp(`run=${replayId}$`));
  await expect(page.getByRole("link", { name: "下载统计 CSV" })).toHaveCount(0);

  await page.getByRole("button", { name: "系统证据", exact: false }).click();
  await expect(page.getByRole("heading", { name: "操作系统采集链路" })).toBeInViewport();
  await page.getByRole("button", { name: "查看系统事件", exact: true }).first().click();
  await expect(page.getByLabel("事件来源")).toHaveValue("os");
  await expect(page.getByRole("button", { name: "清除调用筛选" })).toBeVisible();

  await page.goBack();
  await expect(picker).toHaveValue(runId);
  await expect(page.getByRole("link", { name: "下载统计 CSV" })).toBeVisible();
  await expect(page.getByLabel("事件来源")).toHaveValue("");
});

test("工作台内读取真实 Opik 调用，原生链接仍可使用", async ({ page }) => {
  await page.goto("/#page=workspace&run=7ad8cbb8bb2b4f7da2a7d6483bfc0b76");
  await page.getByRole("button", { name: "在此查看原始轨迹" }).click();
  await page.getByText("查看原始轨迹 JSON", { exact: true }).click();
  await expect(page.locator(".opik-raw-record .json-view")).toContainText("source_run_id");
  const panel = page.getByRole("region", { name: "Opik 内嵌调用列表" });
  await expect(panel.locator("summary").first()).toBeVisible();
  await panel.locator("summary").first().click();
  await expect(panel.locator(".json-view:visible")).toHaveCount(1);
  expect(page.context().pages()).toHaveLength(1);
  await page.locator("#run-opik").getByText("Opik 原生入口", { exact: true }).click();
  await expect(page.getByRole("link", { name: "Opik 调用轨迹" })).toHaveAttribute("href", /127\.0\.0\.1:18766/);
});

test("从页面选择实验条件并实际采集和归档", async ({ page }) => {
  await page.goto("/#page=workspace");
  await page.getByRole("button", { name: "现场任务", exact: true }).click();
  const form = page.getByRole("dialog", { name: "创建现场采集" });
  const title = `页面验收 · 工具授权规则 ${Date.now()}`;
  await expect(form.getByLabel("执行方式")).toHaveValue("workflow");
  await form.getByLabel("实验条件").selectOption("policy_denied");
  await form.getByLabel("任务名称").fill(title);
  await form.getByRole("button", { name: "启动现场采集" }).click();
  await expect(page.getByText("工作台规则阻止了工具", { exact: true })).toBeVisible({ timeout: 45000 });
  const archive = page.getByRole("link", { name: "查看自动归档数据" });
  await expect(archive).toBeVisible();
  await expect(page.getByText("0 条系统事件", { exact: true })).toBeVisible();
  await page.getByText("检查采集质量与基准字段", { exact: true }).click();
  await expect(page.getByText("工具和系统证据核对通过", { exact: true })).toBeVisible();
  await expect(page.getByText(/规则在启动前阻止 [1-9] 次/)).toBeVisible();
  await expect(page.getByText("待补风险标签或依据", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "查看本地原始记录" }).click();
  await expect(page.locator("#run-events").getByLabel("事件来源")).toBeVisible();
  await archive.click();
  await expect(page.getByRole("heading", { name: "项目采集记录", level: 2 })).toBeVisible();
  await expect(page.getByText(title, { exact: true })).toBeVisible();
});

test("从页面提交批次并查看采集与归档进度", async ({ page }) => {
  await page.goto("/#page=workspace");
  await page.getByRole("button", { name: "现场任务", exact: true }).click();
  const form = page.getByRole("dialog", { name: "创建现场采集" });
  await form.getByRole("button", { name: "批量采集", exact: true }).click();
  await form.getByLabel("正常执行", { exact: true }).uncheck();
  await form.getByLabel("输入文件缺失", { exact: true }).uncheck();
  await form.getByRole("button", { name: "加入本批输入" }).click();
  await expect(form.getByText("1 种输入字段组合 × 1 种条件 × 1 次 = 1 次实际执行")).toBeVisible();
  await form.getByRole("button", { name: "启动批量采集" }).click();
  const progress = page.getByRole("table", { name: "批次执行" });
  await expect(progress.getByRole("row", { name: /规则已阻止.*已保存/ })).toBeVisible({ timeout: 45000 });
  await expect(page.getByRole("link", { name: "查看归档数据集" })).toBeVisible();
});
