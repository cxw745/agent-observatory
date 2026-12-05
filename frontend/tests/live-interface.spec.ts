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
  const model = page.getByRole("combobox", { name: "执行模型" });
  await expect(model.locator('option[value="deepseek"]')).toHaveCount(1);
  await expect(model.locator("option")).toHaveCount(1);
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
