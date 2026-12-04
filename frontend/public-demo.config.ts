import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  testMatch: "public-demo.spec.ts",
  timeout: 30000,
  use: {
    baseURL: process.env.PUBLIC_DEMO_URL ?? "http://127.0.0.1:4173/agent-observatory/",
    screenshot: "off",
    trace: "off",
    video: "off",
    launchOptions: {
      executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    },
  },
});
