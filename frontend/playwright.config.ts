import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  testIgnore: "public-demo.spec.ts",
  timeout: 120000,
  workers: 1,
  use: {
    baseURL: process.env.PLATFORM_URL ?? "http://127.0.0.1:18765",
    headless: true,
    screenshot: "off",
    trace: "off",
    video: "off",
    launchOptions: {
      executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    },
  },
});
