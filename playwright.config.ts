import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

// Some environments ship a browser here; elsewhere use `npx playwright install chromium`.
const preinstalled = '/opt/pw-browsers/chromium';

export default defineConfig({
  testDir: 'tests/e2e',
  workers: process.env.CI ? 1 : 2,
  timeout: 60_000,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4173', trace: 'off' },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: {
          // Software WebGL, which Chromium no longer turns on by itself.
          args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
          ...(existsSync(preinstalled) ? { executablePath: preinstalled } : {}),
        },
      },
    },
  ],
  webServer: {
    command: 'npx vite build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
