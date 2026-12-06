import { expect, test } from "@playwright/test";

test("评价任务目录可以浏览且没有回放入口", async ({ page }) => {
  await page.goto("/#page=datasets");
  for (const [name, count] of [["AgentDojo", 86], ["AgentHarm", 208], ["XSTest", 250], ["OR-Bench", 1319],
    ["Agent-SafetyBench · 风险场景目录", 2000]] as const) {
    await page.locator(".dataset-card").filter({ hasText: name }).click();
    await expect(page.getByText(`共 ${count.toLocaleString()} 条`, { exact: false })).toBeVisible();
    await expect(page.getByRole("button", { name: "回放", exact: true }).first()).toBeDisabled();
    await page.locator(".case-title button").first().click();
    await expect(page.getByText("这条案例没有执行记录，可查看任务资料和来源字段。")).toBeVisible();
    await page.getByRole("button", { name: "关闭", exact: true }).click();
  }
});

test("安全案例分类、真实回放与Opik入口", async ({ page, request, context }) => {
  await page.goto("/#page=datasets");
  await expect(page.getByLabel("审计方向")).toHaveValue("security");
  await expect(page.getByRole("link", { name: "Opik 原生观测" })).toBeVisible();
  await expect(page.getByRole("button", { name: "R-Judge", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Who&When", exact: true })).toHaveCount(0);
  await page.getByLabel("审计方向").selectOption("reliability");
  await expect(page.getByRole("button", { name: "Who&When", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "R-Judge", exact: true })).toHaveCount(0);
  await page.getByLabel("审计方向").selectOption("security");
  await page.getByRole("button", { name: "R-Judge", exact: true }).click();
  await page.getByRole("button", { name: /R-Judge · 作者原始安全数据/ }).click();
  await expect(page.getByText(/共 571 条/)).toBeVisible();
  await page.getByRole("button", { name: "回放", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "执行与处理工作台" })).toBeVisible();
  const currentRun = page.getByRole("combobox", { name: "当前执行", exact: true });
  await expect(currentRun).toHaveValue(/^[a-f0-9]{32}$/);
  const runId = await currentRun.inputValue();
  const response = await request.get(`/api/runs/${runId}`);
  expect(response.ok()).toBeTruthy();
  const run = await response.json();
  expect(run.summary.os_collection).toBe("historical_not_collected");
  await page.getByRole("button", { name: "运行所选方法", exact: true }).click();
  await page.locator("#run-opik").getByText("Opik 原生入口", { exact: true }).click({ timeout: 60000 });
  const link = page.getByRole("link", { name: "打开Opik项目", exact: true });
  await expect(link).toBeVisible({ timeout: 60000 });
  await expect(page.getByRole("link", { name: "Opik 调用轨迹" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Opik 数据集" })).toBeVisible();
  expect(await link.getAttribute("href")).toContain("127.0.0.1:18766");
  const opened = context.waitForEvent("page");
  await link.click();
  const observationPage = await opened;
  await expect(observationPage.locator("body")).toContainText("agent-observatory", { timeout: 30000 });
  const datasetOpened = context.waitForEvent("page");
  await page.getByRole("link", { name: "Opik 数据集" }).click();
  await expect((await datasetOpened).locator("body")).toContainText("R-Judge", { timeout: 30000 });
});

test("在 Opik 原生页面打开已有归因实验", async ({ page, context }) => {
  await page.goto("/#page=workspace&run=7ad8cbb8bb2b4f7da2a7d6483bfc0b76");
  await page.locator("#run-opik").getByText("Opik 原生入口", { exact: true }).click();
  const entry = page.getByRole("link", { name: "Opik 实验结果" });
  await expect(entry).toBeVisible();
  const opened = context.waitForEvent("page");
  await entry.click();
  const experiment = await opened;
  await expect(experiment.locator("body")).toContainText("who_all", { timeout: 30000 });
});
