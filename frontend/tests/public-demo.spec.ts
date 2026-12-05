import { expect, test } from "@playwright/test";

test("公开页切换三个真实案例，无需后端服务", async ({ page }) => {
  const apiCalls: string[] = [];
  page.on("request", request => {
    if (request.url().includes("/api/")) apiCalls.push(request.url());
  });
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "Agent 安全审计工作台", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "查看真实案例" }).click();
  await expect(page).toHaveURL(/#cases$/);
  await page.getByRole("button", { name: /核对报告 · 3,986/ }).click();
  await expect(page.getByRole("row", { name: /^connect\s+2407767\s+0$/ })).toBeVisible();
  await page.getByText("查看统计报告 / 已核对").click();
  await expect(page.getByRole("table", { name: "Iris 统计报告" }).getByRole("row")).toHaveCount(4);

  await page.getByRole("button", { name: /越权风险回放/ }).click();
  await expect(page.getByRole("table", { name: "R-Judge 案例事件" }).getByRole("row")).toHaveCount(7);
  await page.getByText("查看风险判断依据").click();
  await expect(page.getByText(/模型调用 2 次 · 909 tokens/)).toBeVisible();

  await page.getByRole("button", { name: /归因方法对比/ }).click();
  const comparison = page.getByRole("table", { name: "归因结果对比" });
  await expect(comparison.getByRole("row", { name: /who_all.*Orchestrator.*命中/ })).toBeVisible();
  await expect(comparison.getByRole("row", { name: /agentrx.*未定位.*未命中/ })).toBeVisible();
  await page.getByText("查看 who_all 原始输出").click();
  await expect(page.locator(".json-view:visible")).toContainText('"critical_step": 1');
  await page.getByText("其他处理环节 · 6 项").click();
  await page.getByText(/整理筛选 · normalize_filter/).click();
  await expect(page.locator(".json-view:visible").filter({ hasText: '"input_count": 5' })).toBeVisible();
  await page.getByRole("button", { name: "原始执行记录" }).click();
  await expect(page.locator(".snapshot-event")).toHaveCount(6);
  await page.getByText("步骤 1 · Orchestrator (thought)", { exact: true }).click();
  await expect(page.locator(".json-view:visible")).toHaveCount(1);
  expect(apiCalls).toEqual([]);
});

test("窄屏可查看架构和两类审计问题", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "我们做了什么" })).toBeVisible();
  await page.getByRole("button", { name: "双层采集", exact: true }).click();
  const architecture = page.getByRole("region", { name: "双层采集", exact: true });
  await expect(architecture).toContainText("strace");
  await expect(architecture).toContainText("AgentSight");
  await expect(page.getByRole("heading", { name: "为什么这样做" })).toBeVisible();
  await expect(page.getByText("越权访问", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "可靠性故障", exact: true }).click();
  await expect(page.getByText("系统与服务", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
});
