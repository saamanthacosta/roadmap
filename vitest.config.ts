import { defineConfig } from 'vitest/config'

/**
 * Two independent lanes:
 * - `node` keeps the pure logic suites (adapters, lambda proxy, roadmap, study)
 *   in a plain Node environment.
 * - `dom` renders React components in jsdom with the shared Testing Library
 *   setup, so component tests never slow down or pollute the Node lane.
 */
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'node',
          environment: 'node',
          include: ['src/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'dom',
          environment: 'jsdom',
          include: ['src/**/*.test.tsx'],
          setupFiles: ['src/test/setup.ts'],
        },
      },
    ],
  },
})
