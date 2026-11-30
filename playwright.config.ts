import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3210);
export default defineConfig({
  testDir: "tests/e2e", timeout: 60000, fullyParallel: false, workers: 1, reporter: [["list"]],
  use: { baseURL: process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`, locale: "es-ES" },
  projects: [
    { name: "escritorio", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "movil", use: { ...devices["Pixel 7"] } },
  ],
  webServer: process.env.E2E_BASE_URL ? undefined : { command: `npm run dev -- -p ${PORT}`, url: `http://localhost:${PORT}`, reuseExistingServer: true, timeout: 120000 },
});
