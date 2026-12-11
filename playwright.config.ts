import { defineConfig, devices } from "@playwright/test";

const baseURL = (process.env.E2E_BASE_URL || "http://127.0.0.1:3210").replace(/\/$/, "");

export default defineConfig({
  testDir: "./tests/e2e",
  webServer: process.env.PLAYWRIGHT_EXTERNAL_SERVER === "1" ? undefined : { command: `node node_modules/next/dist/bin/next dev -p ${new URL(baseURL).port}`, url: `${baseURL}/login`, reuseExistingServer: true },
  use: { baseURL, trace: "on-first-retry" },
  projects: [
    { name: "mobile-320", use: { viewport: { width: 320, height: 700 } } },
    { name: "mobile-375", use: { viewport: { width: 375, height: 812 } } },
    { name: "mobile-390", use: { viewport: { width: 390, height: 844 } } },
    { name: "mobile-430", use: { viewport: { width: 430, height: 932 } } },
    { name: "tablet", use: { viewport: { width: 768, height: 1024 } } },
    { name: "laptop", use: { ...devices["Desktop Chrome"], viewport: { width: 1024, height: 768 } } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
  ],
});
