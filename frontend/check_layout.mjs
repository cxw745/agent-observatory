import { chromium } from "@playwright/test";

const browser = await chromium.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.goto("http://127.0.0.1:8765/");
await page.getByRole("button", { name: "数据集管理", exact: true }).click();
await page.locator(".batch-choice").first().waitFor();
const elements = await page.evaluate(() => ({
  viewport: window.innerWidth,
  documentWidth: document.documentElement.scrollWidth,
  elements: Array.from(document.querySelectorAll("body *"))
  .filter(element => {
    if (element.getBoundingClientRect().right <= window.innerWidth + 1) return false;
    let ancestor = element.parentElement;
    while (ancestor) {
      if (["hidden", "auto", "scroll", "clip"].includes(getComputedStyle(ancestor).overflowX)) return false;
      ancestor = ancestor.parentElement;
    }
    return true;
  })
  .map(element => ({
    tag: element.tagName,
    className: element.className,
    width: element.getBoundingClientRect().width,
    text: element.textContent.slice(0, 90),
  })),
}));
console.log(JSON.stringify(elements, null, 2));
await browser.close();
