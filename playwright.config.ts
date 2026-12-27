import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

// Some environments ship a browser here; elsewhere use `npx playwright install chromium`.
const preinstalled = '/opt/pw-browsers/chromium';

/** A build served for the tests, posting scores to `scoresUrl` if one is given. */
const site = (port: number, outDir: string, scoresUrl: string) => ({
  // Vite otherwise refuses a second preview of one project.
  command: `npx vite build --outDir ${outDir} && npx vite preview --outDir ${outDir} --port ${port} --strictPort --bypass-lock`,
  env: { VITE_SCORES_URL: scoresUrl },
  url: `http://localhost:${port}`,
  reuseExistingServer: false,
  timeout: 120_000,
});

export default defineConfig({
  testDir: 'tests/e2e',
  // Each test has its own page, so tests of one file can run side by side and shards come out even.
  fullyParallel: true,
  // A runner has too few cores to draw two pages at once without tests timing out.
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
  webServer: [
    // The game's server, for versus: the preview servers pass /ws on to it.
    { command: 'npm run build:server && npm start', env: { PORT: '8081' }, url: 'http://localhost:8081/healthz', reuseExistingServer: false },
    site(4173, 'dist', ''),
    // Only scorePost.spec.ts uses this one. Its address is never reached: the tests answer for it.
    site(4174, 'node_modules/.cache/scores-site', 'https://scores.example.test/daily-scores'),
  ],
});
