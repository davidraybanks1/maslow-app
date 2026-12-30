import { defineConfig } from 'playwright/test'

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  // pictures a test keeps to compare with later (phone-same.spec.js) are this
  // machine's own: outside the tests, in a folder git ignores
  snapshotPathTemplate: '.phone-baseline/{arg}{ext}',
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:5173',
    headless: true,
  },
  // Dev server is started externally before running tests
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
    timeout: 30_000,
  },
})
