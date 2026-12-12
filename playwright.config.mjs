import { defineConfig } from '@playwright/test';

const local = 'http://127.0.0.1:4179';
const supplied = process.env.E2E_BASE_URL;
const baseURL = supplied ? new URL(supplied).href : local;
if (supplied && (new URL(baseURL).protocol !== 'https:' || new URL(baseURL).origin + '/' !== baseURL)) {
  throw new Error('E2E_BASE_URL must be an HTTPS testing origin without a path or credentials.');
}

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 25_000,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL,
    browserName: 'chromium',
    trace: 'retain-on-failure',
    launchOptions: process.env.E2E_CHROMIUM_PATH ? { executablePath: process.env.E2E_CHROMIUM_PATH } : {},
  },
  webServer: supplied ? undefined : {
    command: 'npm run preview',
    env: { PORT: '4179', HOST: '127.0.0.1', PUBLIC_ORIGIN: local },
    url: local,
    reuseExistingServer: false,
  },
});
