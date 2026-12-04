import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3100";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "off",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
      },
    },
  ],
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : {
        command: "npm start -- -p 3100",
        url: `${baseURL}/api/health`,
        reuseExistingServer: true,
        timeout: 120_000,
        env: {
          DATABASE_URL: process.env.DATABASE_URL ?? "",
          GROQ_API_KEY: process.env.GROQ_API_KEY ?? "gsk_test",
          BETTER_AUTH_SECRET:
            process.env.BETTER_AUTH_SECRET ??
            "dev-only-secret-change-me-32-characters-minimum",
          BETTER_AUTH_URL: baseURL,
          AI_MOCK_MODE: "true",
          AI_MOCK_DELAY_MS: process.env.AI_MOCK_DELAY_MS ?? "12",
        },
      },
});
