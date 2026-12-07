import { expect, test } from "@playwright/test";

test("公开案例链接可直接打开，刷新和浏览器返回保留案例", async ({ page }) => {
  await page.goto("./?case=controls#cases");
  await expect(page.getByRole("heading", { name: "规则拦截与 Linux 权限拒绝" })).toBeInViewport();
  await page.getByRole("button", { name: /归因方法对比/ }).click();
  await expect(page).toHaveURL(/\?case=attribution#cases$/);
  await page.reload();
  await expect(page.getByRole("heading", { name: "同一次失败，两种归因结果" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("button", { name: /授权与权限对照/ })).toHaveAttribute("aria-pressed", "true");
});

test("公开页可查看现场采集、授权记录和归因结果，无需后端服务", async ({ page }) => {
  const apiCalls: string[] = [];
  page.on("request", request => {
    if (request.url().includes("/api/")) apiCalls.push(request.url());
  });
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "Agent 安全审计工作台", exact: true })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "现场采集仪表" })).toContainText("11,075");
  await page.getByRole("link", { name: "查看真实案例" }).click();
  await expect(page).toHaveURL(/#cases$/);
  await expect(page.getByRole("complementary", { name: "现场采集仪表" })).toHaveCount(0);
  await page.getByRole("button", { name: /核对报告 · 3,982/ }).click();
  await expect(page.getByRole("row", { name: /^connect\s+2486369\s+0$/ })).toBeVisible();
  await page.getByText("查看统计报告 / 已核对").click();
  await expect(page.getByRole("table", { name: "Iris 统计报告" }).getByRole("row")).toHaveCount(4);

  await page.getByRole("button", { name: /授权与权限对照/ }).click();
  await expect(page.getByText(/policy_decision.*0 条工具系统事件/)).toBeVisible();
  await page.getByRole("button", { name: "工具启动后", exact: true }).click();
  await expect(page.getByText(/openat.*EACCES/)).toBeVisible();
  await expect(page.getByText("6 / 6", { exact: true })).toBeVisible();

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

test("左右翻页与浏览器返回只展示当前主题", async ({ page }) => {
  await page.goto("./");
  const nav = page.getByRole("navigation", { name: "展示页导航" });
  const pager = page.getByRole("navigation", { name: "展示页翻页" });
  await expect(nav.getByRole("link", { name: "产品概览" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator("#cases, #architecture, #evaluation")).toHaveCount(0);
  await pager.getByRole("link", { name: "下一页 工作台能力" }).click();
  await expect(page.getByRole("heading", { name: "工作台能力", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Agent 安全审计工作台", exact: true })).toHaveCount(0);
  await pager.getByRole("link", { name: "下一页 审计架构" }).press("Enter");
  await expect(page).toHaveURL(/#architecture$/);
  await expect(nav.getByRole("link", { name: "审计架构" })).toHaveAttribute("aria-current", "page");
  await page.goBack();
  await expect(page.locator("main")).toHaveAttribute("data-demo-page", "capabilities");
  await pager.getByRole("link", { name: "上一页 产品概览" }).click();
  await expect(page.locator("main")).toHaveAttribute("data-demo-page", "top");
  await nav.getByRole("link", { name: "算法评估" }).click();
  await expect(page.getByRole("heading", { name: "新算法与对照评估" })).toBeVisible();
  await expect(pager.getByRole("link", { name: /下一页/ })).toHaveCount(0);
});

test("窄屏可筛选架构范围并核查 OWASP 风险", async ({ page, request }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "Agent 安全审计工作台", exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "风险分类", exact: true })).toHaveCount(0);
  await page.getByRole("navigation", { name: "展示页导航" }).getByRole("link", { name: "审计架构" }).click();
  const references = page.locator('[aria-label="架构参考来源"]');
  await expect(references.getByRole("link", { name: "Blade Agentic OS 白皮书" })).toBeVisible();
  await expect(references.getByRole("link", { name: "女娲 AgentOS 白皮书" })).toBeVisible();
  const diagram = page.getByRole("region", { name: "审计架构图" });
  await expect(diagram.locator("svg .connector")).toHaveCount(18);
  const linux = diagram.getByRole("button", { name: "Linux 原始证据", exact: true });
  await linux.focus();
  await linux.press("Enter");
  const architecture = page.getByRole("region", { name: "Linux 原始证据", exact: true });
  await expect(architecture).toContainText("strace");
  await expect(architecture).toContainText("AgentSight");
  await expect(architecture).toContainText("开源复用");
  await page.getByRole("button", { name: /签名与防篡改存储/ }).click();
  await expect(page.getByRole("region", { name: "签名与防篡改存储", exact: true })).toContainText("设计预留");
  await page.getByRole("button", { name: "只看当前覆盖", exact: true }).click();
  await expect(page.getByRole("button", { name: /签名与防篡改存储/ })).toHaveCount(0);
  const download = page.getByRole("link", { name: "下载 SVG" });
  const svg = await request.get(`./${(await download.getAttribute("href"))!.split("/").at(-1)}`);
  expect(svg.ok()).toBeTruthy();
  expect(await svg.text()).toContain("Demo 标注版");
  await page.getByRole("navigation", { name: "展示页导航" }).getByRole("link", { name: "风险分类" }).click();
  await expect(page).toHaveURL(/#categories$/);
  const riskList = page.getByRole("navigation", { name: "风险分类", exact: true });
  await expect(riskList.getByRole("button")).toHaveCount(10);
  await riskList.getByRole("button", { name: /ASI10/ }).click();
  await expect(page.getByRole("region", { name: "Agent 失控或遭入侵" })).toContainText("隔离和终止属于设计预留");
  await riskList.getByRole("button", { name: /ASI03/ }).click();
  await page.getByRole("button", { name: "查看授权对照", exact: true }).click();
  await expect(page.getByRole("heading", { name: "规则拦截与 Linux 权限拒绝" })).toBeVisible();
  await expect(riskList).toHaveCount(0);
  await page.goBack();
  await page.getByRole("button", { name: /可靠性故障 · 3 项/ }).click();
  await expect(riskList.getByRole("button")).toHaveCount(3);
  await expect(page.getByRole("region", { name: "系统与服务" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  await page.goto("./#architecture");
  await expect(page.getByRole("button", { name: "Linux 原始证据", exact: true })).toBeVisible();
});

test("架构下可直达七份参考资料，设计图和原文入口可用", async ({ page, request }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("./#architecture");
  await page.getByRole("link", { name: "白皮书与参考设计", exact: true }).click();
  await expect(page).toHaveURL(/#architecture-references$/);
  await expect(page.getByRole("heading", { name: "白皮书与参考设计", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "全链路审计架构" })).toHaveCount(0);
  const sourceMenu = page.getByRole("navigation", { name: "白皮书来源" });
  await expect(sourceMenu.getByRole("button")).toHaveCount(7);
  const sources = page.locator("#whitepaper-detail");
  await expect(sources.getByRole("link", { name: "白皮书全文" })).toHaveAttribute("href", /sch\.nuwax\.com/);
  await sourceMenu.getByRole("button", { name: "阿里云 Agentic OS / ANOLISA" }).click();
  await expect(sources.getByRole("link", { name: "ws-ckpt 源码", exact: true })).toHaveAttribute("href", /ANOLISA\/tree\/main\/src\/ws-ckpt$/);
  await expect(sources).toContainText("运行条件");
  await sourceMenu.getByRole("button", { name: "灵玑智能体操作系统 V1.0" }).click();
  await expect(sources.getByRole("link", { name: "V1.0 官方发布公告" })).toHaveAttribute("href", /kw\.beijing\.gov\.cn/);

  const graphic = page.getByRole("region", { name: "参考设计图" });
  await expect(graphic.getByRole("img")).toBeVisible();
  await expect.poll(() => graphic.getByRole("img").evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect.poll(() => graphic.getByRole("img").evaluate(node => (node as HTMLImageElement).currentSrc)).toMatch(/overview-mobile\.svg$/);
  const asset = await request.get((await page.getByRole("link", { name: "下载参考图" }).getAttribute("href"))!);
  expect(asset.ok()).toBeTruthy();
  expect(await asset.text()).toContain("智能体审计参考设计");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  await page.reload();
  await expect(page.getByRole("heading", { name: "白皮书与参考设计", exact: true })).toBeVisible();
});

test("总架构按屏幕选图，七份资料各有完整标签的独立架构图", async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("./#architecture-references");
  const overview = page.getByRole("region", { name: "参考设计图" }).getByRole("img");
  await expect.poll(() => overview.evaluate(node => (node as HTMLImageElement).currentSrc)).toMatch(/\/whitepaper-reference\.svg\?v=2$/);
  await page.getByRole("button", { name: "查看各份架构" }).click();
  const menu = page.getByRole("navigation", { name: "白皮书来源" });
  const sourceFigure = page.locator(".whitepaper-source-figure img");
  const assets = ["whitepaper-reference.svg?v=2", "whitepaper-diagrams/overview-mobile.svg"];
  for (const [index, source] of ["nuwax", "blade", "handbook", "anolisa", "wns", "astrabricks", "linkee"].entries()) {
    await menu.getByRole("button").nth(index).click();
    const path = `whitepaper-diagrams/${source}.svg`;
    await expect(sourceFigure).toHaveAttribute("src", new RegExp(`${path}$`));
    await expect(page.getByRole("link", { name: "下载本图" })).toHaveAttribute("href", new RegExp(`${path}$`));
    assets.push(path);
  }

  const diagram = await context.newPage({ viewport: { width: 1280, height: 900 } });
  for (const path of assets) {
    await diagram.goto(new URL(path, baseURL).href);
    const result = await diagram.evaluate(async () => {
      await document.fonts.ready;
      const nodes = Array.from(document.querySelectorAll("g.node"));
      const clipped = nodes.flatMap(node => {
        const frame = node.querySelector("rect")!.getBoundingClientRect();
        const text = node.querySelector("text")!;
        const label = text.getBoundingClientRect();
        const fits = label.left >= frame.left - 1 && label.right <= frame.right + 1
          && label.top >= frame.top - 1 && label.bottom <= frame.bottom + 1;
        return fits ? [] : [text.textContent];
      });
      return { count: nodes.length, clipped };
    });
    expect(result.count, path).toBeGreaterThanOrEqual(4);
    expect(result.clipped, path).toEqual([]);
  }
  await diagram.close();
});
