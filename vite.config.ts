import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { normalizeBasePath } from './src/utils/build/base-path'

// Local dev, preview, Playwright and Docker stay at `/`; the Pages deploy
// workflow passes `BASE_PATH=/roadmap/` (or a `PAGES_BASE_PATH` override).
const base = normalizeBasePath(process.env.BASE_PATH, '/')

// Source maps let the E2E report map the served bundle back to `src/**`
// (`tests/e2e/support/coverage.ts`). They are only read locally by the report, so the
// deploy workflow sets `SOURCE_MAP=false` to keep `.map` files off Pages.
const sourcemap = process.env.SOURCE_MAP?.trim().toLowerCase() !== 'false'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  base,
  build: {
    sourcemap,
  },
})
