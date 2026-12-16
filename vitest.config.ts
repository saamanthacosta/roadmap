import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'

/**
 * Two independent lanes:
 * - `node` keeps the pure logic suites (adapters, lambda proxy, roadmap, study)
 *   in a plain Node environment.
 * - `dom` renders React components in jsdom with the shared Testing Library
 *   setup, so component tests never slow down or pollute the Node lane.
 *
 * `test.coverage` is the unit lane's coverage report. It instruments both
 * projects, so `src/lambda/**` (exercised by the Node project) is included
 * alongside the components, and writes to `coverage/unit/`. The E2E lane keeps
 * its own report under `coverage/e2e/`; the two are never merged because they
 * instrument different runtimes. Thresholds sit just below the measured
 * baseline (see README "Coverage reports") and fail `pnpm coverage:unit` on
 * regression.
 */
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@tests': fileURLToPath(new URL('./tests', import.meta.url)),
    },
  },
  test: {
    coverage: {
      provider: 'v8',
      reportsDirectory: 'coverage/unit',
      reporter: ['text', 'html', 'lcov', 'json-summary'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.test.ts',
        'src/**/*.test.tsx',
        'tests/unit/**',
        'src/main.tsx',
      ],
      thresholds: {
        // Measured baseline on 2026-12-14: statements 82.21, branches 74.71,
        // functions 81.26, lines 84.70. Ratchet these up only after a run
        // proves the new floor (README "Coverage").
        statements: 82,
        branches: 74,
        functions: 81,
        lines: 84,
      },
    },
    projects: [
      {
        test: {
          name: 'node',
          environment: 'node',
          include: ['tests/unit/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'dom',
          environment: 'jsdom',
          include: ['tests/unit/**/*.test.tsx'],
          setupFiles: ['tests/unit/setup.ts'],
        },
      },
    ],
  },
})
