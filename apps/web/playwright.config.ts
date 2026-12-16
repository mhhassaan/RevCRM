import { defineConfig, devices } from "@playwright/test";

// Browser tests: a real Chromium drives the built web app, which talks to the built API, which talks
// to a fake AI provider. Everything runs on its own ports and its own database (crm_browser), so
// it never touches the dev database or the e2e database. Run it with `npm run test:browser`
// (it rebuilds the API and the web app first, see scripts/test-browser.mjs).
const API_PORT = 4100;
const WEB_PORT = 3100;
const AI_PORT = 4555;
const DATABASE_URL =
  process.env.BROWSER_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/crm_browser?schema=public";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: process.env.CI ? [["html", { open: "never" }], ["list"]] : "list",
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    viewport: { width: 1440, height: 900 },
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
  },
  projects: [
    { name: "setup", testMatch: "**/auth.setup.ts" },
    {
      name: "chromium",
      testIgnore: "**/auth.setup.ts",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
      dependencies: ["setup"],
    },
  ],
  webServer: [
    {
      // OpenAI-compatible fake: the API's "DeepSeek" provider points here, so no real call is made
      command: "node e2e/support/fake-ai-server.mjs",
      url: `http://127.0.0.1:${AI_PORT}/health`,
      env: { FAKE_AI_PORT: String(AI_PORT) },
      reuseExistingServer: false,
    },
    {
      // Resets + seeds crm_browser (refuses any other database name), then starts the built API
      command: "node e2e/support/start-api.mjs",
      url: `http://localhost:${API_PORT}/api/docs`,
      timeout: 120_000,
      reuseExistingServer: false,
      env: {
        DATABASE_URL,
        JWT_SECRET: "browser-tests-secret-not-for-production",
        PORT: String(API_PORT),
        WEB_ORIGIN: `http://localhost:${WEB_PORT}`,
        DEEPSEEK_API_KEY: "fake-key",
        DEEPSEEK_BASE_URL: `http://127.0.0.1:${AI_PORT}`,
        THROTTLE_LIMIT: "100000",
        THROTTLE_LOGIN_LIMIT: "100000",
        THROTTLE_AI_LIMIT: "100000",
        TRUST_PROXY: "1",
      },
    },
    {
      // The web build must have been made with API_URL=http://localhost:4100 (the rewrite is baked at build time)
      command: `npx next start -p ${WEB_PORT}`,
      url: `http://localhost:${WEB_PORT}/login`,
      timeout: 60_000,
      reuseExistingServer: false,
    },
  ],
});
