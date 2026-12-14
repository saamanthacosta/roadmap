import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: '/',
  // Source maps let the E2E report map the served bundle back to `src/**`
  // (`e2e/support/coverage.ts`). They are only read locally by the report.
  build: {
    sourcemap: true,
  },
})
