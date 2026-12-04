import { expect, test } from "@playwright/test";

test("公开页面展示真实记录且无需后端服务", async ({ page }) => {
  const apiCalls: string[] = [];
  page.on("request", request => {
    if (request.url().includes("/api/")) apiCalls.push(request.url());
  });
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "Agent 安全审计工作台", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "安全审计怎样演示", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "安全案例结果", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "案例来源", exact: true })).toBeVisible();
  await expect(page.locator(".snapshot-event")).toHaveCount(5);
  await page.getByRole("button", { name: "处理与诊断结果" }).click();
  await expect(page.locator(".snapshot-event")).toHaveCount(8);
  await page.locator(".snapshot-event").first().locator("summary").click();
  await expect(page.locator(".json-view").first()).toBeVisible();
  expect(apiCalls).toEqual([]);
});
