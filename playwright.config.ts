import { defineConfig } from '@playwright/test'

/**
 * Hermetic browser suite.
 *
 * Every provider request is intercepted by `tests/e2e/support/llm.ts`, so the suite
 * needs no API keys and no external network. The app is served from a real
 * production build (`vite preview`) instead of the dev server, so the same
 * bundle that ships is the one under test.
 *
 * Two projects cover the layout breakpoints: `desktop-chromium` exercises the
 * fixed sidebar/study rails, `mobile-chromium` the 390x844 drawers.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  // Playwright wipes its output directory on every run. Keep that directory
  // out of `test-results/a11y/`, where the axe scans (both lanes) persist the
  // JSON that ROADMAP-43 aggregates.
  outputDir: 'test-results/playwright',
  // `pnpm coverage:e2e` sets COVERAGE=1. The teardown then turns the raw V8
  // entries written by `tests/e2e/support/coverage.ts` into `coverage/e2e/`.
  // Unset (every normal run), neither collection nor reporting happens.
  globalTeardown: process.env.COVERAGE === '1' ? './tests/e2e/support/coverage.ts' : undefined,
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  // One retry locally so a failed run always records a trace (`on-first-retry`).
  retries: process.env.CI ? 2 : 1,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never' }]]
    : [['list']],
  timeout: 45_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    colorScheme: 'light',
  },
  projects: [
    {
      name: 'desktop-chromium',
      use: {
        browserName: 'chromium',
        viewport: { width: 1280, height: 800 },
        colorScheme: 'light',
      },
    },
    {
      name: 'mobile-chromium',
      use: {
        browserName: 'chromium',
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
        colorScheme: 'light',
      },
    },
  ],
  webServer: {
    command: 'pnpm build && pnpm preview --port 4173 --strictPort --host 127.0.0.1',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
