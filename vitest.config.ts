import { defineConfig } from 'vitest/config';

// Browser tests in tests/e2e are *.spec.ts and run with Playwright instead.
export default defineConfig({ test: { include: ['tests/**/*.test.ts'] } });
