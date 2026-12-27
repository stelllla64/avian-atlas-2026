import { defineConfig } from '@playwright/test';

const EDGE = process.env.E2E_BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = Number(process.env.E2E_PORT ?? 3123);

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:' + PORT,
    viewport: { width: 1366, height: 900 },
    launchOptions: { executablePath: EDGE },
  },
  webServer: {
    command: 'node node_modules/next/dist/bin/next start -H 127.0.0.1 -p ' + PORT,
    url: 'http://127.0.0.1:' + PORT + '/zh',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
