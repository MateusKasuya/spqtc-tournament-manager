import { defineConfig, devices } from "@playwright/test";
import { E2E_PORT, localDb } from "./e2e/support/local-db";

const isCI = !!process.env.CI;
// Porta própria: um `pnpm dev` comum na 3000 aponta para produção e nunca pode
// ser reaproveitado pelo e2e. Para reaproveitar, suba `pnpm e2e:dev`.
const PORT = E2E_PORT;
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: isCI,
  retries: 0,
  reporter: isCI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /global\.setup\.ts/ },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["setup"],
    },
    // Só a Mesa ao vivo, que o jogador acompanha no celular: Safari (WebKit) num iPhone.
    {
      name: "iphone",
      testMatch: /mesa-ao-vivo\.spec\.ts/,
      use: { ...devices["iPhone 15"] },
      dependencies: ["setup"],
    },
  ],
  webServer: {
    // No CI o app já foi buildado (`pnpm e2e:build`); localmente, `next dev`.
    command: isCI ? `pnpm start --port ${PORT}` : `pnpm dev --port ${PORT}`,
    url: baseURL,
    reuseExistingServer: !isCI,
    timeout: 120_000,
    env: { ...localDb().appEnv, NEXT_TELEMETRY_DISABLED: "1" },
  },
});
