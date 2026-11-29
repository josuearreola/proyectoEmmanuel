const os = require('os');
const { defineConfig, devices } = require('@playwright/test');

const optimalWorkers = process.env.CI
  ? 4
  : Math.max(2, Math.min(4, Math.floor(os.cpus().length / 2) || 2));

module.exports = defineConfig({
  testDir: './tests/e2e',
  timeout: 30000,
  expect: {
    timeout: 8000,
  },
  // Paralelización completa con workers optimizados para reducir tiempos en CI/CD
  fullyParallel: true,
  workers: optimalWorkers,
  retries: process.env.CI ? 1 : 0,
  reporter: [
    ['list'],
    [
      'html',
      {
        outputFolder: 'reports/playwright-html',
        open: 'never',
      },
    ],
    ['./tests/reporters/playwright-cdmx-reporter.js'],
  ],
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://127.0.0.1:4100',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    viewport: { width: 1280, height: 800 },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'node scripts/start-e2e-server.js',
    url: 'http://127.0.0.1:4100/api/health',
    reuseExistingServer: !process.env.CI,
    timeout: 30000,
  },
});
