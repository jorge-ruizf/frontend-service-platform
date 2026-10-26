import { defineConfig, devices } from "@playwright/test";
import { existsSync } from "node:fs";

// Playwright does not auto-load dotenv files. Load the base env first, then the
// test-specific overrides, so `.env.test` wins on any shared key. Node >= 21.7
// ships `process.loadEnvFile`; this project pins Node >= 22.12.
for (const file of [".env", ".env.test"]) {
  if (existsSync(file)) process.loadEnvFile(file);
}

export const WEB_BASE_URL = process.env.PUBLIC_WEB_URL || "http://localhost:4321";
export const API_BASE_URL = process.env.PUBLIC_API_URL || "http://localhost:8080";

export default defineConfig({
  testDir: "./tests",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  // The e2e suites mutate one shared dev account (profile + onboarding) and
  // verify it through the real backend. Running them in parallel makes those
  // writes race each other, so the suite is serialized on a single worker.
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 2 : 0,
  forbidOnly: !!process.env.CI,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: WEB_BASE_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run dev",
    url: WEB_BASE_URL,
    reuseExistingServer: true,
    timeout: 120_000,
    // Astro auto-daemonizes `astro dev` when it detects an agent runner,
    // which makes Playwright think the web server exited early. A non-empty
    // value disables that detection and keeps the process in the foreground.
    env: { ASTRO_DEV_BACKGROUND: "1" },
  },
});
